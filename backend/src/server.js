import "dotenv/config";
import express from "express";
import cors from "cors";
import db from "./db.js";
import trainsRouter from "./routes/trains.js";
import aiRouter from "./routes/ai.js";
import statsRouter from "./routes/stats.js";
import authRouter from "./routes/auth.js";
import { attachUser } from "./services/authService.js";
import { getAiProviderStatus } from "./services/aiService.js";
import { countTrains, getAllStationsFromDb } from "./services/trainRepository.js";

export const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
app.use(express.json({ limit: "1mb" }));
app.use(attachUser);

app.get("/api/health", (_req, res) => res.json({ success: true, message: "RailMitra API is running" }));

app.get("/api/system/status", (_req, res) => {
  res.json({
    success: true,
    data: {
      database: {
        connected: true,
        engine: "SQLite (WAL)",
        trains: countTrains(),
        stations: getAllStationsFromDb().length,
        users: db.prepare("SELECT COUNT(*) AS c FROM users").get().c,
      },
      fareService: {
        configured: true,
        source: "Indicative IRCTC Base Fares",
      },
      aiProvider: getAiProviderStatus(),
    },
  });
});

app.use("/api/auth", authRouter);
app.use("/api/trains", trainsRouter);
app.use("/api/ai", aiRouter);
app.use("/api/stats", statsRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ success: false, message: "API endpoint not found." });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ success: false, message: "Internal server error" });
});

if (process.env.VERCEL !== "1") {
  const port = Number(process.env.PORT || 5000);
  app.listen(port, () => console.log(`Railway backend running on http://localhost:${port}`));
}

export default app;
