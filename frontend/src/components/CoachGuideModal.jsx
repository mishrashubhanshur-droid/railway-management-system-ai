import { useState } from "react";
import { X, TrainFront, Armchair } from "lucide-react";

const BERTH_RULES = {
  SL: {
    name: "Sleeper (SL)",
    total: 72,
    baySize: 8,
    map: seat => {
      const m = seat % 8;
      if (m === 1 || m === 4) return { code: "LB", label: "Lower Berth", side: "Main" };
      if (m === 2 || m === 5) return { code: "MB", label: "Middle Berth", side: "Main" };
      if (m === 3 || m === 6) return { code: "UB", label: "Upper Berth", side: "Main" };
      if (m === 7) return { code: "SL", label: "Side Lower", side: "Side" };
      return { code: "SU", label: "Side Upper", side: "Side" };
    },
    pattern: [
      { n: "1", t: "LB" }, { n: "2", t: "MB" }, { n: "3", t: "UB" },
      { n: "4", t: "LB" }, { n: "5", t: "MB" }, { n: "6", t: "UB" },
      { n: "7", t: "SL" }, { n: "8", t: "SU" },
    ],
  },
  "3A": {
    name: "AC 3 Tier (3A)",
    total: 64,
    baySize: 8,
    map: seat => {
      const m = seat % 8;
      if (m === 1 || m === 4) return { code: "LB", label: "Lower Berth", side: "Main" };
      if (m === 2 || m === 5) return { code: "MB", label: "Middle Berth", side: "Main" };
      if (m === 3 || m === 6) return { code: "UB", label: "Upper Berth", side: "Main" };
      if (m === 7) return { code: "SL", label: "Side Lower", side: "Side" };
      return { code: "SU", label: "Side Upper", side: "Side" };
    },
    pattern: [
      { n: "1", t: "LB" }, { n: "2", t: "MB" }, { n: "3", t: "UB" },
      { n: "4", t: "LB" }, { n: "5", t: "MB" }, { n: "6", t: "UB" },
      { n: "7", t: "SL" }, { n: "8", t: "SU" },
    ],
  },
  "2A": {
    name: "AC 2 Tier (2A)",
    total: 46,
    baySize: 6,
    map: seat => {
      const m = seat % 6;
      if (m === 1 || m === 3) return { code: "LB", label: "Lower Berth", side: "Main" };
      if (m === 2 || m === 4) return { code: "UB", label: "Upper Berth", side: "Main" };
      if (m === 5) return { code: "SL", label: "Side Lower", side: "Side" };
      return { code: "SU", label: "Side Upper", side: "Side" };
    },
    pattern: [
      { n: "1", t: "LB" }, { n: "2", t: "UB" },
      { n: "3", t: "LB" }, { n: "4", t: "UB" },
      { n: "5", t: "SL" }, { n: "6", t: "SU" },
    ],
  },
  "1A": {
    name: "First AC (1A)",
    total: 24,
    baySize: 4,
    map: seat => (seat % 2 === 1 ? { code: "LB", label: "Lower Berth", side: "Cabin/Coupe" } : { code: "UB", label: "Upper Berth", side: "Cabin/Coupe" }),
    pattern: [{ n: "1", t: "LB" }, { n: "2", t: "UB" }, { n: "3", t: "LB" }, { n: "4", t: "UB" }],
  },
  CC: {
    name: "AC Chair Car (CC)",
    total: 78,
    baySize: 5,
    map: seat => {
      const m = seat % 5;
      if (m === 1 || m === 0) return { code: "W", label: "Window Seat", side: m === 1 ? "Left" : "Right" };
      if (m === 2) return { code: "M", label: "Middle Seat", side: "Left" };
      return { code: "A", label: "Aisle Seat", side: m === 3 ? "Left" : "Right" };
    },
    pattern: [{ n: "1", t: "W" }, { n: "2", t: "M" }, { n: "3", t: "A" }, { n: "4", t: "A" }, { n: "5", t: "W" }],
  },
  EC: {
    name: "Exec Chair Car (EC)",
    total: 56,
    baySize: 4,
    map: seat => {
      const m = seat % 4;
      if (m === 1 || m === 0) return { code: "W", label: "Window Seat", side: m === 1 ? "Left" : "Right" };
      return { code: "A", label: "Aisle Seat", side: m === 2 ? "Left" : "Right" };
    },
    pattern: [{ n: "1", t: "W" }, { n: "2", t: "A" }, { n: "3", t: "A" }, { n: "4", t: "W" }],
  },
};

function coachColorClass(code) {
  if (code === "ENG") return "eng";
  if (code.startsWith("H")) return "c1a";
  if (code.startsWith("A")) return "c2a";
  if (code.startsWith("B")) return "c3a";
  if (code.startsWith("E")) return "cec";
  if (code.startsWith("C")) return "ccc";
  if (code.startsWith("S") && code !== "SLR") return "csl";
  if (code === "PC") return "cpc";
  if (code.startsWith("D") && code !== "DL1" && code !== "DL2") return "c2s";
  return "cgen";
}

export default function CoachGuideModal({ train, onClose }) {
  const defaultCls = train?.classes?.find(c => BERTH_RULES[c]) || "SL";
  const [cls, setCls] = useState(defaultCls);
  const [seatInput, setSeatInput] = useState("15");

  const rule = BERTH_RULES[cls] || BERTH_RULES.SL;
  const parsedSeat = Number(seatInput);
  const validSeat = Number.isInteger(parsedSeat) && parsedSeat >= 1 && parsedSeat <= rule.total;
  const lookup = validSeat ? rule.map(parsedSeat) : null;
  const bayNumber = validSeat ? Math.ceil(parsedSeat / rule.baySize) : null;
  const coaches = train?.coaches?.length ? train.coaches : [];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-lg" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon"><Armchair size={20} /></span>
            <div>
              <h3>Coach Composition &amp; Berth Guide</h3>
              <p>{train ? `#${train.number} ${train.name}` : "Indian Railways seat & berth lookup"}</p>
            </div>
          </div>
          <button className="icon-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="modal-body">
          {coaches.length > 0 && (
            <div className="form-section">
              <label className="form-label"><TrainFront size={14} /> Typical Coach Order (from Engine)</label>
              <div className="coach-rake">
                {coaches.map((c, idx) => (
                  <div className={`coach-box ${coachColorClass(c)}`} key={`${c}-${idx}`}>
                    {c}
                  </div>
                ))}
              </div>
              <div className="coach-legend">
                <span><i className="c1a" /> 1A/H</span>
                <span><i className="c2a" /> 2A/A</span>
                <span><i className="c3a" /> 3A/B</span>
                <span><i className="csl" /> SL/S</span>
                <span><i className="ccc" /> CC/C</span>
                <span><i className="cpc" /> Pantry</span>
                <span><i className="cgen" /> GEN/SLR</span>
              </div>
            </div>
          )}

          <div className="form-section">
            <label className="form-label">Select Coach Class for Seat Lookup</label>
            <div className="filter-pills">
              {Object.keys(BERTH_RULES).map(code => (
                <button
                  key={code}
                  type="button"
                  className={`pill-btn ${cls === code ? "active" : ""}`}
                  onClick={() => setCls(code)}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div className="berth-finder-grid">
            <div className="berth-input-card">
              <label className="form-label" htmlFor="seat-lookup-input">Enter Seat / Berth No (1–{rule.total})</label>
              <input
                id="seat-lookup-input"
                type="number"
                className="text-input tnum"
                min={1}
                max={rule.total}
                value={seatInput}
                onChange={e => setSeatInput(e.target.value)}
              />
              {lookup ? (
                <div className="berth-result">
                  <span className="berth-code-badge">{lookup.code}</span>
                  <div>
                    <strong>{lookup.label}</strong>
                    <small>{lookup.side} · Bay #{bayNumber} in {rule.name}</small>
                  </div>
                </div>
              ) : (
                <p className="subtle-note">Enter a seat number between 1 and {rule.total}.</p>
              )}
            </div>

            <div className="berth-bay-card">
              <small className="bay-title">Standard Repeating Bay ({rule.baySize} seats)</small>
              <div className="bay-grid">
                {rule.pattern.map(cell => {
                  const isHit = lookup && lookup.code === cell.t;
                  return (
                    <div className={`bay-seat ${isHit ? "hit" : ""}`} key={cell.n}>
                      <strong className="tnum">{cell.n}</strong>
                      <span>{cell.t}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="primary-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
