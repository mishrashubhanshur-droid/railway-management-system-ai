import Database from "better-sqlite3";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { trains as initialTrains } from "./data/trains.js";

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

  CREATE INDEX IF NOT EXISTS idx_train_stops_train_id
  ON train_stops(train_id, stop_order);

  CREATE INDEX IF NOT EXISTS idx_train_classes_train_id
  ON train_classes(train_id);
`);

// Safe additive migration for coaches_json
const trainCols = new Set(db.prepare("PRAGMA table_info(trains)").all().map(c => c.name));
if (!trainCols.has("coaches_json")) {
  db.exec("ALTER TABLE trains ADD COLUMN coaches_json TEXT NOT NULL DEFAULT '[]'");
}

const upsertTrain = db.prepare(`
  INSERT INTO trains (
    id, number, name, type, from_station, to_station,
    departure, arrival, duration, duration_minutes, days,
    run_days_json, base_fare, pantry, coaches_json
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    number = excluded.number,
    name = excluded.name,
    type = excluded.type,
    from_station = excluded.from_station,
    to_station = excluded.to_station,
    departure = excluded.departure,
    arrival = excluded.arrival,
    duration = excluded.duration,
    duration_minutes = excluded.duration_minutes,
    days = excluded.days,
    run_days_json = excluded.run_days_json,
    base_fare = excluded.base_fare,
    pantry = excluded.pantry,
    coaches_json = excluded.coaches_json
`);

const upsertClass = db.prepare(`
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

const syncTx = db.transaction(() => {
  for (const t of initialTrains) {
    upsertTrain.run(
      t.id, t.number, t.name, t.type || "Express",
      t.from, t.to, t.departure, t.arrival,
      t.duration, t.durationMinutes || 0, t.days || "Daily",
      JSON.stringify(t.runDays || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]),
      t.fare, t.pantry ? 1 : 0, JSON.stringify(t.coaches || [])
    );
    for (const cls of t.classes || []) {
      upsertClass.run(t.id, cls, t.classFares?.[cls] ?? t.fare, t.classCapacity?.[cls] ?? 50);
    }
    deleteStops.run(t.id);
    (t.stops || []).forEach((s, idx) => {
      insertStop.run(
        t.id, idx + 1, s.station, s.code, s.arrival, s.departure,
        s.halt || "—", s.distanceKm || 0, s.day || 1, s.platform || 1
      );
    });
  }
});
syncTx();

export default db;
