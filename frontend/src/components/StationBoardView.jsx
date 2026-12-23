import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Building2, Search, ArrowUpRight, ArrowDownLeft, Radio, IndianRupee, MapPin } from "lucide-react";

const POPULAR_STATIONS = [
  { code: "NDLS", label: "New Delhi" },
  { code: "HWH", label: "Howrah" },
  { code: "PNBE", label: "Patna" },
  { code: "CNB", label: "Kanpur Central" },
  { code: "MMCT", label: "Mumbai Central" },
  { code: "MAS", label: "Chennai" },
  { code: "SBC", label: "Bengaluru" },
  { code: "BPL", label: "Bhopal" },
  { code: "JP", label: "Jaipur" },
  { code: "GHY", label: "Guwahati" },
];

function StationMiniMap({ station, theme }) {
  const ref = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { zoomControl: true, scrollWheelZoom: false }).setView([22.5, 80.9], 5);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 16,
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !station || !Number.isFinite(station.lat) || !Number.isFinite(station.lng)) return;
    if (markerRef.current) map.removeLayer(markerRef.current);
    const pos = [station.lat, station.lng];
    markerRef.current = L.circleMarker(pos, {
      radius: 9, color: "#1d4ed8", weight: 3, fillColor: "#93c5fd", fillOpacity: 0.9,
    }).addTo(map).bindTooltip(`<b>${station.name} (${station.code})</b>`, { permanent: true, direction: "top", offset: [0, -10] });
    map.setView(pos, 8);
  }, [station]);

  return (
    <div className={`map-card ${theme === "dark" ? "map-dark" : ""}`} style={{ position: "static" }}>
      <div ref={ref} style={{ width: "100%", height: 220 }} />
    </div>
  );
}

export default function StationBoardView({ initialCode = "NDLS", theme, onTrackTrain, onJumpRoute }) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [code, setCode] = useState(initialCode || "NDLS");
  const [mode, setMode] = useState("all"); // all | dep | arr
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadBoard(targetCode) {
    const clean = String(targetCode || "").trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError("");
    try {
      const r = await fetch(`/api/trains/station/${encodeURIComponent(clean)}/board`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Station not found.");
      setBoard(d.data);
      setCode(d.data.station.code);
    } catch (err) {
      setError(err.message);
      setBoard(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialCode) setCode(initialCode.toUpperCase());
  }, [initialCode]);

  useEffect(() => {
    loadBoard(code);
  }, [code]);

  async function fetchStations(term) {
    setQuery(term);
    if (term.trim().length < 2) { setSuggestions([]); return; }
    try {
      const r = await fetch(`/api/trains/meta/stations?q=${encodeURIComponent(term.trim())}&limit=8`);
      const d = await r.json();
      if (r.ok) setSuggestions(d.items || []);
    } catch { /* ignore */ }
  }

  const rows = (board?.entries || []).filter(e => {
    if (mode === "dep") return e.direction === "departure" || e.direction === "through";
    if (mode === "arr") return e.direction === "arrival" || e.direction === "through";
    return true;
  });

  return (
    <section className="page-section">
      <div className="section-heading">
        <div>
          <div className="section-kicker"><Building2 size={15} /> STATION BOARD</div>
          <h2>Arrivals &amp; Departures</h2>
        </div>
      </div>

      <div className="toolbar-card" style={{ flexDirection: "column", alignItems: "stretch", gap: 12 }}>
        <div className="station-search-wrap">
          <form className="inline-pnr-form" onSubmit={e => {
            e.preventDefault();
            if (suggestions.length) {
              setCode(suggestions[0].code);
              setQuery("");
              setSuggestions([]);
            } else if (query.trim()) {
              loadBoard(query.trim());
            }
          }}>
            <input
              value={query}
              onChange={e => fetchStations(e.target.value)}
              placeholder="Search any of 8,989 stations by name or code (e.g. PNBE, Bhopal, LTT)..."
            />
            <button type="submit" className="primary-btn"><Search size={14} /> Open Board</button>
          </form>
          {suggestions.length > 0 && (
            <div className="station-suggest-list">
              {suggestions.map(s => (
                <button
                  key={s.code}
                  type="button"
                  onClick={() => { setCode(s.code); setQuery(""); setSuggestions([]); }}
                >
                  <MapPin size={13} />
                  <strong>{s.name}</strong>
                  <span className="wimt-code">{s.code}</span>
                  <small>{[s.train_count > 0 ? `${s.train_count} trains` : "", s.state, s.zone].filter(Boolean).join(" · ")}</small>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="quick-routes" style={{ marginTop: 0, paddingTop: 10 }}>
          <span className="quick-label">Major Junctions:</span>
          {POPULAR_STATIONS.map(s => (
            <button
              key={s.code}
              type="button"
              className={`quick-chip ${board?.station?.code === s.code ? "active-chip" : ""}`}
              onClick={() => setCode(s.code)}
            >
              {s.label} ({s.code})
            </button>
          ))}
        </div>
      </div>

      {error && <div className="notice notice-warn">{error}</div>}
      {loading && <div className="skeleton-card" style={{ height: 220 }} />}

      {!loading && board && (
        <div className="board-layout">
          <div className="board-side">
            <div className="chart-card" style={{ marginBottom: 14 }}>
              <div className="station-hero-code">{board.station.code}</div>
              <h3 style={{ marginBottom: 4 }}>{board.station.name}</h3>
              <p className="subtle-note" style={{ margin: "0 0 12px" }}>
                {[board.station.state, board.station.zone ? `${board.station.zone} Zone` : ""].filter(Boolean).join(" · ") || "Indian Railways Station"}
              </p>
              <div className="board-mini-stats">
                <div><strong className="tnum">{board.counts.departures}</strong><small>Departures</small></div>
                <div><strong className="tnum">{board.counts.arrivals}</strong><small>Arrivals</small></div>
                <div><strong className="tnum">{board.counts.total}</strong><small>Total Trains</small></div>
              </div>
              {Number.isFinite(board.station.lat) && (
                <p className="subtle-note tnum" style={{ marginTop: 10 }}>
                  GPS: {board.station.lat.toFixed(4)}° N, {board.station.lng.toFixed(4)}° E
                </p>
              )}
            </div>
            {Number.isFinite(board.station.lat) && <StationMiniMap station={board.station} theme={theme} />}
          </div>

          <div className="chart-card">
            <div className="section-row-between" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <h3 style={{ margin: 0 }}>Scheduled Trains ({rows.length})</h3>
              <div className="filter-pills">
                <button className={`pill-btn ${mode === "all" ? "active" : ""}`} onClick={() => setMode("all")}>All</button>
                <button className={`pill-btn ${mode === "dep" ? "active" : ""}`} onClick={() => setMode("dep")}>Departures</button>
                <button className={`pill-btn ${mode === "arr" ? "active" : ""}`} onClick={() => setMode("arr")}>Arrivals</button>
              </div>
            </div>

            {rows.length === 0 ? (
              <p className="subtle-note">No trains recorded at this station in the current dataset.</p>
            ) : (
              <div className="table-scroll">
                <table className="ticket-table">
                  <thead>
                    <tr>
                      <th>Train</th>
                      <th>Type</th>
                      <th>Movement</th>
                      <th>Arr / Dep</th>
                      <th>PF</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((e, i) => (
                      <tr key={`${e.number}-${i}`}>
                        <td>
                          <strong className="tnum">#{e.number}</strong>
                          <div style={{ fontSize: 11, color: "var(--muted, #64748b)" }}>{e.name}</div>
                        </td>
                        <td><span className="train-type-badge">{e.type}</span></td>
                        <td>
                          <span className={`dir-badge ${e.direction}`}>
                            {e.direction === "departure" ? <ArrowUpRight size={11} /> : e.direction === "arrival" ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
                            {e.direction === "departure" ? `To ${e.to}` : e.direction === "arrival" ? `From ${e.from}` : `${e.from} → ${e.to}`}
                          </span>
                        </td>
                        <td className="tnum">
                          <strong>{e.time}</strong>
                          <div style={{ fontSize: 10, color: "#64748b" }}>
                            {e.arrival === "Start" ? "Origin" : `Arr ${e.arrival}`} · {e.departure === "End" ? "Dest" : `Dep ${e.departure}`}
                          </div>
                        </td>
                        <td className="tnum">PF {e.platform}</td>
                        <td>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button className="mini-tool-btn" onClick={() => onTrackTrain(e.number)} title="Track live">
                              <Radio size={12} /> Track
                            </button>
                            <button className="mini-tool-btn" onClick={() => onJumpRoute(e.from, e.to)} title="Check fares">
                              <IndianRupee size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
