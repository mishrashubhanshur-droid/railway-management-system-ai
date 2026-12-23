import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Radio, RefreshCw, MapPin, TrainFront } from "lucide-react";

const CATEGORY_COLORS = {
  premium: "#dc2626",    // Rajdhani / Shatabdi / Vande Bharat
  special: "#d97706",    // Duronto / Garib Rath
  superfast: "#2563eb",  // Superfast
  express: "#0d9488",    // Express / Mail
};

export default function AllIndiaLiveMap({ theme, onSelectTrain, onOpenStation }) {
  const [typeFilter, setTypeFilter] = useState("all");
  const [showHubs, setShowHubs] = useState(true);
  const [fleet, setFleet] = useState(null);
  const [totalStops, setTotalStops] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedTrain, setSelectedTrain] = useState(null);

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const trainLayerRef = useRef(null);
  const hubLayerRef = useRef(null);

  async function loadFleet(tf = typeFilter) {
    setError("");
    try {
      const r = await fetch(`/api/trains/live/fleet?limit=180&type=${encodeURIComponent(tf)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Could not load live fleet.");
      setFleet(d.data);
      setTotalStops(d.totalStopsInDb || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    loadFleet(typeFilter);
    const id = setInterval(() => loadFleet(typeFilter), 30000);
    return () => clearInterval(id);
  }, [typeFilter]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { zoomControl: true, scrollWheelZoom: true }).setView([22.5, 80.5], 5);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 14,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);
    trainLayerRef.current = L.layerGroup().addTo(map);
    hubLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      trainLayerRef.current = null;
      hubLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!fleet || !trainLayerRef.current || !hubLayerRef.current) return;

    trainLayerRef.current.clearLayers();
    hubLayerRef.current.clearLayers();

    if (showHubs) {
      for (const h of fleet.hubs || []) {
        const marker = L.circleMarker([h.lat, h.lng], {
          radius: 5,
          color: "#0f172a",
          weight: 1.5,
          fillColor: "#f8fafc",
          fillOpacity: 0.95,
        });
        marker.bindTooltip(
          `<b>${h.name} (${h.code})</b><br/>${h.state || ""} · ${h.trainCount} trains`,
          { direction: "top", offset: [0, -5] }
        );
        marker.on("click", () => onOpenStation?.(h.code));
        marker.addTo(hubLayerRef.current);
      }
    }

    for (const tr of fleet.trains || []) {
      const color = CATEGORY_COLORS[tr.category] || CATEGORY_COLORS.express;
      const icon = L.divIcon({
        className: "fleet-pin-wrap",
        html: `<div class="fleet-dot" style="background:${color}"></div>`,
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      });
      const m = L.marker([tr.lat, tr.lng], { icon });
      m.bindTooltip(
        `<b>#${tr.number}</b> ${tr.name}<br/>${tr.currentStation} → ${tr.nextStation}<br/>${tr.speedKmh} km/h · ${tr.progressPercent}%`,
        { direction: "top", offset: [0, -8] }
      );
      m.on("click", () => setSelectedTrain(tr));
      m.addTo(trainLayerRef.current);
    }
  }, [fleet, showHubs]);

  return (
    <div className="fleet-shell">
      <div className="toolbar-card" style={{ marginBottom: 12, gap: 10 }}>
        <div className="filter-pills">
          {[
            ["all", "All Running"],
            ["rajdhani", "Rajdhani"],
            ["shatabdi", "Shatabdi"],
            ["vande bharat", "Vande Bharat"],
            ["duronto", "Duronto"],
            ["garib rath", "Garib Rath"],
            ["superfast", "Superfast"],
          ].map(([val, label]) => (
            <button key={val} type="button" className={`pill-btn ${typeFilter === val ? "active" : ""}`} onClick={() => setTypeFilter(val)}>
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label className="checkbox-inline" style={{ fontSize: 11 }}>
            <input type="checkbox" checked={showHubs} onChange={e => setShowHubs(e.target.checked)} /> Major Stations
          </label>
          <button type="button" className="mini-tool-btn" onClick={() => loadFleet(typeFilter)}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      {error && <div className="notice notice-warn" style={{ margin: "0 0 12px" }}>{error}</div>}

      <div className={`map-card ${theme === "dark" ? "map-dark" : ""}`} style={{ position: "static" }}>
        <div className="fleet-stats-bar">
          <span><Radio size={13} /> <strong>{fleet?.totalActive ?? 0}</strong> active trains shown right now</span>
          <span><MapPin size={13} /> <strong>{fleet?.hubs?.length ?? 0}</strong> major hubs · <strong>{totalStops.toLocaleString("en-IN")}</strong> stops indexed</span>
          <span className="tnum">{fleet?.checkedAtIST || "Loading..."}</span>
        </div>

        <div ref={containerRef} className="fleet-map-canvas" />

        <div className="map-legend" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <span><i className="leg-dot" style={{ background: CATEGORY_COLORS.premium }} /> Rajdhani / Shatabdi / VB</span>
            <span><i className="leg-dot" style={{ background: CATEGORY_COLORS.special }} /> Duronto / Garib Rath</span>
            <span><i className="leg-dot" style={{ background: CATEGORY_COLORS.superfast }} /> Superfast</span>
            <span><i className="leg-dot" style={{ background: CATEGORY_COLORS.express }} /> Express</span>
            <span><i className="leg-dot" style={{ background: "#fff", border: "2px solid #0f172a" }} /> Junction (click for board)</span>
          </div>
          <small style={{ color: "#64748b" }}>Positions from IST clock vs real timetables</small>
        </div>
      </div>

      {selectedTrain && (
        <div className="fleet-selected-card">
          <div>
            <div className="train-title-row">
              <TrainFront size={16} />
              <strong className="tnum">#{selectedTrain.number} {selectedTrain.name}</strong>
              <span className="train-type-badge">{selectedTrain.type}</span>
            </div>
            <small className="tnum">
              {selectedTrain.from} → {selectedTrain.to} · Between <b>{selectedTrain.currentStation}</b> &amp; <b>{selectedTrain.nextStation}</b> · {selectedTrain.speedKmh} km/h · {selectedTrain.progressPercent}%
            </small>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="outline-btn" onClick={() => onOpenStation?.(selectedTrain.nextCode)}>
              <MapPin size={13} /> {selectedTrain.nextCode} Board
            </button>
            <button type="button" className="primary-btn" onClick={() => onSelectTrain?.(selectedTrain.number)}>
              <Radio size={13} /> Track Train
            </button>
          </div>
        </div>
      )}

      {loading && !fleet && <div className="subtle-note" style={{ marginTop: 10 }}>Loading live trains across India...</div>}
    </div>
  );
}
