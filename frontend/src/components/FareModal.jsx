import { useMemo, useState } from "react";
import { X, IndianRupee, ExternalLink, UtensilsCrossed, Info, Users } from "lucide-react";

const money = n => `~₹${Number(n).toLocaleString("en-IN")}`;
const IRCTC_URL = "https://www.irctc.co.in/nget/train-search";

export default function FareModal({ train, classCode, onClose }) {
  const [selectedCls, setSelectedCls] = useState(classCode && train.classes.includes(classCode) ? classCode : train.classes[0]);
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [quota, setQuota] = useState("GN");

  const details = train.fareDetails?.[selectedCls];
  const baseAdult = details?.baseFare ?? train.classFares?.[selectedCls] ?? train.fare;
  const tatkalAllowed = selectedCls !== "1A";
  const unitAdult = quota === "TQ" && tatkalAllowed ? (details?.tatkalEstimate ?? Math.round(baseAdult * 1.25)) : baseAdult;
  const unitChild = Math.round(unitAdult * 0.5);

  const calc = useMemo(() => {
    const adultSum = unitAdult * adults;
    const childSum = unitChild * children;
    const total = adultSum + childSum;
    const pax = Math.max(1, adults + children);
    return { adultSum, childSum, total, pax, perPerson: Math.round(total / pax) };
  }, [unitAdult, unitChild, adults, children]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon"><IndianRupee size={20} /></span>
            <div>
              <h3>{selectedCls} — {details?.className || selectedCls}</h3>
              <p>#{train.number} {train.name}</p>
            </div>
          </div>
          <button className="icon-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="modal-body">
          <div className="trip-strip" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <div><small>ROUTE{train.isSegment ? " (SEGMENT)" : ""}</small><strong>{train.from} → {train.to}</strong></div>
            <div><small>TIMING</small><strong className="tnum">{train.departure} – {train.arrival} ({train.duration})</strong></div>
          </div>

          <div className="form-section">
            <label className="form-label">Class</label>
            <div className="filter-pills">
              {train.classes.map(c => (
                <button key={c} type="button" className={`pill-btn ${selectedCls === c ? "active" : ""}`} onClick={() => setSelectedCls(c)}>
                  {c} · <span className="tnum">{money(train.classFares?.[c] ?? train.fare)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="fare-hero-box">
            <small>APPROX. TOTAL ({calc.pax} TRAVELLER{calc.pax > 1 ? "S" : ""})</small>
            <strong className="tnum">{money(calc.total)}</strong>
            <span>
              {details?.comfort || "Reserved travel class"} · Est. {money(calc.perPerson)} / person
            </span>
          </div>

          <div className="calc-controls">
            <div>
              <label><Users size={12} /> Adults</label>
              <div className="stepper">
                <button type="button" onClick={() => setAdults(a => Math.max(1, a - 1))}>−</button>
                <span className="tnum">{adults}</span>
                <button type="button" onClick={() => setAdults(a => Math.min(6, a + 1))}>+</button>
              </div>
            </div>
            <div>
              <label>Children (5–11)</label>
              <div className="stepper">
                <button type="button" onClick={() => setChildren(c => Math.max(0, c - 1))}>−</button>
                <span className="tnum">{children}</span>
                <button type="button" onClick={() => setChildren(c => Math.min(4, c + 1))}>+</button>
              </div>
            </div>
            <div>
              <label>Quota</label>
              <select className="select-input" style={{ height: 34 }} value={quota} onChange={e => setQuota(e.target.value)}>
                <option value="GN">General (GN)</option>
                <option value="TQ" disabled={!tatkalAllowed}>Tatkal (TQ){!tatkalAllowed ? " — N/A in 1A" : ""}</option>
              </select>
            </div>
          </div>

          <div className="fare-summary">
            <div className="fare-line">
              <span>{adults} × Adult ({money(unitAdult)})</span>
              <strong className="tnum">{money(calc.adultSum)}</strong>
            </div>
            {children > 0 && (
              <div className="fare-line">
                <span>{children} × Child ({money(unitChild)})</span>
                <strong className="tnum">{money(calc.childSum)}</strong>
              </div>
            )}
            <div className="fare-line">
              <span>Catering</span>
              <strong>
                {details?.cateringIncluded ? (
                  <span className="pantry-tag"><UtensilsCrossed size={11} /> Included / available</span>
                ) : (train.pantry ? "Available (paid)" : "Not included")}
              </strong>
            </div>
            <div className="fare-total">
              <span>Estimated Trip Budget</span>
              <strong className="tnum">{money(calc.total)}</strong>
            </div>
          </div>

          <div className="demo-info-banner" style={{ marginTop: 12, marginBottom: 0 }}>
            <Info size={16} style={{ flexShrink: 0 }} />
            <span>Prices are approximate estimates based on standard Indian Railways base fares. Exact live price may vary by date, flexi-fare, catering choice, and GST.</span>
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
