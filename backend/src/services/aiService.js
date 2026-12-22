import { listTrains, getAllStationsFromDb } from "./trainRepository.js";

export function getAiProviderStatus() {
  if (process.env.GEMINI_API_KEY) {
    return { configured: true, mode: "external", provider: "Gemini AI", model: process.env.GEMINI_MODEL || "gemini-2.0-flash" };
  }
  if (process.env.OPENAI_API_KEY) {
    return { configured: true, mode: "external", provider: "OpenAI", model: process.env.OPENAI_MODEL || "gpt-4o-mini" };
  }
  return { configured: true, mode: "inbuilt", provider: "RailMitra Assistant", model: "Schedule & Fare Engine" };
}

function buildSystemContext() {
  const trains = listTrains();
  const trainLines = trains.map(t =>
    `#${t.number} ${t.name} (${t.type}): ${t.from} (${t.departure}) -> ${t.to} (${t.arrival}), ${t.duration}, ${t.days}, fares=${Object.entries(t.classFares).map(([c, f]) => `${c}:₹${f}`).join("/")}`
  ).join("\n");

  return `You are RailMitra Assistant. Answer concisely using ONLY the train schedule and indicative IRCTC fare data below.
Do not pretend to book tickets; remind users to book actual tickets on irctc.co.in.

Trains:
${trainLines}`;
}

async function callGemini(message, systemPrompt) {
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: message }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 400 },
    }),
    signal: AbortSignal.timeout(12000),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
  return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "No response generated.";
}

async function callOpenAI(message, systemPrompt) {
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: message },
      ],
      temperature: 0.3,
      max_tokens: 400,
    }),
    signal: AbortSignal.timeout(12000),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `OpenAI HTTP ${res.status}`);
  return data?.choices?.[0]?.message?.content?.trim() || "No response generated.";
}

function inbuiltAssistantReply(message) {
  const raw = String(message || "").trim();
  const text = raw.toLowerCase();
  const trains = listTrains();

  const trainNumMatch = raw.match(/\b\d{4,6}\b/);
  if (trainNumMatch) {
    const t = trains.find(x => x.number === trainNumMatch[0]);
    if (t) {
      const stopList = (t.stops || []).map(s => `${s.station} (${s.departure === "End" ? s.arrival : s.departure})`).join(" → ");
      const fares = Object.entries(t.classFares || {}).map(([c, f]) => `${c}: ~₹${f.toLocaleString("en-IN")}`).join(", ");
      return `#${t.number} ${t.name} (${t.type})\n${t.from} (${t.departure}) → ${t.to} (${t.arrival}) · ${t.duration} · ${t.days}\nApprox. fares: ${fares}\nStops: ${stopList}`;
    }
  }

  if (/(book|ticket.*book|reserve|buy)/.test(text)) {
    return `RailMitra shows schedules, indicative IRCTC fares, and live timetable tracking only. To book a real confirmed ticket, use the "Book on IRCTC" button on any train card (https://www.irctc.co.in/nget/train-search).`;
  }

  if (/(cheap|lowest|budget|sast|kiraya|price|fare)/.test(text) && !/(delhi|patna|mumbai|howrah|lucknow|varanasi|chennai|bengaluru|guwahati)/.test(text)) {
    const sorted = [...trains].sort((a, b) => a.fare - b.fare).slice(0, 4);
    return `Lowest approx. fares:\n${sorted.map(t => `• #${t.number} ${t.name} (${t.from} → ${t.to}): from ~₹${t.fare.toLocaleString("en-IN")}`).join("\n")}`;
  }

  if (/(fast|quick|shortest|tez|jaldi)/.test(text)) {
    const sorted = [...trains].sort((a, b) => (a.durationMinutes || 9999) - (b.durationMinutes || 9999)).slice(0, 4);
    return `Fastest routes:\n${sorted.map(t => `• #${t.number} ${t.name} (${t.from} → ${t.to}): ${t.duration}`).join("\n")}`;
  }

  if (/(stat|how many|kitni train|station|summary)/.test(text)) {
    const stations = getAllStationsFromDb();
    return `RailMitra currently covers ${trains.length} trains across ${stations.length} stations with indicative IRCTC class-wise fares.`;
  }

  const matchedTrains = trains.filter(t =>
    text.includes(t.from.toLowerCase()) ||
    text.includes(t.to.toLowerCase()) ||
    text.includes(t.name.toLowerCase()) ||
    ((t.from.toLowerCase().includes("delhi") || t.to.toLowerCase().includes("delhi")) && text.includes("delhi")) ||
    ((t.from.toLowerCase().includes("mumbai") || t.to.toLowerCase().includes("mumbai")) && text.includes("mumbai")) ||
    ((t.from.toLowerCase().includes("bangalore") || t.from.toLowerCase().includes("bengaluru")) && /(bangalore|bengaluru)/.test(text))
  );

  if (matchedTrains.length) {
    const both = matchedTrains.filter(t => {
      const f = t.from.toLowerCase().split(" ")[0];
      const to = t.to.toLowerCase().split(" ")[0];
      return text.includes(f) && text.includes(to);
    });
    const list = (both.length ? both : matchedTrains).slice(0, 5);
    return list.map(t => {
      const fares = Object.entries(t.classFares).map(([c, f]) => `${c} ~₹${f.toLocaleString("en-IN")}`).join(" · ");
      return `• #${t.number} ${t.name} (${t.from} → ${t.to}, ${t.departure}–${t.arrival})\n  ${fares}`;
    }).join("\n");
  }

  return `Ask me about:\n• Train fares (e.g. "Delhi to Patna fares")\n• Specific train numbers (e.g. "12310" or "22436")\n• "Cheapest train" or "Fastest train"\n• Where to book actual tickets (IRCTC)`;
}

export async function getAssistantReply(message) {
  const providerInfo = getAiProviderStatus();
  if (providerInfo.mode === "external") {
    try {
      const reply = providerInfo.provider === "Gemini AI"
        ? await callGemini(message, buildSystemContext())
        : await callOpenAI(message, buildSystemContext());
      return { reply, provider: providerInfo.provider, model: providerInfo.model };
    } catch {
      return { reply: inbuiltAssistantReply(message), provider: "RailMitra Assistant", model: "Schedule & Fare Engine" };
    }
  }
  return { reply: inbuiltAssistantReply(message), provider: providerInfo.provider, model: providerInfo.model };
}
