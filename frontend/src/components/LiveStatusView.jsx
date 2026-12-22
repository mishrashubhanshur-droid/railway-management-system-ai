import { useEffect, useState } from "react";
import { Radio, Search } from "lucide-react";
import WhereIsMyTrainTracker from "./WhereIsMyTrainTracker.jsx";

export default function LiveStatusView({ trains, defaultDate, initialTrainId, theme, onTrackChange }) {
  const [selectedId, setSelectedId] = useState(initialTrainId || (trains[0]?.id ? String(trains[0].id) : ""));
  const [date, setDate] = useState(defaultDate);
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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
    if (trains.length && !trains.some(t => String(t.id) === selectedId)) {
      const firstId = initialTrainId && trains.some(t => String(t.id) === initialTrainId)
        ? initialTrainId
        : String(trains[0].id);
      setSelectedId(firstId);
      fetchStatus(firstId, date);
    }
  }, [trains]);

  useEffect(() => {
    if (selectedId) fetchStatus(selectedId, date);
  }, []);

  const selectedTrain = trains.find(t => String(t.id) === selectedId);

  return (
    <section className="page-section">
      <div className="section-heading">
        <div>
          <div className="section-kicker"><Radio size={15} /> LIVE TRACKING</div>
          <h2>Where Is My Train</h2>
        </div>
      </div>

      <form className="toolbar-card live-form" onSubmit={e => { e.preventDefault(); fetchStatus(); }}>
        <label className="live-field">
          <span>SELECT TRAIN</span>
          <select
            className="select-input"
            value={selectedId}
            onChange={e => {
              setSelectedId(e.target.value);
              onTrackChange?.(e.target.value);
              fetchStatus(e.target.value, date);
            }}
          >
            {trains.map(t => (
              <option key={t.id} value={String(t.id)}>
                #{t.number} — {t.name} ({t.from} → {t.to})
              </option>
            ))}
          </select>
        </label>
        <label className="live-field live-date">
          <span>JOURNEY DATE</span>
          <input
            type="date"
            className="text-input"
            value={date}
            onChange={e => {
              setDate(e.target.value);
              fetchStatus(selectedId, e.target.value);
            }}
            required
          />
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
