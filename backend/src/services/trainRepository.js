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

function hydrateTrain(row) {
  if (!row) return null;
  const classRows = db.prepare(
    "SELECT class_code, fare, capacity FROM train_classes WHERE train_id = ? ORDER BY fare ASC"
  ).all(row.id);

  const stopRows = db.prepare(
    "SELECT station, code, arrival, departure, halt, distance_km, day, platform FROM train_stops WHERE train_id = ? ORDER BY stop_order ASC"
  ).all(row.id);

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
    departure: row.departure,
    arrival: row.arrival,
    duration: row.duration,
    durationMinutes: row.duration_minutes,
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
      coords: getStationCoords(s.code),
    })),
  };
}

export function listTrains() {
  return db.prepare("SELECT * FROM trains ORDER BY departure ASC, number ASC").all().map(hydrateTrain);
}

export function findTrain(idOrNumber) {
  const key = String(idOrNumber || "").trim();
  const row = db.prepare("SELECT * FROM trains WHERE CAST(id AS TEXT) = ? OR number = ?").get(key, key);
  return hydrateTrain(row);
}

export function getAllStationsFromDb() {
  return db.prepare(`
    SELECT from_station AS station FROM trains
    UNION
    SELECT to_station AS station FROM trains
    UNION
    SELECT station FROM train_stops
    ORDER BY station ASC
  `).all().map(r => r.station);
}

function stationMatches(stop, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return false;
  const name = stop.station.toLowerCase();
  const code = stop.code.toLowerCase();
  if (code === q || name === q) return true;
  if (name.startsWith(q)) return true;
  const words = name.split(/[\s-]+/);
  return words.some(w => w.startsWith(q) && (q.length >= 3 || w === q));
}

function scaleFareForSegment(fullFare, cls, ratio) {
  if (ratio >= 0.99) return fullFare;
  const minFloor = CLASS_META[cls]?.minFare ?? 50;
  const raw = Math.round((fullFare * Math.max(0.18, ratio)) / 5) * 5;
  return Math.max(minFloor, Math.min(fullFare, raw));
}

// Match trains that visit `from` before `to` (supports intermediate stops + proportional approx. fares!)
export function searchTrainsBySegment(fromQuery, toQuery, classFilter = "") {
  const from = String(fromQuery || "").trim();
  const to = String(toQuery || "").trim();
  const all = listTrains();

  const matches = [];
  for (const train of all) {
    if (classFilter && classFilter !== "ALL" && !train.classes.includes(classFilter)) continue;

    const stops = train.stops || [];
    if (!from && !to) {
      matches.push({ ...train, isSegment: false });
      continue;
    }

    if (from && !to) {
      const idx = stops.findIndex(s => stationMatches(s, from));
      if (idx >= 0 && idx < stops.length - 1) matches.push({ ...train, isSegment: idx > 0 });
      continue;
    }

    if (!from && to) {
      const idx = stops.findIndex(s => stationMatches(s, to));
      if (idx > 0) matches.push({ ...train, isSegment: idx < stops.length - 1 });
      continue;
    }

    // Both `from` and `to` given — match ordered stops!
    const fromIdx = stops.findIndex(s => stationMatches(s, from));
    if (fromIdx < 0) continue;
    const toIdx = stops.findIndex((s, i) => i > fromIdx && stationMatches(s, to));
    if (toIdx < 0) continue;

    const originStop = stops[fromIdx];
    const destStop = stops[toIdx];
    const isSegment = fromIdx > 0 || toIdx < stops.length - 1;
    const totalKm = Math.max(1, stops[stops.length - 1].distanceKm || 1);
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

    matches.push({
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
    });
  }

  return matches;
}

// 1-stop connecting routes via a shared intermediate hub station
export function findConnectingRoutes(fromQuery, toQuery) {
  const from = String(fromQuery || "").trim();
  const to = String(toQuery || "").trim();
  if (!from || !to) return [];

  const all = listTrains();
  const fromTrains = [];
  const toTrains = [];

  for (const t of all) {
    const fIdx = t.stops.findIndex(s => stationMatches(s, from));
    if (fIdx >= 0 && fIdx < t.stops.length - 1) fromTrains.push({ train: t, fromIdx: fIdx });
    const tIdx = t.stops.findIndex(s => stationMatches(s, to));
    if (tIdx > 0) toTrains.push({ train: t, toIdx: tIdx });
  }

  const seenKeys = new Set();
  const results = [];

  for (const leg1 of fromTrains) {
    for (let h1 = leg1.fromIdx + 1; h1 < leg1.train.stops.length; h1 += 1) {
      const hub = leg1.train.stops[h1];
      for (const leg2 of toTrains) {
        if (leg1.train.id === leg2.train.id) continue;
        const h2 = leg2.train.stops.findIndex((s, i) => i < leg2.toIdx && s.code === hub.code);
        if (h2 < 0) continue;

        const key = `${leg1.train.number}-${hub.code}-${leg2.train.number}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const seg1Km = hub.distanceKm - leg1.train.stops[leg1.fromIdx].distanceKm;
        const seg2Km = leg2.train.stops[leg2.toIdx].distanceKm - leg2.train.stops[h2].distanceKm;
        const leg1TotalKm = Math.max(1, leg1.train.stops[leg1.train.stops.length - 1].distanceKm);
        const leg2TotalKm = Math.max(1, leg2.train.stops[leg2.train.stops.length - 1].distanceKm);

        const leg1MinFare = Math.min(...leg1.train.classes.map(c => scaleFareForSegment(leg1.train.classFares[c], c, seg1Km / leg1TotalKm)));
        const leg2MinFare = Math.min(...leg2.train.classes.map(c => scaleFareForSegment(leg2.train.classFares[c], c, seg2Km / leg2TotalKm)));

        results.push({
          viaStation: hub.station,
          viaCode: hub.code,
          totalDistanceKm: seg1Km + seg2Km,
          combinedMinFare: leg1MinFare + leg2MinFare,
          leg1: {
            number: leg1.train.number,
            name: leg1.train.name,
            from: leg1.train.stops[leg1.fromIdx].station,
            to: hub.station,
            departure: leg1.train.stops[leg1.fromIdx].departure,
            arrival: hub.arrival === "Start" ? hub.departure : hub.arrival,
            minFare: leg1MinFare,
          },
          leg2: {
            number: leg2.train.number,
            name: leg2.train.name,
            from: hub.station,
            to: leg2.train.stops[leg2.toIdx].station,
            departure: leg2.train.stops[h2].departure === "End" ? leg2.train.stops[h2].arrival : leg2.train.stops[h2].departure,
            arrival: leg2.train.stops[leg2.toIdx].arrival,
            minFare: leg2MinFare,
          },
        });
      }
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
    ? input.runDays
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const coaches = Array.isArray(input.coaches) && input.coaches.length
    ? input.coaches
    : ["ENG", "SLR", "GEN", "S1", "S2", "S3", "B1", "B2", "A1", "SLR"];

  const classEntries = Array.isArray(input.classes) ? input.classes : [];
  if (!/^\d{4,6}$/.test(number)) throw new Error("Train number must be 4–6 digits.");
  if (!name || !from || !to) throw new Error("Train name, origin, and destination are required.");
  if (!/^\d{2}:\d{2}$/.test(departure) || !/^\d{2}:\d{2}$/.test(arrival)) {
    throw new Error("Departure and arrival times must use HH:MM format.");
  }
  if (!classEntries.length) throw new Error("Add at least one travel class with fare.");

  const parsedId = Number(number);
  const durationMinutes = Number(input.durationMinutes) > 0
    ? Number(input.durationMinutes)
    : computeDurationMinutes(departure, arrival);
  const duration = String(input.duration || formatDuration(durationMinutes));
  const baseFare = Math.min(...classEntries.map(c => Number(c.fare)));

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO trains (
        id, number, name, type, from_station, to_station,
        departure, arrival, duration, duration_minutes, days,
        run_days_json, base_fare, pantry, coaches_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parsedId, number, name, type, from, to,
      departure, arrival, duration, durationMinutes, days,
      JSON.stringify(runDays), baseFare, pantry, JSON.stringify(coaches)
    );

    const insertClass = db.prepare(
      "INSERT INTO train_classes (train_id, class_code, fare, capacity) VALUES (?, ?, ?, ?)"
    );
    for (const c of classEntries) {
      const code = String(c.classCode || "").trim().toUpperCase();
      const fare = Number(c.fare);
      const capacity = Number(c.capacity || 64);
      if (!code || fare < 0) throw new Error(`Invalid fare for ${code || "class"}.`);
      insertClass.run(parsedId, code, Math.round(fare), capacity);
    }

    const stops = Array.isArray(input.stops) && input.stops.length >= 2
      ? input.stops
      : [
          { station: from, code: from.slice(0, 4).toUpperCase(), arrival: "Start", departure, halt: "—", distanceKm: 0, day: 1, platform: 1 },
          { station: to, code: to.slice(0, 4).toUpperCase(), arrival, departure: "End", halt: "—", distanceKm: Math.max(100, Math.round(durationMinutes * 0.9)), day: arrival < departure ? 2 : 1, platform: 1 },
        ];

    const insertStop = db.prepare(`
      INSERT INTO train_stops (
        train_id, stop_order, station, code, arrival, departure,
        halt, distance_km, day, platform
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stops.forEach((s, idx) => {
      insertStop.run(
        parsedId, idx + 1, String(s.station || "").trim(), String(s.code || "").trim().toUpperCase() || "STN",
        String(s.arrival || "—"), String(s.departure || "—"), String(s.halt || "—"),
        Number(s.distanceKm || 0), Number(s.day || 1), Number(s.platform || 1)
      );
    });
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
  const durationMinutes = Number(input.durationMinutes) > 0
    ? Number(input.durationMinutes)
    : computeDurationMinutes(departure, arrival);
  const duration = input.duration ? String(input.duration) : formatDuration(durationMinutes);

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE trains
      SET name = ?, type = ?, departure = ?, arrival = ?, duration = ?,
          duration_minutes = ?, days = ?, pantry = ?
      WHERE id = ?
    `).run(name, type, departure, arrival, duration, durationMinutes, days, pantry, existing.id);

    if (Array.isArray(input.classes) && input.classes.length) {
      db.prepare("DELETE FROM train_classes WHERE train_id = ?").run(existing.id);
      const insertClass = db.prepare(
        "INSERT INTO train_classes (train_id, class_code, fare, capacity) VALUES (?, ?, ?, ?)"
      );
      let minFare = Infinity;
      for (const c of input.classes) {
        const code = String(c.classCode || "").trim().toUpperCase();
        const fare = Math.round(Number(c.fare));
        const capacity = Number(c.capacity || 64);
        if (!code || fare < 0) throw new Error(`Invalid fare for ${code || "class"}.`);
        minFare = Math.min(minFare, fare);
        insertClass.run(existing.id, code, fare, capacity);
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

export function countTrains() {
  return db.prepare("SELECT COUNT(*) AS c FROM trains").get().c;
}
