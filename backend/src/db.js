import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { CLASS_META, trains as curatedTrains } from "./data/trains.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.VERCEL === "1"
  ? path.join(os.tmpdir(), "railway.db")
  : path.join(here, "../railway.db");

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS stations (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    lat REAL,
    lng REAL,
    state TEXT DEFAULT '',
    zone TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS trains (
    id INTEGER PRIMARY KEY,
    number TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'Express',
    from_station TEXT NOT NULL,
    to_station TEXT NOT NULL,
    departure TEXT NOT NULL,
    arrival TEXT NOT NULL,
    duration TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 0,
    days TEXT NOT NULL DEFAULT 'Daily',
    run_days_json TEXT NOT NULL DEFAULT '["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]',
    base_fare INTEGER NOT NULL DEFAULT 0,
    pantry INTEGER NOT NULL DEFAULT 0,
    coaches_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS train_classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    train_id INTEGER NOT NULL,
    class_code TEXT NOT NULL,
    fare INTEGER NOT NULL,
    capacity INTEGER NOT NULL,
    UNIQUE(train_id, class_code),
    FOREIGN KEY (train_id) REFERENCES trains(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS train_stops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    train_id INTEGER NOT NULL,
    stop_order INTEGER NOT NULL,
    station TEXT NOT NULL,
    code TEXT NOT NULL,
    arrival TEXT NOT NULL,
    departure TEXT NOT NULL,
    halt TEXT NOT NULL DEFAULT '—',
    distance_km INTEGER NOT NULL DEFAULT 0,
    day INTEGER NOT NULL DEFAULT 1,
    platform INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (train_id) REFERENCES trains(id) ON DELETE CASCADE
  );
`);

// Safe additive migrations for existing DB files
const trainCols = new Set(db.prepare("PRAGMA table_info(trains)").all().map(c => c.name));
if (!trainCols.has("coaches_json")) db.exec("ALTER TABLE trains ADD COLUMN coaches_json TEXT NOT NULL DEFAULT '[]'");
if (!trainCols.has("from_code")) db.exec("ALTER TABLE trains ADD COLUMN from_code TEXT NOT NULL DEFAULT ''");
if (!trainCols.has("to_code")) db.exec("ALTER TABLE trains ADD COLUMN to_code TEXT NOT NULL DEFAULT ''");
if (!trainCols.has("distance_km")) db.exec("ALTER TABLE trains ADD COLUMN distance_km INTEGER NOT NULL DEFAULT 0");

const stCols = new Set(db.prepare("PRAGMA table_info(stations)").all().map(c => c.name));
if (!stCols.has("train_count")) db.exec("ALTER TABLE stations ADD COLUMN train_count INTEGER NOT NULL DEFAULT 0");

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_stations_name ON stations(name COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS idx_stations_train_count ON stations(train_count DESC);
  CREATE INDEX IF NOT EXISTS idx_trains_from_to ON trains(from_code, to_code);
  CREATE INDEX IF NOT EXISTS idx_trains_from_name ON trains(from_station);
  CREATE INDEX IF NOT EXISTS idx_trains_to_name ON trains(to_station);
  CREATE INDEX IF NOT EXISTS idx_trains_type ON trains(type);
  CREATE INDEX IF NOT EXISTS idx_train_classes_train_id ON train_classes(train_id);
  CREATE INDEX IF NOT EXISTS idx_train_classes_code ON train_classes(class_code);
`);

function formatDur(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

// Calibrated approximate Indian Railways distance-based fare estimator (INR).
function estimateFare(distanceKm, cls, type) {
  const km = Math.max(10, Number(distanceKm || 100));
  const t = String(type || "").toLowerCase();
  const isPremium = /(raj|sht|shatabdi|vande|dur|drnt|tej)/.test(t);
  const isSf = /(sf|superfast|mail|exp)/.test(t);

  const perKm = {
    "1A": isPremium ? 3.85 : 2.95,
    "2A": isPremium ? 2.35 : 1.78,
    "3A": isPremium ? 1.68 : 1.24,
    "EC": 3.55,
    "CC": isPremium ? 1.95 : 1.15,
    "SL": isSf ? 0.44 : 0.36,
    "2S": isSf ? 0.32 : 0.25,
  }[cls] ?? 0.4;

  const fixed = {
    "1A": isPremium ? 320 : 190,
    "2A": isPremium ? 260 : 140,
    "3A": isPremium ? 210 : 110,
    "EC": 280,
    "CC": isPremium ? 180 : 95,
    "SL": isSf ? 55 : 30,
    "2S": 25,
  }[cls] ?? 30;

  const minFloor = CLASS_META[cls]?.minFare ?? 50;
  const raw = Math.round((km * perKm + fixed) / 5) * 5;
  return Math.max(minFloor, raw);
}

function defaultCoachesForClasses(classes) {
  const out = ["ENG", "SLR", "GEN"];
  if (classes.includes("SL")) out.push("S1", "S2", "S3", "S4");
  if (classes.includes("2S")) out.push("D1", "D2", "D3", "D4");
  if (classes.includes("CC")) out.push("C1", "C2", "C3");
  if (classes.includes("3A")) out.push("B1", "B2", "B3");
  if (classes.includes("2A")) out.push("A1", "A2");
  if (classes.includes("1A")) out.push("H1");
  out.push("SLR");
  return out;
}

const stationCount = db.prepare("SELECT COUNT(*) AS c FROM stations").get().c;
const trainCount = db.prepare("SELECT COUNT(*) AS c FROM trains").get().c;

const stationsFile = path.join(here, "data/stationsCompact.json");
const trainsFile = path.join(here, "data/trainsCompact.json");
const stopsAllFile = path.join(here, "data/stopsAll.json.gz");

if (stationCount < 100 && fs.existsSync(stationsFile)) {
  const rawStations = JSON.parse(fs.readFileSync(stationsFile, "utf8"));
  const insertStation = db.prepare(`
    INSERT OR REPLACE INTO stations (code, name, lat, lng, state, zone)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const tx = db.transaction(() => {
    for (const [code, name, lat, lng, state, zone] of rawStations) {
      insertStation.run(code, name, lat, lng, state, zone);
    }
  });
  tx();
}

if (trainCount < 1000) {
  const insertTrain = db.prepare(`
    INSERT INTO trains (
      id, number, name, type, from_station, to_station, from_code, to_code,
      departure, arrival, duration, duration_minutes, distance_km, days,
      run_days_json, base_fare, pantry, coaches_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      number = excluded.number,
      name = excluded.name,
      type = excluded.type,
      from_code = excluded.from_code,
      to_code = excluded.to_code,
      distance_km = excluded.distance_km,
      base_fare = excluded.base_fare,
      coaches_json = excluded.coaches_json
  `);
  const insertClass = db.prepare(`
    INSERT INTO train_classes (train_id, class_code, fare, capacity)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(train_id, class_code) DO UPDATE SET
      fare = excluded.fare,
      capacity = excluded.capacity
  `);
  const deleteStops = db.prepare("DELETE FROM train_stops WHERE train_id = ?");
  const insertStop = db.prepare(`
    INSERT INTO train_stops (
      train_id, stop_order, station, code, arrival, departure,
      halt, distance_km, day, platform
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const curatedNumbers = new Set();
  const tx = db.transaction(() => {
    // 1. Curated flagship trains with verified fares & detailed intermediate stops
    for (const t of curatedTrains) {
      curatedNumbers.add(t.number);
      const fromCode = t.stops?.[0]?.code || "";
      const toCode = t.stops?.[t.stops.length - 1]?.code || "";
      const distKm = t.stops?.[t.stops.length - 1]?.distanceKm || 500;
      insertTrain.run(
        t.id, t.number, t.name, t.type, t.from, t.to, fromCode, toCode,
        t.departure, t.arrival, t.duration, t.durationMinutes || 0, distKm,
        t.days || "Daily", JSON.stringify(t.runDays || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]),
        t.fare, t.pantry ? 1 : 0, JSON.stringify(t.coaches || [])
      );
      for (const cls of t.classes || []) {
        insertClass.run(t.id, cls, t.classFares?.[cls] ?? t.fare, t.classCapacity?.[cls] ?? 64);
      }
      deleteStops.run(t.id);
      (t.stops || []).forEach((s, idx) => {
        insertStop.run(t.id, idx + 1, s.station, s.code, s.arrival, s.departure, s.halt || "—", s.distanceKm || 0, s.day || 1, s.platform || 1);
      });
    }

    // 2. Full DataMeet catalog (5,200+ real Indian Railways trains)
    if (fs.existsSync(trainsFile)) {
      const rawTrains = JSON.parse(fs.readFileSync(trainsFile, "utf8"));
      const insertIgnoreTrain = db.prepare(`
        INSERT OR IGNORE INTO trains (
          id, number, name, type, from_station, to_station, from_code, to_code,
          departure, arrival, duration, duration_minutes, distance_km, days,
          run_days_json, base_fare, pantry, coaches_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertIgnoreClass = db.prepare(`
        INSERT OR IGNORE INTO train_classes (train_id, class_code, fare, capacity)
        VALUES (?, ?, ?, ?)
      `);
      const insertIgnoreStop = db.prepare(`
        INSERT INTO train_stops (
          train_id, stop_order, station, code, arrival, departure,
          halt, distance_km, day, platform
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      let syntheticId = 100000;
      for (const [num, name, type, fromCode, fromName, toCode, toName, dep, arr, durMin, distKm, clsStr] of rawTrains) {
        if (curatedNumbers.has(num)) continue;
        const numericId = /^\d+$/.test(num) ? Number(num) : (syntheticId += 1);
        const classes = clsStr ? clsStr.split(",").filter(Boolean) : ["2S"];
        const fares = classes.map(c => estimateFare(distKm, c, type));
        const minFare = Math.min(...fares);
        const pantry = /(raj|sht|dur|sf|mail)/i.test(type) && distKm >= 450 ? 1 : 0;
        const endDay = Math.max(1, Math.ceil(durMin / 1440) + (arr < dep ? 1 : 0));

        const info = insertIgnoreTrain.run(
          numericId, num, name, type, fromName, toName, fromCode, toCode,
          dep, arr, formatDur(durMin), durMin, distKm, "Daily",
          '["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]',
          minFare, pantry, JSON.stringify(defaultCoachesForClasses(classes))
        );
        if (info.changes > 0) {
          classes.forEach((c, idx) => insertIgnoreClass.run(numericId, c, fares[idx], c === "SL" ? 72 : 64));
          insertIgnoreStop.run(numericId, 1, fromName, fromCode, "Start", dep, "—", 0, 1, 1);
          insertIgnoreStop.run(numericId, 2, toName, toCode, arr, "End", "—", distKm, Math.min(4, endDay), 1);
        }
      }
    }
  });
  tx();
}

// Enrich ALL 5,208 DataMeet trains with ALL 417,080 real stops from stopsAll.json.gz (2.35 MB gz)
const stopsTotalCount = db.prepare("SELECT COUNT(*) AS c FROM train_stops").get().c;
if (stopsTotalCount < 300000 && fs.existsSync(stopsAllFile)) {
  const stopsMap = JSON.parse(zlib.gunzipSync(fs.readFileSync(stopsAllFile)).toString("utf8"));
  const curatedNums = new Set(curatedTrains.map(t => t.number));
  const stationNameMap = new Map(
    db.prepare("SELECT code, name FROM stations").all().map(r => [r.code.toUpperCase(), r.name])
  );
  const findByNum = db.prepare("SELECT id, distance_km FROM trains WHERE number = ?");
  const insertStop = db.prepare(`
    INSERT INTO train_stops (
      train_id, stop_order, station, code, arrival, departure,
      halt, distance_km, day, platform
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.pragma("synchronous = OFF");
  db.exec("DROP INDEX IF EXISTS idx_train_stops_train_id");
  db.exec("DROP INDEX IF EXISTS idx_train_stops_code");
  db.exec("DROP INDEX IF EXISTS idx_stops_code_nocase");

  const enrichTx = db.transaction(() => {
    const deleteNonCurated = db.prepare(`
      DELETE FROM train_stops
      WHERE train_id NOT IN (${curatedTrains.map(() => "?").join(",")})
    `);
    deleteNonCurated.run(...curatedTrains.map(t => t.id));

    for (const [num, stopList] of Object.entries(stopsMap)) {
      if (curatedNums.has(num) || !Array.isArray(stopList) || stopList.length < 2) continue;
      const tr = findByNum.get(num);
      if (!tr) continue;
      const totalKm = Math.max(10, Number(tr.distance_km || 500));
      const denom = Math.max(1, stopList.length - 1);
      for (let idx = 0; idx < stopList.length; idx += 1) {
        const [code, arr, dep, day] = stopList[idx];
        const upCode = String(code || "").toUpperCase();
        const stationName = stationNameMap.get(upCode) || upCode;
        const km = Math.round((totalKm * idx) / denom);
        const isFirst = idx === 0;
        const isLast = idx === stopList.length - 1;
        const arrVal = isFirst ? "Start" : (arr || dep || "—");
        const depVal = isLast ? "End" : (dep || arr || "—");
        let halt = "—";
        if (!isFirst && !isLast && arr && dep) {
          const ah = Number(arr.slice(0, 2));
          const am = Number(arr.slice(3, 5));
          const dh = Number(dep.slice(0, 2));
          const dm = Number(dep.slice(3, 5));
          if (![ah, am, dh, dm].some(Number.isNaN)) {
            const diff = (dh * 60 + dm) - (ah * 60 + am);
            if (diff > 0 && diff < 120) halt = `${diff}m`;
          }
        }
        insertStop.run(tr.id, idx + 1, stationName, upCode, arrVal, depVal, halt, km, Number(day || 1), 1);
      }
    }
  });
  enrichTx();

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_train_stops_train_id ON train_stops(train_id, stop_order);
    CREATE INDEX IF NOT EXISTS idx_stops_code_nocase ON train_stops(code COLLATE NOCASE);
  `);
  db.pragma("synchronous = NORMAL");
} else {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_train_stops_train_id ON train_stops(train_id, stop_order);
    CREATE INDEX IF NOT EXISTS idx_stops_code_nocase ON train_stops(code COLLATE NOCASE);
  `);
}

// Always ensure stations.train_count is populated (covers reused/migrated DBs where stops already exist)
const populatedStations = db.prepare("SELECT COUNT(*) AS c FROM stations WHERE train_count > 0").get().c;
if (populatedStations === 0) {
  db.exec("UPDATE stations SET train_count = 0");
  const counts = db.prepare("SELECT UPPER(code) AS code, COUNT(DISTINCT train_id) AS c FROM train_stops GROUP BY UPPER(code)").all();
  const updSt = db.prepare("UPDATE stations SET train_count = ? WHERE UPPER(code) = ?");
  const countTx = db.transaction(() => {
    for (const r of counts) updSt.run(r.c, r.code);
  });
  countTx();
  const finalNz = db.prepare("SELECT COUNT(*) AS c FROM stations WHERE train_count > 0").get().c;
  console.log(`[db] populated train_count for ${finalNz} stations across ${counts.length} stop codes (db=${dbPath})`);
}

export default db;
