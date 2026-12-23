import { useEffect, useState } from "react";
import { Radio, Search, Globe2, TrainFront } from "lucide-react";
import WhereIsMyTrainTracker from "./WhereIsMyTrainTracker.jsx";
import AllIndiaLiveMap from "./AllIndiaLiveMap.jsx";

export default function LiveStatusView({ trains, defaultDate, initialTrainId, theme, onTrackChange, onOpenStation }) {
  const [viewMode, setViewMode] = useState("fleet"); // "fleet" | "single"
  const [selectedId, setSelectedId] = useState(initialTrainId || (trains[0]?.id ? String(trains[0].id) : "12310"));
  const [date, setDate] = useState(defaultDate);
  const [searchQ, setSearchQ] = useState("");
  const [options, setOptions] = useState(trains.slice(0, 25));
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function searchTrainOptions(q) {
    try {
      const r = await fetch(`/api/trains?q=${encodeURIComponent(q.trim())}&limit=25`);
      const d = await r.json();
      if (r.ok && d.data?.length) setOptions(d.data);
    } catch { /* ignore */ }
  }

  async function fetchStatus(trainId = selectedId, targetDate = date) {
    if (!trainId) return;
    setLoading(true);
    setError("");
    try {
      const r = await fetch(`/api/trains/${encodeURIComponent(trainId)}/status?date=${encodeURIComponent(targetDate)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Could not load status.");
      setPayload(d);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialTrainId) {
      setSelectedId(String(initialTrainId));
      setViewMode("single");
    }
  }, [initialTrainId]);

  useEffect(() => {
    if (viewMode === "single" && selectedId) fetchStatus(selectedId, date);
  }, [viewMode, selectedId, date]);

  const selectedTrain = options.find(t => String(t.id) === selectedId || t.number === selectedId)
    || trains.find(t => String(t.id) === selectedId || t.number === selectedId);

  return (
    <section className="page-section">
      <div className="section-heading">
        <div>
          <div className="section-kicker"><Radio size={15} /> LIVE TRACKING</div>
          <h2>{viewMode === "fleet" ? "All-India Live Trains Map" : "Where Is My Train"}</h2>
        </div>
        <div className="filter-pills">
          <button type="button" className={`pill-btn ${viewMode === "fleet" ? "active" : ""}`} onClick={() => setViewMode("fleet")}>
            <Globe2 size={13} style={{ verticalAlign: "middle", marginRight: 4 }} /> All-India Map
          </button>
          <button type="button" className={`pill-btn ${viewMode === "single" ? "active" : ""}`} onClick={() => setViewMode("single")}>
            <TrainFront size={13} style={{ verticalAlign: "middle", marginRight: 4 }} /> Single Train
          </button>
        </div>
      </div>

      {viewMode === "fleet" ? (
        <AllIndiaLiveMap
          theme={theme}
          onOpenStation={code => onOpenStation?.(code)}
          onSelectTrain={num => {
            setSelectedId(String(num));
            setViewMode("single");
            onTrackChange?.(String(num));
          }}
        />
      ) : (
        <>
          <form className="toolbar-card live-form" onSubmit={e => {
            e.preventDefault();
            if (/^\d{4,5}$/.test(searchQ.trim())) {
              setSelectedId(searchQ.trim());
              onTrackChange?.(searchQ.trim());
            } else {
              fetchStatus(selectedId, date);
            }
          }}>
            <label className="live-field" style={{ maxWidth: 240 }}>
              <span>SEARCH NUMBER / NAME</span>
              <input
                className="text-input"
                placeholder="e.g. 12302 or Rajdhani"
                value={searchQ}
                onChange={e => {
                  setSearchQ(e.target.value);
                  if (e.target.value.trim().length >= 2) searchTrainOptions(e.target.value);
                }}
              />
            </label>
            <label className="live-field">
              <span>SELECT TRAIN</span>
              <select
                className="select-input"
                value={selectedId}
                onChange={e => {
                  setSelectedId(e.target.value);
                  onTrackChange?.(e.target.value);
                }}
              >
                {!options.some(t => String(t.id) === selectedId || t.number === selectedId) && payload?.data && (
                  <option value={selectedId}>#{payload.data.trainNumber} — {payload.data.trainName}</option>
                )}
                {options.map(t => (
                  <option key={t.id} value={String(t.id)}>
                    #{t.number} — {t.name} ({t.from} → {t.to})
                  </option>
                ))}
              </select>
            </label>
            <label className="live-field live-date">
              <span>JOURNEY DATE</span>
              <input type="date" className="text-input" value={date} onChange={e => setDate(e.target.value)} required />
            </label>
            <button className="primary-btn" type="submit" disabled={loading}>
              <Search size={15} /> {loading ? "Loading..." : "Spot Train"}
            </button>
          </form>

          {error && <div className="notice notice-warn">{error}</div>}

          {payload?.data && (
            <div className="live-panel">
              <WhereIsMyTrainTracker
                train={{ ...(selectedTrain || {}), ...payload.data }}
                date={date}
                sourceLabel={payload.source}
                liveExternalData={payload.mode === "external" ? payload.data.liveData : null}
                theme={theme}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
