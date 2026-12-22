import { useEffect, useRef, useState } from "react";
import { Search, TrainFront, MapPin, Moon, Sun, Radio, BarChart3, Armchair } from "lucide-react";

export default function CommandPalette({
  trains, stations, theme, onClose,
  onSelectTrainTrack, onSelectStation, onToggleTheme, onOpenTab, onOpenCoachGuide,
}) {
  const [query, setQuery] = useState("");
  const [matchedTrains, setMatchedTrains] = useState(trains.slice(0, 6));
  const [matchedStations, setMatchedStations] = useState([]);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setMatchedTrains(trains.slice(0, 6));
      setMatchedStations([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const [tRes, sRes] = await Promise.all([
          fetch(`/api/trains?q=${encodeURIComponent(q)}&limit=6`),
          fetch(`/api/trains/meta/stations?q=${encodeURIComponent(q)}&limit=5`),
        ]);
        const [tData, sData] = await Promise.all([tRes.json(), sRes.json()]);
        if (tRes.ok) setMatchedTrains(tData.data || []);
        if (sRes.ok) setMatchedStations(sData.data || []);
      } catch { /* ignore */ }
    }, 150);
    return () => clearTimeout(timer);
  }, [query, trains]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="cmd-palette" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="cmd-input-row">
          <Search size={17} />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search all 5,200+ trains or 8,900+ stations..."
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
