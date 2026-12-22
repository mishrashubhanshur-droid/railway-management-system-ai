import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

function interpolateCoords(stops, fromIdx, toIdx, localRatio) {
  const valid = stops.filter(s => Array.isArray(s.coords) && s.coords.length === 2);
  if (!valid.length) return null;
  const a = stops[fromIdx]?.coords || valid[0].coords;
  const b = stops[toIdx]?.coords || a;
  return [
    a[0] + (b[0] - a[0]) * localRatio,
    a[1] + (b[1] - a[1]) * localRatio,
  ];
}

export default function LiveRouteMap({ stops, fromIdx, toIdx, localRatio, phase, theme }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileRef = useRef(null);
  const layersRef = useRef({ full: null, done: null, markers: [], train: null });

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
    }).setView([22.5, 80.9], 5);

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      layersRef.current = { full: null, done: null, markers: [], train: null };
    };
  }, []);

  // Free OpenStreetMap tiles (no API key / no watermark required)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) return;

    tileRef.current = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);
  }, []);

  // Fit bounds & draw static route + station markers whenever stops change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const layers = layersRef.current;
    if (layers.full) map.removeLayer(layers.full);
    if (layers.done) map.removeLayer(layers.done);
    if (layers.train) map.removeLayer(layers.train);
    layers.markers.forEach(m => map.removeLayer(m));
    layers.markers = [];

    const coords = stops.filter(s => Array.isArray(s.coords) && s.coords.length === 2).map(s => s.coords);
    if (coords.length < 2) return;

    layers.full = L.polyline(coords, { color: "#64748b", weight: 3, dashArray: "6 6", opacity: 0.7 }).addTo(map);
    layers.done = L.polyline([coords[0]], { color: "#16a34a", weight: 4.5, opacity: 0.95 }).addTo(map);

    stops.forEach((s, idx) => {
      if (!Array.isArray(s.coords)) return;
      const isTerm = idx === 0 || idx === stops.length - 1;
      const dot = L.circleMarker(s.coords, {
        radius: isTerm ? 6 : 4,
        color: isTerm ? "#1d4ed8" : "#475569",
        weight: 2,
        fillColor: "#ffffff",
        fillOpacity: 1,
      }).addTo(map);
      dot.bindTooltip(`<b>${s.station} (${s.code})</b><br/>Arr: ${s.arrival} · Dep: ${s.departure} · ${s.distanceKm} km`, {
        direction: "top",
        offset: [0, -6],
      });
      layers.markers.push(dot);
    });

    const trainIcon = L.divIcon({
      className: "leaflet-train-pin",
      html: `<div class="map-train-dot"></div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
    layers.train = L.marker(coords[0], { icon: trainIcon, zIndexOffset: 500 }).addTo(map);

    map.fitBounds(L.latLngBounds(coords), { padding: [36, 36] });
  }, [stops]);

  // Smoothly update train marker & completed track polyline on playback frame
  useEffect(() => {
    const layers = layersRef.current;
    if (!layers.train || !layers.done || !stops.length) return;

    const currentPos = phase === "COMPLETED"
      ? stops[stops.length - 1]?.coords
      : phase === "SCHEDULED"
        ? stops[0]?.coords
        : interpolateCoords(stops, fromIdx, toIdx, localRatio);

    if (!currentPos) return;
    layers.train.setLatLng(currentPos);

    const passedCoords = [];
    for (let i = 0; i <= fromIdx && i < stops.length; i += 1) {
      if (Array.isArray(stops[i].coords)) passedCoords.push(stops[i].coords);
    }
    if (phase === "COMPLETED") {
      stops.forEach(s => { if (Array.isArray(s.coords)) passedCoords.push(s.coords); });
    } else if (phase === "IN_TRANSIT") {
      passedCoords.push(currentPos);
    }
    layers.done.setLatLngs(passedCoords);
  }, [stops, fromIdx, toIdx, localRatio, phase]);

  return (
    <div className={`map-card ${theme === "dark" ? "map-dark" : ""}`}>
      <div className="map-canvas" ref={containerRef} />
      <div className="map-legend">
        <span><i className="leg-dot done" /> Covered</span>
        <span><i className="leg-dot rem" /> Remaining</span>
        <span><i className="leg-dot train" /> Train position</span>
      </div>
    </div>
  );
}
