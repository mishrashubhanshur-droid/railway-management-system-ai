import { Router } from "express";
import db from "../db.js";
import { countStations, countTrains } from "../services/trainRepository.js";

const router = Router();

router.get("/", (_req, res) => {
  const totalTrains = countTrains();
  const totalStations = countStations();
  const totalUsers = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
  const fareAgg = db.prepare("SELECT MIN(fare) AS minFare, MAX(fare) AS maxFare FROM train_classes").get();
  const byType = db.prepare(`
    SELECT type, COUNT(*) AS count FROM trains GROUP BY type ORDER BY count DESC LIMIT 8
  `).all();
  const avgFareByClass = db.prepare(`
    SELECT class_code AS classCode, ROUND(AVG(fare)) AS avgFare, COUNT(*) AS trains
    FROM train_classes
    GROUP BY class_code
    ORDER BY avgFare ASC
  `).all();

  res.json({
    success: true,
    data: {
      totalTrains,
      totalStations,
      totalClasses: avgFareByClass.length,
      totalUsers,
      minFare: fareAgg?.minFare || 0,
      maxFare: fareAgg?.maxFare || 0,
      byType,
      avgFareByClass,
    },
  });
});

export default router;
