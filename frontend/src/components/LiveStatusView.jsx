import { useEffect, useState } from "react";
import { Radio, Search } from "lucide-react";
import WhereIsMyTrainTracker from "./WhereIsMyTrainTracker.jsx";

export default function LiveStatusView({ trains, defaultDate, initialTrainId, theme, onTrackChange }) {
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
      if (r.ok && d.data?.length) {
        setOptions(d.data);
      }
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
    if (initialTrainId) setSelectedId(String(initialTrainId));
  }, [initialTrainId]);

  useEffect(() => {
    if (selectedId) fetchStatus(selectedId, date);
  }, [selectedId, date]);

  const selectedTrain = options.find(t => String(t.id) === selectedId || t.number === selectedId)
    || trains.find(t => String(t.id) === selectedId || t.number === selectedId);

  return (
    <section className="page-section">
      <div className="section-heading">
        <div>
          <div className="section-kicker"><Radio size={15} /> LIVE TRACKING</div>
          <h2>Where Is My Train</h2>
        </div>
      </div>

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
    </section>
  );
}
