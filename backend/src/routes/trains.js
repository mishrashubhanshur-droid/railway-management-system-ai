import { Router } from "express";
import { CLASS_META } from "../data/trains.js";
import {
  countStops,
  createTrainRecord,
  deleteTrainRecord,
  findConnectingRoutes,
  findTrain,
  getAllIndiaLiveFleet,
  getStationBoard,
  searchStations,
  searchTrainsPaged,
  updateTrainRecord,
} from "../services/trainRepository.js";
import { enrichTrain, isValidDate } from "../services/availabilityService.js";
import { requireAdmin } from "../services/authService.js";
import { fetchLiveTrainStatus, getRailwayApiConfig } from "../services/railwayApiService.js";

const router = Router();

function computeScheduleProgress(train, dateStr) {
  const stops = train.stops || [];
  if (!stops.length) return { phase: "UNKNOWN", progressPercent: 0, currentStation: train.from, nextStation: train.to, stops: [] };

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const toMinutes = (hhmm, day = 1) => {
    const [h, m] = String(hhmm || "00:00").split(":").map(Number);
    return Number.isNaN(h) || Number.isNaN(m) ? null : (Number(day || 1) - 1) * 1440 + h * 60 + m;
  };

  const firstStop = stops[0];
  const lastStop = stops[stops.length - 1];
  const startMin = toMinutes(firstStop.departure, firstStop.day) ?? 0;
  const endMin = toMinutes(lastStop.arrival, lastStop.day) ?? (train.durationMinutes || 600);
  const totalDur = Math.max(1, endMin - startMin);
  const totalKm = lastStop.distanceKm || 0;

  let phase = "SCHEDULED", progressRatio = 0, currentIdx = 0;
  if (dateStr < todayStr) { phase = "COMPLETED"; progressRatio = 1; currentIdx = stops.length - 1; }
  else if (dateStr > todayStr) { phase = "SCHEDULED"; progressRatio = 0; currentIdx = 0; }
  else {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (nowMin < startMin) { phase = "SCHEDULED"; }
    else if (nowMin >= endMin) { phase = "COMPLETED"; progressRatio = 1; currentIdx = stops.length - 1; }
    else {
      phase = "IN_TRANSIT";
      progressRatio = Math.max(0.01, Math.min(0.99, (nowMin - startMin) / totalDur));
      for (let i = 0; i < stops.length; i += 1) {
        const stopMin = toMinutes(stops[i].arrival === "Start" ? stops[i].departure : stops[i].arrival, stops[i].day);
        if (stopMin !== null && stopMin <= nowMin) currentIdx = i;
      }
    }
  }

  const nextIdx = Math.min(stops.length - 1, currentIdx + 1);
  return {
    phase,
    statusText: phase === "COMPLETED" ? "Scheduled Arrival Completed" : phase === "SCHEDULED" ? `Scheduled Departure at ${train.departure}` : `En Route · Near ${stops[currentIdx].station}`,
    progressPercent: Math.round(progressRatio * 100),
    coveredKm: Math.round(totalKm * progressRatio),
    totalKm,
    currentStation: stops[currentIdx].station,
    nextStation: stops[nextIdx].station,
    nextPlatform: stops[nextIdx].platform,
    checkedAt: now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
    stops: stops.map((s, idx) => ({
      ...s,
      state: phase === "COMPLETED" ? "passed" : phase === "SCHEDULED" ? "upcoming" : idx < currentIdx ? "passed" : idx === currentIdx ? "current" : "upcoming",
    })),
  };
}

router.get("/meta/stations", (req, res) => {
  const q = String(req.query.q || "").trim();
  const limit = Number(req.query.limit || 25);
  const rows = searchStations(q, limit);
  res.json({ success: true, count: rows.length, data: rows.map(r => r.name), items: rows, classes: CLASS_META });
});

router.get("/live/fleet", (req, res) => {
  const limit = Number(req.query.limit || 150);
  const type = String(req.query.type || "all").trim();
  const data = getAllIndiaLiveFleet({ limit, type });
  res.json({ success: true, source: "RailMitra All-India Timetable Engine", totalStopsInDb: countStops(), data });
});

router.get("/station/:code/board", (req, res) => {
  const board = getStationBoard(req.params.code);
  if (!board) return res.status(404).json({ success: false, message: "Station not found." });
  res.json({ success: true, data: board });
});

router.get("/connect", (req, res) => {
  const from = String(req.query.from || "").trim();
  const to = String(req.query.to || "").trim();
  if (!from || !to) return res.json({ success: true, count: 0, data: [] });
  const connections = findConnectingRoutes(from, to);
  res.json({ success: true, count: connections.length, data: connections });
});

router.get("/", (req, res) => {
  const from = String(req.query.from || "").trim();
  const to = String(req.query.to || "").trim();
  const query = String(req.query.q || "").trim();
  const classFilter = String(req.query.class || "").trim().toUpperCase();
  const typeFilter = String(req.query.type || "").trim();
  const sort = String(req.query.sort || "departure").trim().toLowerCase();
  const date = String(req.query.date || "").trim();
  const limit = Math.max(1, Math.min(100, Number(req.query.limit || 30)));
  const offset = Math.max(0, Number(req.query.offset || 0));

  if (date && !isValidDate(date)) {
    return res.status(400).json({ success: false, message: "Please provide a valid journey date (YYYY-MM-DD)." });
  }

  const { total, items, insights } = searchTrainsPaged({ from, to, query, classFilter, typeFilter, sort, limit, offset });
  const enriched = items.map(t => enrichTrain(t, date));
  const connecting = total === 0 && from && to ? findConnectingRoutes(from, to) : [];

  res.json({
    success: true,
    total,
    count: enriched.length,
    offset,
    limit,
    hasMore: offset + enriched.length < total,
    insights: insights || null,
    data: enriched,
    connecting,
  });
});

router.get("/:id/status", async (req, res) => {
  const train = findTrain(req.params.id);
  if (!train) return res.status(404).json({ success: false, message: "Train not found." });

  const date = String(req.query.date || new Date().toISOString().slice(0, 10)).trim();
  if (!isValidDate(date)) return res.status(400).json({ success: false, message: "Please provide a valid date (YYYY-MM-DD)." });

  const apiCfg = getRailwayApiConfig();
  if (apiCfg.configured) {
    const today = new Date().toISOString().slice(0, 10);
    const dayDiff = Math.max(0, Math.min(4, Math.floor((Date.parse(today) - Date.parse(date)) / 86400000)));
    try {
      const live = await fetchLiveTrainStatus(train.number, dayDiff);
      if (live.ok) {
        return res.json({
          success: true, source: apiCfg.host, mode: "external",
          data: { trainId: train.id, trainNumber: train.number, trainName: train.name, date, liveData: live.data, stops: train.stops || [], coaches: train.coaches || [] },
        });
      }
    } catch { /* fall through */ }
  }

  res.json({
    success: true, source: "RailMitra Inbuilt Timetable API", mode: "inbuilt",
    data: { trainId: train.id, trainNumber: train.number, trainName: train.name, date, coaches: train.coaches || [], ...computeScheduleProgress(train, date) },
  });
});

router.get("/:id", (req, res) => {
  const train = findTrain(req.params.id);
  if (!train) return res.status(404).json({ success: false, message: "Train not found." });
  const date = String(req.query.date || "").trim();
  res.json({ success: true, data: enrichTrain(train, isValidDate(date) ? date : "") });
});

router.post("/", requireAdmin, (req, res) => {
  try {
    const created = createTrainRecord(req.body || {});
    res.status(201).json({ success: true, message: `Train #${created.number} added.`, data: created });
  } catch (err) {
    const status = String(err.message).includes("UNIQUE") ? 409 : 400;
    res.status(status).json({ success: false, message: status === 409 ? "A train with that number already exists." : err.message });
  }
});

router.put("/:id", requireAdmin, (req, res) => {
  try {
    const updated = updateTrainRecord(req.params.id, req.body || {});
    if (!updated) return res.status(404).json({ success: false, message: "Train not found." });
    res.json({ success: true, message: `Train #${updated.number} updated.`, data: updated });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.delete("/:id", requireAdmin, (req, res) => {
  const deleted = deleteTrainRecord(req.params.id);
  if (!deleted) return res.status(404).json({ success: false, message: "Train not found." });
  res.json({ success: true, message: "Train removed." });
});

export default router;
