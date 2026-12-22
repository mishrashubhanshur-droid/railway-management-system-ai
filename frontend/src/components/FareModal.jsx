import { X, IndianRupee, ExternalLink, UtensilsCrossed, Info } from "lucide-react";

const money = n => `~₹${Number(n).toLocaleString("en-IN")}`;
const IRCTC_URL = "https://www.irctc.co.in/nget/train-search";

export default function FareModal({ train, classCode, onClose }) {
  const details = train.fareDetails?.[classCode];
  const fare = details?.baseFare ?? train.classFares?.[classCode] ?? train.fare;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-sm" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon"><IndianRupee size={20} /></span>
            <div>
              <h3>{classCode} — {details?.className || classCode}</h3>
              <p>#{train.number} {train.name}</p>
            </div>
          </div>
          <button className="icon-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="modal-body">
          <div className="trip-strip" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <div><small>ROUTE</small><strong>{train.from} → {train.to}</strong></div>
            <div><small>TIMING</small><strong className="tnum">{train.departure} – {train.arrival} ({train.duration})</strong></div>
          </div>

          <div className="fare-hero-box">
            <small>APPROX. TICKET PRICE (ADULT)</small>
            <strong className="tnum">{money(fare)}</strong>
            <span>{details?.comfort || "Reserved travel class"} · Est. IRCTC fare</span>
          </div>

          <div className="fare-summary">
            <div className="fare-line">
              <span>Adult General Fare (GN)</span>
              <strong className="tnum">{money(fare)}</strong>
            </div>
            <div className="fare-line">
              <span>Child Fare (5–11 yrs, est.)</span>
              <strong className="tnum">{money(details?.childFare ?? Math.round(fare * 0.5))}</strong>
            </div>
            <div className="fare-line">
              <span>Tatkal Fare (TQ, est.)</span>
              <strong className="tnum">{details?.tatkalEstimate ? money(details.tatkalEstimate) : "Not applicable in 1A"}</strong>
            </div>
            <div className="fare-line">
              <span>Catering</span>
              <strong>
                {details?.cateringIncluded ? (
                  <span className="pantry-tag"><UtensilsCrossed size={11} /> Included / available</span>
                ) : (
                  train.pantry ? "Available (paid)" : "Not included"
                )}
              </strong>
            </div>
          </div>

          <div className="demo-info-banner" style={{ marginTop: 14, marginBottom: 0 }}>
            <Info size={16} style={{ flexShrink: 0 }} />
            <span>Prices are approximate estimates based on standard Indian Railways base fares. Exact price may vary slightly by date, dynamic flexi-fare, catering choice, and GST.</span>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="outline-btn" onClick={onClose}>Close</button>
          <a
            href={IRCTC_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="primary-btn"
            style={{ textDecoration: "none" }}
          >
            Book on IRCTC <ExternalLink size={14} />
          </a>
        </div>
      </div>
    </div>
  );
}
