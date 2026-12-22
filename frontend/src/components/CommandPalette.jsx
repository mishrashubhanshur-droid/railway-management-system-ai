import { useEffect, useMemo, useRef, useState } from "react";
import { Search, TrainFront, MapPin, Moon, Sun, Radio, BarChart3, Armchair } from "lucide-react";

export default function CommandPalette({
  trains, stations, theme, onClose,
  onSelectTrainTrack, onSelectStation, onToggleTheme, onOpenTab, onOpenCoachGuide,
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = e => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const q = query.trim().toLowerCase();

  const matchedTrains = useMemo(() => {
    return trains
      .filter(t => !q || t.number.includes(q) || t.name.toLowerCase().includes(q) || t.from.toLowerCase().includes(q) || t.to.toLowerCase().includes(q))
      .slice(0, 6);
  }, [trains, q]);

  const matchedStations = useMemo(() => {
    return stations.filter(s => q && s.toLowerCase().includes(q)).slice(0, 5);
  }, [stations, q]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="cmd-palette" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="cmd-input-row">
          <Search size={17} />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Jump to train number, name, or station... (Esc to close)"
          />
          <kbd>ESC</kbd>
        </div>

        <div className="cmd-results">
          <div className="cmd-group-title">Quick Actions</div>
          <button className="cmd-item" onClick={() => { onOpenTab("live"); onClose(); }}>
            <Radio size={15} /> Open Live Tracker (Where Is My Train)
          </button>
          <button className="cmd-item" onClick={() => { onOpenCoachGuide(); onClose(); }}>
            <Armchair size={15} /> Open Coach &amp; Berth Finder
          </button>
          <button className="cmd-item" onClick={() => { onOpenTab("dashboard"); onClose(); }}>
            <BarChart3 size={15} /> Open Overview &amp; Analytics
          </button>
          <button className="cmd-item" onClick={() => { onToggleTheme(); onClose(); }}>
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            Switch to {theme === "dark" ? "Light" : "Dark"} Mode
          </button>

          {matchedStations.length > 0 && (
            <>
              <div className="cmd-group-title">Stations</div>
              {matchedStations.map(st => (
                <button key={st} className="cmd-item" onClick={() => { onSelectStation(st); onClose(); }}>
                  <MapPin size={15} /> Search trains from <strong>{st}</strong>
                </button>
              ))}
            </>
          )}

          <div className="cmd-group-title">Trains</div>
          {matchedTrains.length > 0 ? (
            matchedTrains.map(t => (
              <button key={t.id} className="cmd-item" onClick={() => { onSelectTrainTrack(t); onClose(); }}>
                <TrainFront size={15} />
                <span className="tnum"><strong>#{t.number}</strong> {t.name}</span>
                <small>{t.from} → {t.to}</small>
              </button>
            ))
          ) : (
            <div className="cmd-empty">No matching trains found.</div>
          )}
        </div>
      </div>
    </div>
  );
}
