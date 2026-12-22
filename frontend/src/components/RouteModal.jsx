import { X, Route, MapPin } from "lucide-react";

export default function RouteModal({ train, onClose, onOpenStation }) {
  const stops = train.stops || [];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon"><Route size={20} /></span>
            <div>
              <h3>Route &amp; Schedule</h3>
              <p>#{train.number} {train.name} · {train.days}</p>
            </div>
          </div>
          <button className="icon-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="modal-body">
          <div className="route-summary-chips">
            <span>{train.type}</span>
            <span>{train.duration}</span>
            <span>{stops.length} stops</span>
            <span>{stops.length ? `${stops[stops.length - 1].distanceKm} km` : "—"}</span>
            <span>{train.pantry ? "Pantry available" : "No pantry"}</span>
          </div>

          <div className="timeline">
            {stops.map((s, idx) => (
              <div className={`timeline-item ${idx === 0 || idx === stops.length - 1 ? "terminal" : ""}`} key={s.code}>
                <div className="timeline-dot">
                  {idx === 0 || idx === stops.length - 1 ? <MapPin size={12} /> : null}
                </div>
                <div className="timeline-content">
                  <div className="timeline-top">
                    <strong>
                      {s.station}{" "}
                      {onOpenStation ? (
                        <button
                          type="button"
                          className="station-link-code"
                          onClick={() => { onOpenStation(s.code); onClose(); }}
                          title={`Open Station Board for ${s.station}`}
                        >
                          {s.code}
                        </button>
                      ) : (
                        <small>({s.code})</small>
                      )}
                    </strong>
                    <span className="platform-chip">PF {s.platform}</span>
                  </div>
                  <div className="timeline-meta">
                    <span>Arr: <b>{s.arrival}</b></span>
                    <span>Dep: <b>{s.departure}</b></span>
                    <span>Halt: {s.halt}</span>
                    <span>Day {s.day}</span>
                    <span>{s.distanceKm} km</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="primary-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
