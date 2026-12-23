import db from "../db.js";
import { CLASS_META } from "../data/trains.js";
import { getStationCoords } from "../data/stationCoords.js";

function toMinutes(hhmm, day = 1) {
  if (!hhmm || hhmm === "Start" || hhmm === "End" || hhmm === "—") return null;
  const [h, m] = String(hhmm).split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return (Number(day || 1) - 1) * 1440 + h * 60 + m;
}

export function formatDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function computeDurationMinutes(dep, arr) {
  const [dh, dm] = String(dep || "00:00").split(":").map(Number);
  const [ah, am] = String(arr || "00:00").split(":").map(Number);
  if ([dh, dm, ah, am].some(Number.isNaN)) return 0;
  let diff = (ah * 60 + am) - (dh * 60 + dm);
  if (diff <= 0) diff += 1440;
  return diff;
}

const stmtCoords = db.prepare("SELECT lat, lng FROM stations WHERE code = ?");
function resolveCoords(code) {
  const c = String(code || "").toUpperCase();
  const row = stmtCoords.get(c);
  if (row && Number.isFinite(row.lat) && Number.isFinite(row.lng)) {
    return [row.lat, row.lng];
  }
  return getStationCoords(c);
}

const stmtClasses = db.prepare("SELECT class_code, fare, capacity FROM train_classes WHERE train_id = ? ORDER BY fare ASC");
const stmtStops = db.prepare("SELECT station, code, arrival, departure, halt, distance_km, day, platform FROM train_stops WHERE train_id = ? ORDER BY stop_order ASC");

function hydrateTrain(row) {
  if (!row) return null;
  const classRows = stmtClasses.all(row.id);
  const stopRows = stmtStops.all(row.id);

  const classes = classRows.map(c => c.class_code);
  const classFares = {};
  const classCapacity = {};
  for (const c of classRows) {
    classFares[c.class_code] = c.fare;
    classCapacity[c.class_code] = c.capacity;
  }

  let runDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  try {
    const parsed = JSON.parse(row.run_days_json);
    if (Array.isArray(parsed) && parsed.length) runDays = parsed;
  } catch { /* default */ }

  let coaches = [];
  try {
    const parsed = JSON.parse(row.coaches_json || "[]");
    if (Array.isArray(parsed)) coaches = parsed;
  } catch { /* default */ }

  return {
    id: row.id,
    number: row.number,
    name: row.name,
    type: row.type,
    from: row.from_station,
    to: row.to_station,
    fromCode: row.from_code || stopRows[0]?.code || "",
    toCode: row.to_code || stopRows[stopRows.length - 1]?.code || "",
    departure: row.departure,
    arrival: row.arrival,
    duration: row.duration,
    durationMinutes: row.duration_minutes,
    distanceKm: row.distance_km || stopRows[stopRows.length - 1]?.distance_km || 0,
    days: row.days,
    runDays,
    classes,
    classFares,
    classCapacity,
    fare: classRows.length ? Math.min(...classRows.map(c => c.fare)) : row.base_fare,
    pantry: Boolean(row.pantry),
    coaches,
    stops: stopRows.map(s => ({
      station: s.station,
      code: s.code,
      arrival: s.arrival,
      departure: s.departure,
      halt: s.halt,
      distanceKm: s.distance_km,
      day: s.day,
      platform: s.platform,
      coords: resolveCoords(s.code),
    })),
  };
}

export function listTrains(limit = 50, offset = 0) {
  const rows = db.prepare("SELECT * FROM trains ORDER BY departure ASC, number ASC LIMIT ? OFFSET ?").all(limit, offset);
  return rows.map(hydrateTrain);
}

export function findTrain(idOrNumber) {
  const key = String(idOrNumber || "").trim();
  const row = db.prepare("SELECT * FROM trains WHERE CAST(id AS TEXT) = ? OR number = ?").get(key, key);
  return hydrateTrain(row);
}

export function countTrains() {
  return db.prepare("SELECT COUNT(*) AS c FROM trains").get().c;
}

export function countStations() {
  return db.prepare("SELECT COUNT(*) AS c FROM stations").get().c;
}

const AUTOCOMPLETE_ALIASES = {
  prayagraj: ["ALD", "PCOI", "PRG"],
  allahabad: ["ALD", "PCOI", "PRG"],
  pryj: ["ALD", "PCOI", "PRG"],
  ddu: ["MGS"],
  mughalsarai: ["MGS"],
  banaras: ["BSB", "MUV", "BCY"],
  benares: ["BSB", "MUV", "BCY"],
  bsbs: ["MUV", "BSB"],
  kashi: ["BSB", "KEI"],
  varnasi: ["BSB", "MUV", "BCY"],
  blr: ["SBC", "YPR", "KJM"],
  bengaluru: ["SBC", "YPR", "KJM"],
  bangalore: ["SBC", "YPR", "KJM"],
  hyd: ["HYB", "SC", "KCG"],
  hyderabad: ["HYB", "SC", "KCG"],
  secunderabad: ["SC"],
  mmct: ["BCT"],
  csmt: ["CSTM"],
  vglj: ["JHS"],
  delhi: ["NDLS", "NZM", "DLI", "ANVT", "DEE"],
  dehli: ["NDLS", "NZM", "DLI", "ANVT", "DEE"],
  mumbai: ["CSTM", "BCT", "LTT", "BDTS", "DR"],
  bombay: ["CSTM", "BCT", "LTT", "BDTS", "DR"],
  bom: ["CSTM", "BCT", "LTT", "BDTS", "DR"],
  kolkata: ["HWH", "SDAH", "KOAA", "SHM"],
  calcutta: ["HWH", "SDAH", "KOAA", "SHM"],
  chennai: ["MAS", "MS", "TBM"],
  madras: ["MAS", "MS", "TBM"],
  patna: ["PNBE", "RJPB", "DNR", "PNC"],
  lucknow: ["LKO", "LJN", "ASH"],
  gorkhpur: ["GKP", "GKC"],
  knpur: ["CNB"],
  ahemdabad: ["ADI"],
};

let majorStationsCache = null;
function getMajorStationsForFuzzy() {
  if (!majorStationsCache) {
    majorStationsCache = db.prepare(
      "SELECT code, name, lat, lng, state, zone, train_count FROM stations WHERE train_count >= 5 AND UPPER(name) != UPPER(code) ORDER BY train_count DESC LIMIT 1200"
    ).all();
  }
  return majorStationsCache;
}

function editDistance(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function searchStations(q = "", limit = 25) {
  const term = String(q || "").trim();
  const lim = Math.max(1, Math.min(100, Number(limit) || 25));
  if (!term) {
    return db.prepare(
      "SELECT code, name, lat, lng, state, zone, train_count FROM stations WHERE UPPER(name) != UPPER(code) AND name NOT LIKE 'YY-%' ORDER BY train_count DESC, name ASC LIMIT ?"
    ).all(lim);
  }

  const lower = term.toLowerCase();
  const exact = term.toUpperCase();
  const results = [];
  const seen = new Set();

  // 1. Smart alias priority (e.g., Prayagraj -> ALD, DDU -> MGS, Blr -> SBC, Delhi -> NDLS/NZM/DLI)
  const aliasMatches = AUTOCOMPLETE_ALIASES[lower];
  if (aliasMatches) {
    const ph = aliasMatches.map(() => "?").join(",");
    const aliasRows = db.prepare(
      `SELECT code, name, lat, lng, state, zone, train_count FROM stations WHERE UPPER(code) IN (${ph}) ORDER BY train_count DESC`
    ).all(...aliasMatches);
    for (const r of aliasRows) {
      if (!seen.has(r.code)) { seen.add(r.code); results.push(r); }
    }
  } else {
    // Prefix alias (e.g. "prayag" -> Prayagraj, "bangal" -> Bangalore)
    for (const [key, codes] of Object.entries(AUTOCOMPLETE_ALIASES)) {
      if (lower.length >= 4 && key.startsWith(lower)) {
        const ph = codes.map(() => "?").join(",");
        const aliasRows = db.prepare(
          `SELECT code, name, lat, lng, state, zone, train_count FROM stations WHERE UPPER(code) IN (${ph}) ORDER BY train_count DESC`
        ).all(...codes);
        for (const r of aliasRows) {
          if (!seen.has(r.code)) { seen.add(r.code); results.push(r); }
        }
      }
    }
  }

  // 2. Indexed SQL search ordered by exact code -> name prefix -> word prefix -> busyness
  const starts = `${term}%`;
  const wordStart = `% ${term}%`;
  const contains = `%${term}%`;
  const nameFilter = term.length <= 3
    ? "(name COLLATE NOCASE LIKE ? OR name COLLATE NOCASE LIKE ?)"
    : "name COLLATE NOCASE LIKE ?";
  const nameArgs = term.length <= 3 ? [starts, wordStart] : [contains];
  const rows = db.prepare(`
    SELECT code, name, lat, lng, state, zone, train_count
    FROM stations
    WHERE (UPPER(code) = ? OR code COLLATE NOCASE LIKE ? OR ${nameFilter})
      AND UPPER(name) != UPPER(code)
      AND name NOT LIKE 'YY-%'
    ORDER BY
      CASE
        WHEN UPPER(code) = ? THEN 0
        WHEN LOWER(name) = ? THEN 1
        WHEN name COLLATE NOCASE LIKE ? THEN 2
        WHEN name COLLATE NOCASE LIKE ? THEN 3
        ELSE 4
      END,
      train_count DESC,
      name ASC
    LIMIT ?
  `).all(exact, starts, ...nameArgs, exact, lower, starts, wordStart, lim * 2);

  for (const r of rows) {
    if (!seen.has(r.code)) { seen.add(r.code); results.push(r); }
    if (results.length >= lim) break;
  }

  // 3. Typo-tolerant fuzzy fallback (e.g., Gorkhpur -> GORAKHPUR JN, Knpur -> KANPUR CENTRAL)
  if (results.length < 3 && lower.length >= 4) {
    const scored = [];
    for (const s of getMajorStationsForFuzzy()) {
      if (seen.has(s.code)) continue;
      const firstWord = s.name.toLowerCase().split(/\s+/)[0];
      const d = Math.min(editDistance(lower, firstWord), editDistance(lower, s.name.toLowerCase()));
      const maxAllow = lower.length <= 5 ? 1 : 2;
      if (d <= maxAllow) scored.push({ s, d });
    }
    scored.sort((a, b) => a.d - b.d || b.s.train_count - a.s.train_count);
    for (const { s } of scored.slice(0, lim - results.length)) {
      seen.add(s.code);
      results.push(s);
    }
  }

  return results.slice(0, lim);
}

export function getAllStationsFromDb() {
  return searchStations("", 50).map(s => s.name);
}

const CODE_ALIAS_GROUPS = [
  ["MMCT", "BCT"],   // Mumbai Central
  ["CSMT", "CSTM"],  // Mumbai CSMT / CST
  ["PRYJ", "ALD"],   // Prayagraj / Allahabad Jn
  ["DDU", "MGS"],    // Pt DD Upadhyaya / Mughalsarai
  ["VGLJ", "JHS"],   // Virangana Lakshmibai Jhansi
  ["BSBS", "MUV"],   // Banaras / Manduadih
];

const NAME_ALIASES = {
  "prayagraj": "allahabad",
  "allahabad": "prayagraj",
  "mughalsarai": "dd upadhyaya",
  "banaras": "manduadih",
  "lucknow nr": "lucknow",
  "patna junction": "patna jn",
  "mumbai csmt": "mumbai cst",
  "mumbai cst": "mumbai csmt",
  "bengaluru": "bangalore",
  "bangalore": "bengaluru",
  "kolkata howrah": "howrah",
  "chennai central": "chennai",
};

function expandCodeAliases(code) {
  const up = String(code || "").trim().toUpperCase();
  const out = new Set([up]);
  for (const group of CODE_ALIAS_GROUPS) {
    if (group.includes(up)) group.forEach(c => out.add(c));
  }
  return out;
}

function stripStationSuffix(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/\b(junction|jn\.?|central|cantt\.?|terminal|terminus|city|nr|sr|er|wr|cr|east|west|north|south|main)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseStationInput(raw) {
  const s = String(raw || "").trim();
  const codeMatch = s.match(/\(([A-Za-z]{1,6})\)\s*$/);
  if (codeMatch) {
    return { raw: s, explicitCode: codeMatch[1].toUpperCase(), name: s.slice(0, codeMatch.index).trim() };
  }
  return { raw: s, explicitCode: null, name: s };
}

const CITY_STATION_GROUPS = {
  "delhi": ["NDLS", "DLI", "NZM", "ANVT", "DEE", "DEC"],
  "mumbai": ["BCT", "MMCT", "CSTM", "CSMT", "LTT", "BDTS", "DR", "PNVL", "TNA"],
  "kolkata": ["HWH", "SDAH", "KOAA", "SHM"],
  "calcutta": ["HWH", "SDAH", "KOAA", "SHM"],
  "chennai": ["MAS", "MS", "TBM"],
  "bengaluru": ["SBC", "YPR", "YNK", "KJM"],
  "bangalore": ["SBC", "YPR", "YNK", "KJM"],
  "hyderabad": ["HYB", "SC", "KCG", "CHZ"],
  "patna": ["PNBE", "RJPB", "DNR", "PNC"],
  "lucknow": ["LKO", "LJN", "ASH", "GTNR"],
  "varanasi": ["BSB", "BSBS", "MUV", "BCY"],
  "prayagraj": ["PRYJ", "ALD", "PCOI", "PRG"],
  "allahabad": ["PRYJ", "ALD", "PCOI", "PRG"],
};

function resolveStationCodes(rawInput) {
  const { raw, explicitCode, name } = parseStationInput(rawInput);
  if (!raw) return new Set();
  const codes = new Set();

  if (explicitCode) {
    expandCodeAliases(explicitCode).forEach(c => codes.add(c));
    return codes;
  }

  const upper = raw.toUpperCase();
  const lower = name.toLowerCase();

  // 0. Bare major city name or smart alias (e.g. "Delhi", "Mumbai", "Patna", "Prayagraj", "Dehli", "Gorkhpur")
  if (CITY_STATION_GROUPS[lower]) {
    CITY_STATION_GROUPS[lower].forEach(c => expandCodeAliases(c).forEach(x => codes.add(x)));
    return codes;
  }
  if (AUTOCOMPLETE_ALIASES[lower]) {
    AUTOCOMPLETE_ALIASES[lower].forEach(c => expandCodeAliases(c).forEach(x => codes.add(x)));
    return codes;
  }

  // 1. Exact code match in stations table or alias groups
  const byCode = db.prepare("SELECT code FROM stations WHERE UPPER(code) = ?").get(upper);
  if (byCode) {
    expandCodeAliases(byCode.code).forEach(c => codes.add(c));
  } else if (/^[A-Z]{2,6}$/.test(upper)) {
    for (const group of CODE_ALIAS_GROUPS) {
      if (group.includes(upper)) group.forEach(c => codes.add(c));
    }
  }

  // 2. Exact station name match (or aliased name)
  const candidates = [lower];
  if (NAME_ALIASES[lower]) candidates.push(NAME_ALIASES[lower]);
  const stripped = stripStationSuffix(lower);
  if (stripped && stripped.length >= 3 && stripped !== lower) candidates.push(stripped);

  for (const cand of candidates) {
    const exactRows = db.prepare("SELECT code FROM stations WHERE LOWER(name) = ?").all(cand);
    for (const r of exactRows) expandCodeAliases(r.code).forEach(c => codes.add(c));
  }

  // 3. Prefix/word match on stations table when no exact hit
  if (codes.size === 0) {
    for (const cand of candidates) {
      const rows = db.prepare(
        "SELECT code, name FROM stations WHERE LOWER(name) LIKE ? LIMIT 40"
      ).all(`${cand}%`);
      for (const r of rows) {
        const rn = r.name.toLowerCase();
        if (rn === cand || rn.startsWith(cand + " ") || rn.startsWith(cand)) {
          expandCodeAliases(r.code).forEach(c => codes.add(c));
        }
      }
      if (codes.size > 0) break;
    }
  }

  // 4. Fallback: search word inside station name (e.g. "Delhi" -> NDLS, NZM, DLI, DEE, DEC)
  if (codes.size === 0 && stripped.length >= 3) {
    const rows = db.prepare(
      "SELECT code, name FROM stations WHERE LOWER(name) LIKE ? LIMIT 80"
    ).all(`%${stripped}%`);
    for (const r of rows) {
      const words = r.name.toLowerCase().split(/[\s-]+/);
      if (words.some(w => w.startsWith(stripped))) {
        expandCodeAliases(r.code).forEach(c => codes.add(c));
      }
    }
  }

  return codes;
}

function stationMatches(stop, query, resolvedCodes = null) {
  const { raw, explicitCode, name } = parseStationInput(query);
  const stopCode = String(stop.code || "").toUpperCase();
  if (explicitCode && expandCodeAliases(explicitCode).has(stopCode)) return true;
  if (resolvedCodes && resolvedCodes.size > 0 && resolvedCodes.has(stopCode)) return true;

  const q = name.trim().toLowerCase();
  if (!q) return false;
  const sName = stop.station.toLowerCase();
  const sCode = stop.code.toLowerCase();
  if (sCode === raw.toLowerCase() || sName === q) return true;
  const qStripped = stripStationSuffix(q);
  const sStripped = stripStationSuffix(sName);
  if (qStripped.length >= 3 && (sStripped === qStripped || sName.startsWith(qStripped))) return true;
  if (sName.startsWith(q)) return true;
  const words = sName.split(/[\s-]+/);
  return words.some(w => w.startsWith(q) && (q.length >= 3 || w === q));
}

function scaleFareForSegment(fullFare, cls, ratio) {
  if (ratio >= 0.99) return fullFare;
  const minFloor = CLASS_META[cls]?.minFare ?? 50;
  const raw = Math.round((fullFare * Math.max(0.18, ratio)) / 5) * 5;
  return Math.max(minFloor, Math.min(fullFare, raw));
}

function applySegmentSlice(train, fromIdx, toIdx) {
  const stops = train.stops;
  const originStop = stops[fromIdx];
  const destStop = stops[toIdx];
  const isSegment = fromIdx > 0 || toIdx < stops.length - 1;
  const totalKm = Math.max(1, stops[stops.length - 1].distanceKm || train.distanceKm || 1);
  const segKm = Math.max(1, destStop.distanceKm - originStop.distanceKm);
  const ratio = isSegment ? segKm / totalKm : 1;

  const segDepMin = toMinutes(originStop.departure === "End" ? originStop.arrival : originStop.departure, originStop.day);
  const segArrMin = toMinutes(destStop.arrival === "Start" ? destStop.departure : destStop.arrival, destStop.day);
  const segDurationMin = segDepMin !== null && segArrMin !== null && segArrMin > segDepMin
    ? segArrMin - segDepMin
    : train.durationMinutes;

  const scaledClassFares = {};
  for (const cls of train.classes) {
    scaledClassFares[cls] = scaleFareForSegment(train.classFares[cls], cls, ratio);
  }

  return {
    ...train,
    originFull: train.from,
    destFull: train.to,
    from: originStop.station,
    to: destStop.station,
    departure: originStop.departure === "End" ? originStop.arrival : originStop.departure,
    arrival: destStop.arrival === "Start" ? destStop.departure : destStop.arrival,
    durationMinutes: segDurationMin,
    duration: formatDuration(segDurationMin),
    segmentDistanceKm: segKm,
    segmentStopsCount: toIdx - fromIdx + 1,
    classFares: scaledClassFares,
    fare: Math.min(...Object.values(scaledClassFares)),
    isSegment,
  };
}

// Fast SQL-indexed paginated search across ALL 5,208 trains (plus intermediate stop matching!)
export function searchTrainsPaged({ from = "", to = "", query = "", classFilter = "", typeFilter = "", sort = "departure", limit = 30, offset = 0 }) {
  const f = String(from || "").trim();
  const t = String(to || "").trim();
  const q = String(query || "").trim();
  const cls = String(classFilter || "").trim().toUpperCase();
  const tf = String(typeFilter || "").trim().toLowerCase();
  const lim = Math.max(1, Math.min(100, Number(limit) || 30));
  const off = Math.max(0, Number(offset) || 0);

  const matchType = (trainType, trainName) => {
    if (!tf || tf === "all") return true;
    const hay = `${trainType} ${trainName}`.toLowerCase();
    if (tf === "rajdhani") return /raj/.test(hay);
    if (tf === "shatabdi") return /shatabdi|sht/.test(hay) && !/jan/.test(hay);
    if (tf === "jan shatabdi") return /jan/.test(hay) && /sht|shatabdi/.test(hay);
    if (tf === "duronto") return /dur|drnt/.test(hay);
    if (tf === "garib rath") return /garib/.test(hay);
    if (tf === "vande bharat") return /vande/.test(hay);
    if (tf === "superfast") return /\bsf\b|superfast/.test(hay);
    if (tf === "express") return /exp/.test(hay);
    return hay.includes(tf);
  };

  const orderCol = sort === "fare" ? "t.base_fare ASC" : sort === "duration" ? "t.duration_minutes ASC" : "t.departure ASC, t.number ASC";

  // Case A: No from/to filter (browse all 5,208 or search by train name/number/class/type)
  if (!f && !t) {
    const where = [];
    const params = [];
    if (q) {
      where.push("(t.number LIKE ? OR t.name LIKE ? OR t.from_station LIKE ? OR t.to_station LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    if (cls && cls !== "ALL") {
      where.push("EXISTS (SELECT 1 FROM train_classes tc WHERE tc.train_id = t.id AND tc.class_code = ?)");
      params.push(cls);
    }
    if (tf && tf !== "all") {
      if (tf === "rajdhani") where.push("(LOWER(t.type) LIKE '%raj%' OR LOWER(t.name) LIKE '%rajdhani%')");
      else if (tf === "shatabdi") where.push("((LOWER(t.type) LIKE '%sht%' OR LOWER(t.name) LIKE '%shatabdi%') AND LOWER(t.name) NOT LIKE '%jan%')");
      else if (tf === "jan shatabdi") where.push("(LOWER(t.name) LIKE '%jan%' AND (LOWER(t.name) LIKE '%shatabdi%' OR LOWER(t.type) LIKE '%jsht%'))");
      else if (tf === "duronto") where.push("(LOWER(t.type) LIKE '%drnt%' OR LOWER(t.name) LIKE '%duronto%')");
      else if (tf === "garib rath") where.push("(LOWER(t.name) LIKE '%garib%' OR LOWER(t.type) LIKE '%gr%')");
      else if (tf === "vande bharat") where.push("LOWER(t.name) LIKE '%vande%'");
      else if (tf === "superfast") where.push("(LOWER(t.type) LIKE '%sf%' OR LOWER(t.type) LIKE '%superfast%')");
      else if (tf === "express") where.push("LOWER(t.type) LIKE '%exp%'");
      else { where.push("LOWER(t.type) LIKE ?"); params.push(`%${tf}%`); }
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = db.prepare(`SELECT COUNT(*) AS c FROM trains t ${whereSql}`).get(...params).c;
    const rows = db.prepare(`SELECT t.* FROM trains t ${whereSql} ORDER BY ${orderCol} LIMIT ? OFFSET ?`).all(...params, lim, off);
    return { total, items: rows.map(hydrateTrain) };
  }

  // Case B: Station search — resolve codes (handling JN/NR/aliases like MMCT↔BCT, CSMT↔CSTM, PRYJ↔ALD)
  const fromCodes = f ? resolveStationCodes(f) : new Set();
  const toCodes = t ? resolveStationCodes(t) : new Set();
  const fromNameParsed = parseStationInput(f).name.toLowerCase();
  const toNameParsed = parseStationInput(t).name.toLowerCase();
  const fromStripped = stripStationSuffix(fromNameParsed);
  const toStripped = stripStationSuffix(toNameParsed);

  const buildStopCond = (alias, codesSet, parsedName, strippedName) => {
    const parts = [];
    const args = [];
    if (codesSet.size > 0) {
      const codeArr = Array.from(codesSet);
      parts.push(`${alias}.code COLLATE NOCASE IN (${codeArr.map(() => "?").join(",")})`);
      args.push(...codeArr);
    }
    if (parsedName && codesSet.size === 0) {
      parts.push(`${alias}.station COLLATE NOCASE LIKE ?`);
      args.push(`%${parsedName}%`);
      if (strippedName && strippedName.length >= 3 && strippedName !== parsedName) {
        parts.push(`${alias}.station COLLATE NOCASE LIKE ?`);
        args.push(`%${strippedName}%`);
      }
    }
    if (!parts.length) return { sql: "1=0", args: [] };
    return { sql: `(${parts.join(" OR ")})`, args };
  };

  const candidateIds = new Set();
  if (f && t) {
    const c1 = buildStopCond("s1", fromCodes, fromNameParsed, fromStripped);
    const c2 = buildStopCond("s2", toCodes, toNameParsed, toStripped);
    const rows = db.prepare(`
      SELECT DISTINCT s1.train_id
      FROM train_stops s1
      JOIN train_stops s2 ON s1.train_id = s2.train_id AND s2.stop_order > s1.stop_order
      WHERE ${c1.sql} AND ${c2.sql}
      LIMIT 400
    `).all(...c1.args, ...c2.args);
    for (const r of rows) candidateIds.add(r.train_id);
  } else {
    const termCodes = f ? fromCodes : toCodes;
    const termName = f ? fromNameParsed : toNameParsed;
    const termStripped = f ? fromStripped : toStripped;
    const c = buildStopCond("s", termCodes, termName, termStripped);
    const rows = db.prepare(`SELECT DISTINCT s.train_id FROM train_stops s WHERE ${c.sql} LIMIT 400`).all(...c.args);
    for (const r of rows) candidateIds.add(r.train_id);
  }

  let matched = [];
  for (const id of candidateIds) {
    const train = findTrain(id);
    if (!train) continue;
    if (cls && cls !== "ALL" && !train.classes.includes(cls)) continue;
    if (!matchType(train.type, train.name)) continue;
    if (q && !train.number.includes(q) && !train.name.toLowerCase().includes(q.toLowerCase())) continue;

    if (f && t) {
      const fromIdx = train.stops.findIndex(s => stationMatches(s, f, fromCodes));
      if (fromIdx < 0) continue;
      const toIdx = train.stops.findIndex((s, i) => i > fromIdx && stationMatches(s, t, toCodes));
      if (toIdx < 0) continue;
      matched.push(applySegmentSlice(train, fromIdx, toIdx));
    } else if (f) {
      const fromIdx = train.stops.findIndex(s => stationMatches(s, f, fromCodes));
      if (fromIdx >= 0 && fromIdx < train.stops.length - 1) matched.push({ ...train, isSegment: fromIdx > 0 });
    } else {
      const toIdx = train.stops.findIndex(s => stationMatches(s, t, toCodes));
      if (toIdx > 0) matched.push({ ...train, isSegment: toIdx < train.stops.length - 1 });
    }
  }

  if (sort === "fare") matched.sort((a, b) => a.fare - b.fare);
  else if (sort === "duration") matched.sort((a, b) => (a.durationMinutes || 0) - (b.durationMinutes || 0));
  else matched.sort((a, b) => a.departure.localeCompare(b.departure));

  let insights = null;
  if (matched.length) {
    const fastest = matched.reduce((a, b) => ((a.durationMinutes || 99999) <= (b.durationMinutes || 99999) ? a : b));
    const cheapest = matched.reduce((a, b) => ((a.fare || 99999) <= (b.fare || 99999) ? a : b));
    const avgDurMin = Math.round(matched.reduce((s, x) => s + (x.durationMinutes || 0), 0) / matched.length);
    insights = {
      fastestNumber: fastest.number,
      fastestDuration: fastest.duration,
      cheapestNumber: cheapest.number,
      cheapestFare: cheapest.fare,
      avgDuration: formatDuration(avgDurMin),
    };
  }

  return { total: matched.length, items: matched.slice(off, off + lim), insights };
}

// Station Board (Live Scheduled Arrivals & Departures for ANY of the 8,989 stations)
export function getStationBoard(codeOrName) {
  const raw = String(codeOrName || "").trim();
  if (!raw) return null;
  const codes = resolveStationCodes(raw);
  let station = null;
  for (const c of codes) {
    const found = db.prepare("SELECT code, name, lat, lng, state, zone FROM stations WHERE UPPER(code) = ?").get(c);
    if (found) { station = found; break; }
  }
  if (!station) {
    station = db.prepare("SELECT code, name, lat, lng, state, zone FROM stations WHERE LOWER(name) LIKE ? ORDER BY name ASC LIMIT 1").get(`%${raw.toLowerCase()}%`);
  }
  if (!station) return null;

  const queryCodes = Array.from(expandCodeAliases(station.code));
  const placeholders = queryCodes.map(() => "?").join(",");
  const rows = db.prepare(`
    SELECT t.number, t.name, t.type, t.from_station, t.to_station,
           s.arrival, s.departure, s.platform, s.stop_order,
           (SELECT MAX(stop_order) FROM train_stops WHERE train_id = t.id) AS max_order
    FROM train_stops s
    JOIN trains t ON t.id = s.train_id
    WHERE UPPER(s.code) IN (${placeholders})
    ORDER BY
      CASE WHEN s.departure != 'End' AND s.departure != '—' THEN s.departure ELSE s.arrival END ASC
    LIMIT 120
  `).all(...queryCodes);

  let departures = 0;
  let arrivals = 0;
  const entries = rows.map(r => {
    const isOrigin = r.stop_order === 1 || r.arrival === "Start";
    const isDest = r.stop_order === r.max_order || r.departure === "End";
    let direction = "through";
    if (isOrigin) { direction = "departure"; departures += 1; }
    else if (isDest) { direction = "arrival"; arrivals += 1; }
    else { departures += 1; arrivals += 1; }

    return {
      number: r.number,
      name: r.name,
      type: r.type,
      from: r.from_station,
      to: r.to_station,
      arrival: r.arrival,
      departure: r.departure,
      time: isDest ? r.arrival : r.departure,
      platform: r.platform || 1,
      direction,
    };
  });

  return {
    station,
    counts: { total: entries.length, departures, arrivals },
    entries,
  };
}

// Fast SQL 1-stop connecting route finder across all 5,208 trains!
export function findConnectingRoutes(fromQuery, toQuery) {
  const from = String(fromQuery || "").trim();
  const to = String(toQuery || "").trim();
  if (!from || !to) return [];

  const fromCodes = Array.from(resolveStationCodes(from));
  const toCodes = Array.from(resolveStationCodes(to));
  if (!fromCodes.length || !toCodes.length) return [];

  const fPh = fromCodes.map(() => "?").join(",");
  const tPh = toCodes.map(() => "?").join(",");

  const fromRows = db.prepare(`
    SELECT DISTINCT s1.train_id, s1.station AS orig_name, s1.code AS orig_code, s1.departure AS orig_dep, s1.distance_km AS orig_km,
           s2.station AS hub_name, s2.code AS hub_code, s2.arrival AS hub_arr, s2.distance_km AS hub_km,
           t.number, t.name, t.base_fare, t.distance_km AS total_km
    FROM train_stops s1
    JOIN train_stops s2 ON s1.train_id = s2.train_id AND s2.stop_order > s1.stop_order
    JOIN trains t ON t.id = s1.train_id
    WHERE UPPER(s1.code) IN (${fPh})
    LIMIT 250
  `).all(...fromCodes);

  if (!fromRows.length) return [];

  const toRows = db.prepare(`
    SELECT DISTINCT s1.train_id, s1.station AS hub_name, s1.code AS hub_code, s1.departure AS hub_dep, s1.distance_km AS hub_km,
           s2.station AS dest_name, s2.code AS dest_code, s2.arrival AS dest_arr, s2.distance_km AS dest_km,
           t.number, t.name, t.base_fare, t.distance_km AS total_km
    FROM train_stops s1
    JOIN train_stops s2 ON s1.train_id = s2.train_id AND s2.stop_order > s1.stop_order
    JOIN trains t ON t.id = s1.train_id
    WHERE UPPER(s2.code) IN (${tPh})
    LIMIT 250
  `).all(...toCodes);

  const toByHub = new Map();
  for (const r of toRows) {
    if (!toByHub.has(r.hub_code)) toByHub.set(r.hub_code, []);
    toByHub.get(r.hub_code).push(r);
  }

  const seen = new Set();
  const results = [];
  for (const l1 of fromRows) {
    const matches = toByHub.get(l1.hub_code);
    if (!matches) continue;
    for (const l2 of matches) {
      if (l1.train_id === l2.train_id) continue;
      const key = `${l1.number}-${l1.hub_code}-${l2.number}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const seg1Km = Math.max(10, l1.hub_km - l1.orig_km);
      const seg2Km = Math.max(10, l2.dest_km - l2.hub_km);
      const fare1 = Math.max(50, Math.round((l1.base_fare * (seg1Km / Math.max(1, l1.total_km))) / 5) * 5);
      const fare2 = Math.max(50, Math.round((l2.base_fare * (seg2Km / Math.max(1, l2.total_km))) / 5) * 5);

      results.push({
        viaStation: l1.hub_name,
        viaCode: l1.hub_code,
        totalDistanceKm: seg1Km + seg2Km,
        combinedMinFare: fare1 + fare2,
        leg1: { number: l1.number, name: l1.name, from: l1.orig_name, to: l1.hub_name, departure: l1.orig_dep, arrival: l1.hub_arr, minFare: fare1 },
        leg2: { number: l2.number, name: l2.name, from: l2.hub_name, to: l2.dest_name, departure: l2.hub_dep, arrival: l2.dest_arr, minFare: fare2 },
      });
    }
  }

  return results
    .sort((a, b) => a.totalDistanceKm - b.totalDistanceKm || a.combinedMinFare - b.combinedMinFare)
    .slice(0, 6);
}

export function createTrainRecord(input) {
  const number = String(input.number || "").trim();
  const name = String(input.name || "").trim();
  const type = String(input.type || "Express").trim();
  const from = String(input.from || "").trim();
  const to = String(input.to || "").trim();
  const departure = String(input.departure || "").trim();
  const arrival = String(input.arrival || "").trim();
  const days = String(input.days || "Daily").trim();
  const pantry = input.pantry ? 1 : 0;
  const runDays = Array.isArray(input.runDays) && input.runDays.length
    ? input.runDays : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const coaches = Array.isArray(input.coaches) && input.coaches.length
    ? input.coaches : ["ENG", "SLR", "GEN", "S1", "S2", "S3", "B1", "B2", "A1", "SLR"];

  const classEntries = Array.isArray(input.classes) ? input.classes : [];
  if (!/^\d{4,6}$/.test(number)) throw new Error("Train number must be 4–6 digits.");
  if (!name || !from || !to) throw new Error("Train name, origin, and destination are required.");
  if (!/^\d{2}:\d{2}$/.test(departure) || !/^\d{2}:\d{2}$/.test(arrival)) {
    throw new Error("Departure and arrival times must use HH:MM format.");
  }
  if (!classEntries.length) throw new Error("Add at least one travel class with fare.");

  const parsedId = Number(number);
  const durationMinutes = Number(input.durationMinutes) > 0 ? Number(input.durationMinutes) : computeDurationMinutes(departure, arrival);
  const duration = String(input.duration || formatDuration(durationMinutes));
  const baseFare = Math.min(...classEntries.map(c => Number(c.fare)));
  const distKm = Math.max(100, Math.round(durationMinutes * 0.9));

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO trains (
        id, number, name, type, from_station, to_station, from_code, to_code,
        departure, arrival, duration, duration_minutes, distance_km, days,
        run_days_json, base_fare, pantry, coaches_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parsedId, number, name, type, from, to,
      from.slice(0, 4).toUpperCase(), to.slice(0, 4).toUpperCase(),
      departure, arrival, duration, durationMinutes, distKm, days,
      JSON.stringify(runDays), baseFare, pantry, JSON.stringify(coaches)
    );
    const insertClass = db.prepare("INSERT INTO train_classes (train_id, class_code, fare, capacity) VALUES (?, ?, ?, ?)");
    for (const c of classEntries) {
      insertClass.run(parsedId, String(c.classCode).toUpperCase(), Math.round(Number(c.fare)), Number(c.capacity || 64));
    }
    const insertStop = db.prepare(`
      INSERT INTO train_stops (train_id, stop_order, station, code, arrival, departure, halt, distance_km, day, platform)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertStop.run(parsedId, 1, from, from.slice(0, 4).toUpperCase(), "Start", departure, "—", 0, 1, 1);
    insertStop.run(parsedId, 2, to, to.slice(0, 4).toUpperCase(), arrival, "End", "—", distKm, arrival < departure ? 2 : 1, 1);
  });
  tx();
  return findTrain(parsedId);
}

export function updateTrainRecord(idOrNumber, input) {
  const existing = findTrain(idOrNumber);
  if (!existing) return null;
  const name = input.name !== undefined ? String(input.name).trim() : existing.name;
  const type = input.type !== undefined ? String(input.type).trim() : existing.type;
  const departure = input.departure !== undefined ? String(input.departure).trim() : existing.departure;
  const arrival = input.arrival !== undefined ? String(input.arrival).trim() : existing.arrival;
  const days = input.days !== undefined ? String(input.days).trim() : existing.days;
  const pantry = input.pantry !== undefined ? (input.pantry ? 1 : 0) : (existing.pantry ? 1 : 0);
  const durationMinutes = Number(input.durationMinutes) > 0 ? Number(input.durationMinutes) : computeDurationMinutes(departure, arrival);
  const duration = input.duration ? String(input.duration) : formatDuration(durationMinutes);

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE trains SET name = ?, type = ?, departure = ?, arrival = ?, duration = ?, duration_minutes = ?, days = ?, pantry = ? WHERE id = ?
    `).run(name, type, departure, arrival, duration, durationMinutes, days, pantry, existing.id);

    if (Array.isArray(input.classes) && input.classes.length) {
      db.prepare("DELETE FROM train_classes WHERE train_id = ?").run(existing.id);
      const insertClass = db.prepare("INSERT INTO train_classes (train_id, class_code, fare, capacity) VALUES (?, ?, ?, ?)");
      let minFare = Infinity;
      for (const c of input.classes) {
        const fare = Math.round(Number(c.fare));
        minFare = Math.min(minFare, fare);
        insertClass.run(existing.id, String(c.classCode).toUpperCase(), fare, Number(c.capacity || 64));
      }
      db.prepare("UPDATE trains SET base_fare = ? WHERE id = ?").run(minFare, existing.id);
    }
  });
  tx();
  return findTrain(existing.id);
}

export function deleteTrainRecord(idOrNumber) {
  const existing = findTrain(idOrNumber);
  if (!existing) return false;
  db.prepare("DELETE FROM trains WHERE id = ?").run(existing.id);
  return true;
}

export function countStops() {
  return db.prepare("SELECT COUNT(*) AS c FROM train_stops").get().c;
}

// Compute real-time timetable-based [lat, lng] positions for active trains across India right now.
export function getAllIndiaLiveFleet({ limit = 150, type = "all" } = {}) {
  const now = new Date();
  // Use IST (UTC+5:30) so Vercel US servers match Indian Railways timetables accurately!
  const istOffsetMs = (5 * 60 + 30) * 60 * 1000;
  const ist = new Date(now.getTime() + istOffsetMs);
  const nowMinOfDay = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const lim = Math.max(10, Math.min(300, Number(limit) || 150));
  const tf = String(type || "all").trim().toLowerCase();

  const where = ["t.distance_km >= 180"];
  const params = [];
  if (tf && tf !== "all") {
    if (tf === "rajdhani") where.push("(LOWER(t.type) LIKE '%raj%' OR LOWER(t.name) LIKE '%rajdhani%')");
    else if (tf === "shatabdi") where.push("(LOWER(t.type) LIKE '%sht%' OR LOWER(t.name) LIKE '%shatabdi%')");
    else if (tf === "vande bharat") where.push("LOWER(t.name) LIKE '%vande%'");
    else if (tf === "duronto") where.push("(LOWER(t.type) LIKE '%drnt%' OR LOWER(t.name) LIKE '%duronto%')");
    else if (tf === "garib rath") where.push("(LOWER(t.name) LIKE '%garib%' OR LOWER(t.type) LIKE '%gr%')");
    else if (tf === "superfast") where.push("(LOWER(t.type) LIKE '%sf%' OR LOWER(t.type) LIKE '%superfast%')");
    else if (tf === "express") where.push("LOWER(t.type) LIKE '%exp%'");
  }

  // Prioritize iconic long-distance & premium trains first for a clean map
  const rows = db.prepare(`
    SELECT t.*
    FROM trains t
    WHERE ${where.join(" AND ")}
    ORDER BY
      CASE
        WHEN LOWER(t.name) LIKE '%rajdhani%' OR LOWER(t.name) LIKE '%vande%' OR LOWER(t.name) LIKE '%shatabdi%' THEN 0
        WHEN LOWER(t.name) LIKE '%duronto%' OR LOWER(t.name) LIKE '%garib%' THEN 1
        WHEN LOWER(t.type) LIKE '%sf%' OR LOWER(t.type) LIKE '%superfast%' THEN 2
        ELSE 3
      END,
      t.distance_km DESC
    LIMIT 600
  `).all(...params);

  const liveTrains = [];
  for (const row of rows) {
    if (liveTrains.length >= lim) break;
    const stops = stmtStops.all(row.id);
    if (stops.length < 2) continue;

    // Resolve coordinates for stops
    const first = stops[0];
    const last = stops[stops.length - 1];
    const startMin = toMinutes(first.departure === "End" ? first.arrival : first.departure, 1);
    const endMin = toMinutes(last.arrival === "Start" ? last.departure : last.arrival, Math.max(1, last.day));
    if (startMin === null || endMin === null) continue;

    const totalDur = Math.max(30, endMin > startMin ? endMin - startMin : (row.duration_minutes || 600));
    // Daily running trains wrap across midnight smoothly in IST
    const elapsedToday = ((nowMinOfDay - (startMin % 1440)) + 1440) % 1440;
    let activeElapsed = null;
    if (elapsedToday < totalDur) {
      activeElapsed = elapsedToday;
    } else if (totalDur > 1440 && elapsedToday + 1440 < totalDur) {
      activeElapsed = elapsedToday + 1440;
    }
    if (activeElapsed === null) continue;

    const ratio = Math.max(0.02, Math.min(0.98, activeElapsed / totalDur));
    const currentAbsMin = startMin + activeElapsed;

    let fromIdx = 0;
    for (let i = 0; i < stops.length - 1; i += 1) {
      const sStart = toMinutes(stops[i].departure === "End" ? stops[i].arrival : stops[i].departure, stops[i].day) ?? (startMin + (totalDur * i) / (stops.length - 1));
      const sEnd = toMinutes(stops[i + 1].arrival === "Start" ? stops[i + 1].departure : stops[i + 1].arrival, stops[i + 1].day) ?? (startMin + (totalDur * (i + 1)) / (stops.length - 1));
      if (currentAbsMin >= sStart && currentAbsMin <= sEnd) { fromIdx = i; break; }
      if (currentAbsMin > sEnd) fromIdx = i;
    }
    const toIdx = Math.min(stops.length - 1, fromIdx + 1);
    const a = stops[fromIdx];
    const b = stops[toIdx];
    const aCoords = resolveCoords(a.code);
    const bCoords = resolveCoords(b.code);
    if (!aCoords || !bCoords) continue;

    const segStart = toMinutes(a.departure === "End" ? a.arrival : a.departure, a.day) ?? (startMin + (totalDur * fromIdx) / (stops.length - 1));
    const segEnd = toMinutes(b.arrival === "Start" ? b.departure : b.arrival, b.day) ?? (startMin + (totalDur * toIdx) / (stops.length - 1));
    const segDur = Math.max(1, segEnd - segStart);
    const segRatio = Math.max(0, Math.min(1, (currentAbsMin - segStart) / segDur));
    const lat = Number((aCoords[0] + (bCoords[0] - aCoords[0]) * segRatio).toFixed(4));
    const lng = Number((aCoords[1] + (bCoords[1] - aCoords[1]) * segRatio).toFixed(4));
    const segDist = Math.max(0, b.distance_km - a.distance_km);
    const speedKmh = Math.min(130, Math.max(25, Math.round((segDist / segDur) * 60)));

    let category = "express";
    const hn = `${row.type} ${row.name}`.toLowerCase();
    if (/raj|vande|shatabdi|sht/.test(hn)) category = "premium";
    else if (/dur|garib/.test(hn)) category = "special";
    else if (/sf|superfast/.test(hn)) category = "superfast";

    liveTrains.push({
      id: row.id,
      number: row.number,
      name: row.name,
      type: row.type,
      category,
      from: row.from_station,
      to: row.to_station,
      currentStation: a.station,
      currentCode: a.code,
      nextStation: b.station,
      nextCode: b.code,
      lat,
      lng,
      progressPercent: Math.round(ratio * 100),
      speedKmh,
      distanceKm: row.distance_km,
    });
  }

  // Also return major junction stations with coordinates & active train counts
  const hubCodes = [
    "NDLS", "HWH", "PNBE", "CNB", "BCT", "CSTM", "MAS", "SBC", "HYB", "SC",
    "BPL", "NGP", "JP", "ADI", "PUNE", "LKO", "BSB", "ALD", "MGS", "GHY",
    "BBS", "VSKP", "BZA", "ASR", "KOTA", "BRC", "ST", "JBP", "GAYA", "DHN",
    "NJP", "JAT", "TVC", "ERS", "MYS", "PURI", "LTT", "BDTS", "NZM", "ANVT",
  ];
  const ph = hubCodes.map(() => "?").join(",");
  const hubs = db.prepare(`
    SELECT s.code, s.name, s.lat, s.lng, s.state, s.zone,
           (SELECT COUNT(DISTINCT ts.train_id) FROM train_stops ts WHERE UPPER(ts.code) = UPPER(s.code)) AS trainCount
    FROM stations s
    WHERE UPPER(s.code) IN (${ph}) AND s.lat IS NOT NULL AND s.lng IS NOT NULL
  `).all(...hubCodes);

  return {
    checkedAtIST: `${String(ist.getUTCHours()).padStart(2, "0")}:${String(ist.getUTCMinutes()).padStart(2, "0")} IST`,
    totalActive: liveTrains.length,
    trains: liveTrains,
    hubs,
  };
}
