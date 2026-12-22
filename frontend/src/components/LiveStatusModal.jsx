import { useEffect, useState } from "react";
import { X, Radio } from "lucide-react";
import WhereIsMyTrainTracker from "./WhereIsMyTrainTracker.jsx";

export default function LiveStatusModal({ train, date, theme, onClose }) {
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetch(`/api/trains/${train.id}/status?date=${encodeURIComponent(date)}`)
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!active) return;
        if (!ok) throw new Error(d.message || "Could not load status.");
        setPayload(d);
      })
      .catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [train.id, date]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-lg" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon live-icon"><Radio size={20} /></span>
            <div>
              <h3>Where Is My Train — Live Tracker</h3>
              <p>#{train.number} {train.name} · {date}</p>
            </div>
          </div>
          <button className="icon-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="modal-body">
          {loading && <div className="empty-state">Loading live train tracker...</div>}
          {error && <div className="form-error">{error}</div>}
          {payload?.data && (
            <WhereIsMyTrainTracker
              train={{ ...train, ...payload.data }}
              date={date}
              sourceLabel={payload.source}
              liveExternalData={payload.mode === "external" ? payload.data.liveData : null}
              theme={theme}
            />
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="primary-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
