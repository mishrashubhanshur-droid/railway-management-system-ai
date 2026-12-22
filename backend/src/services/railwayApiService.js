// Real third-party Indian Railways API adapter (RapidAPI).
// Returns honest { configured: false } when RAPIDAPI_KEY is missing — never fabricates live GPS or PNR data.

export function getRailwayApiConfig() {
  const key = String(process.env.RAPIDAPI_KEY || "").trim();
  const host = String(process.env.RAPIDAPI_HOST || "irctc1.p.rapidapi.com").trim();
  return {
    configured: Boolean(key),
    host,
    key,
  };
}

async function rapidGet(path) {
  const { configured, host, key } = getRailwayApiConfig();
  if (!configured) {
    return { configured: false, ok: false, error: "RAPIDAPI_KEY is not configured in backend/.env." };
  }
  const url = `https://${host}${path}`;
  const res = await fetch(url, {
    headers: {
      "X-RapidAPI-Key": key,
      "X-RapidAPI-Host": host,
    },
    signal: AbortSignal.timeout(10000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    return {
      configured: true,
      ok: false,
      status: res.status,
      error: json?.message || json?.errors || `External railway API returned HTTP ${res.status}.`,
    };
  }
  return { configured: true, ok: true, data: json };
}

export async function fetchLivePnrStatus(pnr) {
  return rapidGet(`/api/v3/getPNRStatus?pnrNumber=${encodeURIComponent(pnr)}`);
}

export async function fetchLiveTrainStatus(trainNumber, startDayOffset = 0) {
  return rapidGet(
    `/api/v1/liveTrainStatus?trainNo=${encodeURIComponent(trainNumber)}&startDay=${encodeURIComponent(startDayOffset)}`
  );
}
