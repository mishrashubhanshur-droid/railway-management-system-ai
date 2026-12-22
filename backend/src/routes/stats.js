import { Router } from "express";
import db from "../db.js";
import { countTrains, getAllStationsFromDb, listTrains } from "../services/trainRepository.js";

const router = Router();

router.get("/", (_req, res) => {
  const trains = listTrains();
  const stations = getAllStationsFromDb();
  const users = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;

  const byTypeMap = {};
  const classFareSums = {};
  const classFareCounts = {};
  let minFare = Infinity;
  let maxFare = 0;

  for (const t of trains) {
    byTypeMap[t.type] = (byTypeMap[t.type] || 0) + 1;
    for (const [cls, fare] of Object.entries(t.classFares || {})) {
      classFareSums[cls] = (classFareSums[cls] || 0) + Number(fare);
      classFareCounts[cls] = (classFareCounts[cls] || 0) + 1;
      minFare = Math.min(minFare, Number(fare));
      maxFare = Math.max(maxFare, Number(fare));
    }
  }

  const byType = Object.entries(byTypeMap)
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count);

  const avgFareByClass = Object.entries(classFareSums)
    .map(([classCode, sum]) => ({
      classCode,
      avgFare: Math.round(sum / classFareCounts[classCode]),
      trains: classFareCounts[classCode],
    }))
    .sort((a, b) => a.avgFare - b.avgFare);

  res.json({
    success: true,
    data: {
      totalTrains: countTrains(),
      totalStations: stations.length,
      totalClasses: Object.keys(classFareSums).length,
      totalUsers: users,
      minFare: Number.isFinite(minFare) ? minFare : 0,
      maxFare,
      byType,
      avgFareByClass,
    },
  });
});

export default router;
