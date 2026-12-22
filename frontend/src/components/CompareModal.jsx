import { X, GitCompareArrows, ExternalLink } from "lucide-react";

const money = n => `~₹${Number(n).toLocaleString("en-IN")}`;
const IRCTC_URL = "https://www.irctc.co.in/nget/train-search";

export default function CompareModal({ trains, onClose }) {
  if (!trains.length) return null;
  const minDur = Math.min(...trains.map(t => t.durationMinutes || 99999));
  const minFare = Math.min(...trains.map(t => t.fare || 99999));
  const allClasses = Array.from(new Set(trains.flatMap(t => t.classes || [])));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-lg" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon"><GitCompareArrows size={20} /></span>
            <div>
              <h3>Compare Trains ({trains.length})</h3>
              <p>Side-by-side timing, stops, and approx. IRCTC fares</p>
            </div>
          </div>
          <button className="icon-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="modal-body">
          <div className="table-scroll">
            <table className="ticket-table compare-table">
              <thead>
                <tr>
                  <th>Feature</th>
                  {trains.map(t => (
                    <th key={t.id}>
                      <strong>#{t.number}</strong>
                      <div className="compare-name">{t.name}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Type</td>
                  {trains.map(t => <td key={t.id}><span className="train-type-badge">{t.type}</span></td>)}
                </tr>
                <tr>
                  <td>Route</td>
                  {trains.map(t => <td key={t.id}>{t.from} → {t.to}</td>)}
                </tr>
                <tr>
                  <td>Timing</td>
                  {trains.map(t => <td key={t.id} className="tnum"><strong>{t.departure}</strong> → <strong>{t.arrival}</strong></td>)}
                </tr>
                <tr>
                  <td>Duration</td>
                  {trains.map(t => (
                    <td key={t.id} className="tnum">
                      {t.duration}
                      {t.durationMinutes === minDur && <span className="win-pill">Fastest</span>}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>Stops</td>
                  {trains.map(t => <td key={t.id} className="tnum">{t.segmentStopsCount ?? t.stops?.length ?? "—"}</td>)}
                </tr>
                <tr>
                  <td>Pantry</td>
                  {trains.map(t => <td key={t.id}>{t.pantry ? "Available" : "No"}</td>)}
                </tr>
                <tr>
                  <td>Lowest Fare</td>
                  {trains.map(t => (
                    <td key={t.id} className="tnum">
                      <strong>{money(t.fare)}</strong>
                      {t.fare === minFare && <span className="win-pill">Cheapest</span>}
                    </td>
                  ))}
                </tr>
                {allClasses.map(cls => (
                  <tr key={cls}>
                    <td><strong>{cls}</strong> approx.</td>
                    {trains.map(t => (
                      <td key={t.id} className="tnum">
                        {t.classFares?.[cls] ? money(t.classFares[cls]) : "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="outline-btn" onClick={onClose}>Close</button>
          <a href={IRCTC_URL} target="_blank" rel="noopener noreferrer" className="primary-btn" style={{ textDecoration: "none" }}>
            Book on IRCTC <ExternalLink size={14} />
          </a>
        </div>
      </div>
    </div>
  );
}
