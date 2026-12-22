import db from "../db.js";
import { countStations, countTrains, findTrain, searchTrainsPaged } from "./trainRepository.js";

export function getAiProviderStatus() {
  if (process.env.GEMINI_API_KEY) {
    return { configured: true, mode: "external", provider: "Gemini AI", model: process.env.GEMINI_MODEL || "gemini-2.0-flash" };
  }
  if (process.env.OPENAI_API_KEY) {
    return { configured: true, mode: "external", provider: "OpenAI", model: process.env.OPENAI_MODEL || "gpt-4o-mini" };
  }
  return { configured: true, mode: "inbuilt", provider: "RailMitra Assistant", model: "SQLite Search Engine" };
}

function inbuiltAssistantReply(message) {
  const raw = String(message || "").trim();
  const text = raw.toLowerCase();

  const trainNumMatch = raw.match(/\b\d{4,5}\b/);
  if (trainNumMatch) {
    const t = findTrain(trainNumMatch[0]);
    if (t) {
      const fares = Object.entries(t.classFares || {}).map(([c, f]) => `${c}: ~₹${f.toLocaleString("en-IN")}`).join(", ");
      return `#${t.number} ${t.name} (${t.type})\n${t.from} (${t.departure}) → ${t.to} (${t.arrival}) · ${t.duration} · ${t.distanceKm} km\nApprox. fares: ${fares}`;
    }
  }

  if (/(book|ticket.*book|reserve|buy)/.test(text)) {
    return `RailMitra covers ${countTrains().toLocaleString("en-IN")} trains & ${countStations().toLocaleString("en-IN")} stations with approx. IRCTC fares and live tracking. Book official tickets at https://www.irctc.co.in/nget/train-search.`;
  }

  if (/(stat|how many|kitni train|station|summary)/.test(text)) {
    return `RailMitra database currently holds ${countTrains().toLocaleString("en-IN")} real Indian Railways trains across ${countStations().toLocaleString("en-IN")} stations with coordinates & approx. fares.`;
  }

  if (/(cheap|lowest|budget|sast|kiraya)/.test(text)) {
    const rows = db.prepare("SELECT number, name, from_station, to_station, base_fare FROM trains WHERE distance_km >= 300 ORDER BY base_fare ASC LIMIT 4").all();
    return `Lowest long-distance approx. fares:\n${rows.map(t => `• #${t.number} ${t.name} (${t.from_station} → ${t.to_station}): from ~₹${t.base_fare}`).join("\n")}`;
  }

  if (/(fast|quick|shortest|tez|jaldi)/.test(text)) {
    const rows = db.prepare("SELECT number, name, from_station, to_station, duration FROM trains WHERE distance_km >= 400 ORDER BY duration_minutes ASC LIMIT 4").all();
    return `Fastest trains (400+ km):\n${rows.map(t => `• #${t.number} ${t.name} (${t.from_station} → ${t.to_station}): ${t.duration}`).join("\n")}`;
  }

  // Try matching "X to Y" or name search
  const toSplit = text.match(/([a-z\s]+)\s+(?:to|se)\s+([a-z\s]+)/i);
  if (toSplit) {
    const from = toSplit[1].replace(/^(trains?|find|show|from)\s+/i, "").trim();
    const to = toSplit[2].replace(/\s+(trains?|fares?|price|please)$/i, "").trim();
    const res = searchTrainsPaged({ from, to, limit: 5 });
    if (res.items.length) {
      return `Found ${res.total} train(s) for ${from} → ${to}:\n${res.items.map(t => `• #${t.number} ${t.name} (${t.departure}–${t.arrival}, ~₹${t.fare})`).join("\n")}`;
    }
  }

  const qRes = searchTrainsPaged({ query: raw, limit: 5 });
  if (qRes.items.length) {
    return qRes.items.map(t => `• #${t.number} ${t.name} (${t.from} → ${t.to}, ${t.departure}–${t.arrival}, from ~₹${t.fare})`).join("\n");
  }

  return `Search across ${countTrains().toLocaleString("en-IN")} trains & ${countStations().toLocaleString("en-IN")} stations:\n• Any train number (e.g. "12302", "22436")\n• "Delhi to Patna" / "Mumbai se Howrah"\n• "Cheapest train" / "Fastest train"\n• "How many trains"`;
}

export async function getAssistantReply(message) {
  const providerInfo = getAiProviderStatus();
  if (providerInfo.mode === "external") {
    try {
      const systemPrompt = `You are RailMitra Assistant covering ${countTrains()} Indian Railways trains and ${countStations()} stations. Be concise and remind users actual booking is on irctc.co.in.`;
      if (providerInfo.provider === "Gemini AI") {
        const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt }] }, contents: [{ role: "user", parts: [{ text: message }] }] }),
          signal: AbortSignal.timeout(12000),
        });
        const d = await r.json();
        const text = d?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return { reply: text, provider: providerInfo.provider, model: providerInfo.model };
      }
    } catch { /* fallback */ }
  }
  return { reply: inbuiltAssistantReply(message), provider: providerInfo.provider, model: providerInfo.model };
}
