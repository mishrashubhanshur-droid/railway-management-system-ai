import db from "../db.js";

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
  } catch {
    // keep default
  }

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
    stops: stopRows.map(s => ({
      station: s.station,
      code: s.code,
      arrival: s.arrival,
      departure: s.departure,
      halt: s.halt,
      distanceKm: s.distance_km,
      day: s.day,
      platform: s.platform,
    })),
  };
}

export function listTrains() {
  const rows = db.prepare("SELECT * FROM trains ORDER BY departure ASC, number ASC").all();
  return rows.map(hydrateTrain);
}

export function findTrain(idOrNumber) {
  const key = String(idOrNumber || "").trim();
  const row = db.prepare(
    "SELECT * FROM trains WHERE CAST(id AS TEXT) = ? OR number = ?"
  ).get(key, key);
  return hydrateTrain(row);
}

export function getAllStationsFromDb() {
  const rows = db.prepare(`
    SELECT from_station AS station FROM trains
    UNION
    SELECT to_station AS station FROM trains
    UNION
    SELECT station FROM train_stops
    ORDER BY station ASC
  `).all();
  return rows.map(r => r.station);
}

export function computeDurationMinutes(dep, arr) {
  const [dh, dm] = String(dep || "00:00").split(":").map(Number);
  const [ah, am] = String(arr || "00:00").split(":").map(Number);
  if ([dh, dm, ah, am].some(Number.isNaN)) return 0;
  let diff = (ah * 60 + am) - (dh * 60 + dm);
  if (diff <= 0) diff += 1440;
  return diff;
}

export function formatDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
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

  const classEntries = Array.isArray(input.classes) ? input.classes : [];
  if (!/^\d{4,6}$/.test(number)) throw new Error("Train number must be 4–6 digits.");
  if (!name || !from || !to) throw new Error("Train name, origin, and destination are required.");
  if (!/^\d{2}:\d{2}$/.test(departure) || !/^\d{2}:\d{2}$/.test(arrival)) {
    throw new Error("Departure and arrival times must use HH:MM format.");
  }
  if (!classEntries.length) throw new Error("Add at least one travel class with fare and capacity.");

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
        run_days_json, base_fare, pantry
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parsedId, number, name, type, from, to,
      departure, arrival, duration, durationMinutes, days,
      JSON.stringify(runDays), baseFare, pantry
    );

    const insertClass = db.prepare(
      "INSERT INTO train_classes (train_id, class_code, fare, capacity) VALUES (?, ?, ?, ?)"
    );
    for (const c of classEntries) {
      const code = String(c.classCode || "").trim().toUpperCase();
      const fare = Number(c.fare);
      const capacity = Number(c.capacity);
      if (!code || fare < 0 || !Number.isInteger(capacity) || capacity < 1) {
        throw new Error(`Invalid class entry for ${code || "unknown class"}.`);
      }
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
        parsedId,
        idx + 1,
        String(s.station || "").trim(),
        String(s.code || "").trim().toUpperCase() || "STN",
        String(s.arrival || "—"),
        String(s.departure || "—"),
        String(s.halt || "—"),
        Number(s.distanceKm || 0),
        Number(s.day || 1),
        Number(s.platform || 1)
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
        const capacity = Number(c.capacity);
        if (!code || fare < 0 || !Number.isInteger(capacity) || capacity < 1) {
          throw new Error(`Invalid class entry for ${code || "unknown class"}.`);
        }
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
