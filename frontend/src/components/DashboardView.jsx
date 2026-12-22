import { useEffect, useState } from "react";
import {
  BarChart3, TrainFront, MapPin, IndianRupee, RefreshCw,
  Database, Radio, MessageSquare, Plus, Trash2, Lock, Code2, Play, Layers, Pencil,
} from "lucide-react";

const money = n => `~₹${Number(n).toLocaleString("en-IN")}`;
const INBUILT_ENDPOINTS = [
  { method: "GET", path: "/api/health", desc: "Service health check" },
  { method: "GET", path: "/api/system/status", desc: "System status & counts" },
  { method: "GET", path: "/api/trains", desc: "All trains with real IRCTC-aligned fares" },
  { method: "GET", path: "/api/trains/meta/stations", desc: "Stations & class definitions" },
  { method: "GET", path: "/api/trains/12310/status", desc: "Timetable progress & stops" },
  { method: "GET", path: "/api/stats", desc: "Route & fare analytics" },
];

export default function DashboardView({ refreshKey, user, token, onOpenAuth, onTrainsChanged }) {
  const [stats, setStats] = useState(null);
  const [sysStatus, setSysStatus] = useState(null);
  const [trains, setTrains] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [formMsg, setFormMsg] = useState("");
  const [apiResponse, setApiResponse] = useState(null);
  const [testingPath, setTestingPath] = useState("");

  const [newTrain, setNewTrain] = useState({
    number: "", name: "", type: "Express", from: "", to: "",
    departure: "08:00", arrival: "15:30", days: "Daily",
    slFare: "650", slCap: "72", acFare: "1550", acCap: "64", pantry: false,
  });
  const [editingTrain, setEditingTrain] = useState(null);
  const [tableQ, setTableQ] = useState("");
  const [tablePage, setTablePage] = useState(0);
  const [tableTotal, setTableTotal] = useState(0);
  const PAGE_SIZE = 20;

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editingTrain) return;
    setFormMsg("");
    try {
      const classes = Object.entries(editingTrain.fares || {}).map(([code, fare]) => ({
        classCode: code,
        fare: Number(fare),
        capacity: editingTrain.classCapacity?.[code] || 64,
      }));
      const r = await fetch(`/api/trains/${editingTrain.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: editingTrain.name,
          type: editingTrain.type,
          departure: editingTrain.departure,
          arrival: editingTrain.arrival,
          days: editingTrain.days,
          pantry: editingTrain.pantry,
          classes,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Update failed.");
      setFormMsg(d.message);
      setEditingTrain(null);
      await loadAll();
      onTrainsChanged?.();
    } catch (err) {
      setFormMsg(err.message);
    }
  }

  async function loadTrainsTable(qVal = tableQ, page = tablePage) {
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
      if (qVal.trim()) qs.set("q", qVal.trim());
      const r = await fetch(`/api/trains?${qs}`);
      const d = await r.json();
      if (r.ok) {
        setTrains(d.data || []);
        setTableTotal(d.total ?? d.count ?? 0);
      }
    } catch { /* ignore */ }
  }

  async function loadAll() {
    setLoading(true);
    setError("");
    try {
      const [sRes, sysRes] = await Promise.all([
        fetch("/api/stats"),
        fetch("/api/system/status"),
      ]);
      const [sData, sysData] = await Promise.all([sRes.json(), sysRes.json()]);
      if (!sRes.ok) throw new Error(sData.message || "Could not load overview.");
      setStats(sData.data);
      if (sysRes.ok) setSysStatus(sysData.data);
      await loadTrainsTable(tableQ, tablePage);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadAll(); }, [refreshKey]);

  async function testEndpoint(path) {
    setTestingPath(path);
    try {
      const r = await fetch(path);
      const d = await r.json();
      setApiResponse({ path, status: r.status, body: d });
    } catch (err) {
      setApiResponse({ path, status: "ERR", body: { error: err.message } });
    } finally {
      setTestingPath("");
    }
  }

  async function handleAddTrain(e) {
    e.preventDefault();
    setFormMsg("");
    try {
      const classes = [];
      if (Number(newTrain.slFare) >= 0 && Number(newTrain.slCap) > 0) {
        classes.push({ classCode: "SL", fare: Number(newTrain.slFare), capacity: Number(newTrain.slCap) });
      }
      if (Number(newTrain.acFare) >= 0 && Number(newTrain.acCap) > 0) {
        classes.push({ classCode: "3A", fare: Number(newTrain.acFare), capacity: Number(newTrain.acCap) });
      }
      const r = await fetch("/api/trains", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          number: newTrain.number, name: newTrain.name, type: newTrain.type,
          from: newTrain.from, to: newTrain.to, departure: newTrain.departure,
          arrival: newTrain.arrival, days: newTrain.days, pantry: newTrain.pantry, classes,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Could not add train.");
      setFormMsg(d.message);
      setShowAddForm(false);
      setNewTrain({ ...newTrain, number: "", name: "", from: "", to: "" });
      await loadAll();
      onTrainsChanged?.();
    } catch (err) {
      setFormMsg(err.message);
    }
  }

  async function handleDeleteTrain(train) {
    if (!window.confirm(`Delete train #${train.number} ${train.name}?`)) return;
    setFormMsg("");
    try {
      const r = await fetch(`/api/trains/${train.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Could not delete train.");
      setFormMsg(d.message);
      await loadAll();
      onTrainsChanged?.();
    } catch (err) {
      setFormMsg(err.message);
    }
  }

  const maxFare = Math.max(1, ...(stats?.avgFareByClass?.map(c => c.avgFare) || [1]));
  const maxType = Math.max(1, ...(stats?.byType?.map(t => t.count) || [1]));
  const isAdmin = user?.role === "admin";

  return (
    <section className="page-section">
      <div className="section-heading">
        <div>
          <div className="section-kicker"><BarChart3 size={15} /> OPERATIONS</div>
          <h2>Route &amp; Fare Overview</h2>
        </div>
        <button className="outline-btn" onClick={loadAll}><RefreshCw size={15} /> Refresh</button>
      </div>

      {error && <div className="notice notice-warn">{error}</div>}
      {loading && <div className="empty-card">Loading overview...</div>}

      {sysStatus && (
        <div className="integration-grid">
          <div className="integration-card ok">
            <Database size={17} />
            <div>
              <strong>Schedule Database</strong>
              <small>{sysStatus.database.trains} trains · {sysStatus.database.stations} stations · {sysStatus.database.users} admins/users</small>
            </div>
            <span className="status-badge-ok">ONLINE</span>
          </div>
          <div className="integration-card ok">
            <Radio size={17} />
            <div>
              <strong>Fare &amp; Timetable Service</strong>
              <small>{sysStatus.fareService?.source || "Indicative IRCTC Base Fares"}</small>
            </div>
            <span className="status-badge-ok">ONLINE</span>
          </div>
          <div className="integration-card ok">
            <MessageSquare size={17} />
            <div>
              <strong>Travel Assistant</strong>
              <small>Ready · English &amp; Hinglish</small>
            </div>
            <span className="status-badge-ok">ONLINE</span>
          </div>
        </div>
      )}

      {stats && (
        <>
          <div className="kpi-grid" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>
            <div className="kpi-card">
              <span className="kpi-icon blue"><TrainFront size={20} /></span>
              <div><small>TRAINS</small><strong className="tnum">{stats.totalTrains}</strong></div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon indigo"><MapPin size={20} /></span>
              <div><small>STATIONS</small><strong className="tnum">{stats.totalStations}</strong></div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon amber"><Layers size={20} /></span>
              <div><small>CLASSES</small><strong className="tnum">{stats.totalClasses}</strong></div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon green"><IndianRupee size={20} /></span>
              <div><small>LOWEST (APPROX.)</small><strong className="tnum">{money(stats.minFare)}</strong></div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon teal"><IndianRupee size={20} /></span>
              <div><small>HIGHEST (APPROX.)</small><strong className="tnum">{money(stats.maxFare)}</strong></div>
            </div>
          </div>

          <div className="charts-grid">
            <div className="chart-card">
              <h3>Approx. Average Price by Class</h3>
              <div className="bar-list">
                {stats.avgFareByClass.map(item => (
                  <div className="bar-row" style={{ gridTemplateColumns: "46px 1fr 70px" }} key={item.classCode}>
                    <span className="bar-label">{item.classCode}</span>
                    <div className="bar-track">
                      <div className="bar-fill blue" style={{ width: `${Math.round((item.avgFare / maxFare) * 100)}%` }} />
                    </div>
                    <strong className="bar-value tnum">{money(item.avgFare)}</strong>
                  </div>
                ))}
              </div>
            </div>

            <div className="chart-card">
              <h3>Trains by Category</h3>
              <div className="bar-list">
                {stats.byType.map(item => (
                  <div className="bar-row route-bar-row" style={{ gridTemplateColumns: "120px 1fr 30px" }} key={item.type}>
                    <span className="bar-label wide">{item.type}</span>
                    <div className="bar-track">
                      <div className="bar-fill indigo" style={{ width: `${Math.round((item.count / maxType) * 100)}%` }} />
                    </div>
                    <strong className="bar-value tnum">{item.count}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="chart-card" style={{ marginBottom: 16 }}>
            <div className="section-row-between" style={{ marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
              <h3 style={{ margin: 0 }}>Train Management ({tableTotal.toLocaleString("en-IN")})</h3>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input
                  className="text-input"
                  style={{ height: 36, width: 210 }}
                  placeholder="Search train # or name..."
                  value={tableQ}
                  onChange={e => {
                    setTableQ(e.target.value);
                    setTablePage(0);
                    loadTrainsTable(e.target.value, 0);
                  }}
                />
                {isAdmin ? (
                  <button className="primary-btn" onClick={() => setShowAddForm(v => !v)}>
                    <Plus size={15} /> {showAddForm ? "Close Form" : "Add Train"}
                  </button>
                ) : (
                  <button className="outline-btn" onClick={onOpenAuth}>
                    <Lock size={14} /> {user ? "Admin role required" : "Sign In as Admin"}
                  </button>
                )}
              </div>
            </div>

            {formMsg && <div className="notice" style={{ margin: "0 0 12px" }}>{formMsg}</div>}

            {isAdmin && showAddForm && (
              <form className="admin-train-form" onSubmit={handleAddTrain}>
                <input placeholder="Train No (e.g. 12951)" value={newTrain.number} onChange={e => setNewTrain({ ...newTrain, number: e.target.value.replace(/\D/g, "") })} maxLength={6} required />
                <input placeholder="Train Name" value={newTrain.name} onChange={e => setNewTrain({ ...newTrain, name: e.target.value })} required />
                <select value={newTrain.type} onChange={e => setNewTrain({ ...newTrain, type: e.target.value })}>
                  <option>Express</option><option>Superfast</option><option>Rajdhani</option><option>Shatabdi</option><option>Vande Bharat</option>
                </select>
                <input placeholder="From Station" value={newTrain.from} onChange={e => setNewTrain({ ...newTrain, from: e.target.value })} required />
                <input placeholder="To Station" value={newTrain.to} onChange={e => setNewTrain({ ...newTrain, to: e.target.value })} required />
                <input type="time" value={newTrain.departure} onChange={e => setNewTrain({ ...newTrain, departure: e.target.value })} required />
                <input type="time" value={newTrain.arrival} onChange={e => setNewTrain({ ...newTrain, arrival: e.target.value })} required />
                <input placeholder="Days (e.g. Daily)" value={newTrain.days} onChange={e => setNewTrain({ ...newTrain, days: e.target.value })} />
                <input type="number" placeholder="SL Fare (₹)" value={newTrain.slFare} onChange={e => setNewTrain({ ...newTrain, slFare: e.target.value })} />
                <input type="number" placeholder="3A Fare (₹)" value={newTrain.acFare} onChange={e => setNewTrain({ ...newTrain, acFare: e.target.value })} />
                <label className="checkbox-inline"><input type="checkbox" checked={newTrain.pantry} onChange={e => setNewTrain({ ...newTrain, pantry: e.target.checked })} /> Pantry</label>
                <button type="submit" className="primary-btn">Save Train</button>
              </form>
            )}

            {isAdmin && editingTrain && (
              <form className="admin-train-form" onSubmit={handleSaveEdit}>
                <input value={`#${editingTrain.number} (Editing)`} disabled />
                <input placeholder="Train Name" value={editingTrain.name} onChange={e => setEditingTrain({ ...editingTrain, name: e.target.value })} required />
                <select value={editingTrain.type} onChange={e => setEditingTrain({ ...editingTrain, type: e.target.value })}>
                  <option>Express</option><option>Superfast</option><option>Rajdhani</option><option>Shatabdi</option><option>Jan Shatabdi</option><option>Vande Bharat</option>
                </select>
                <input type="time" value={editingTrain.departure} onChange={e => setEditingTrain({ ...editingTrain, departure: e.target.value })} required />
                <input type="time" value={editingTrain.arrival} onChange={e => setEditingTrain({ ...editingTrain, arrival: e.target.value })} required />
                <input placeholder="Days" value={editingTrain.days} onChange={e => setEditingTrain({ ...editingTrain, days: e.target.value })} />
                {Object.keys(editingTrain.fares).map(cls => (
                  <input
                    key={cls}
                    type="number"
                    placeholder={`${cls} Fare (₹)`}
                    value={editingTrain.fares[cls]}
                    onChange={e => setEditingTrain({ ...editingTrain, fares: { ...editingTrain.fares, [cls]: e.target.value } })}
                  />
                ))}
                <label className="checkbox-inline"><input type="checkbox" checked={Boolean(editingTrain.pantry)} onChange={e => setEditingTrain({ ...editingTrain, pantry: e.target.checked })} /> Pantry</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="submit" className="primary-btn">Save</button>
                  <button type="button" className="outline-btn" onClick={() => setEditingTrain(null)}>Cancel</button>
                </div>
              </form>
            )}

            <div className="table-scroll">
              <table className="ticket-table dash-table">
                <thead>
                  <tr>
                    <th>Number</th>
                    <th>Name</th>
                    <th>Route</th>
                    <th>Timing</th>
                    <th>Fares</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {trains.map(t => (
                    <tr key={t.id}>
                      <td><strong className="tnum">#{t.number}</strong></td>
                      <td>{t.name}</td>
                      <td>{t.from} → {t.to}</td>
                      <td className="tnum">{t.departure}–{t.arrival}</td>
                      <td className="tnum">{Object.entries(t.classFares || {}).map(([c, f]) => `${c} ${money(f)}`).join(" · ")}</td>
                      <td>
                        {isAdmin ? (
                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              className="icon-edit"
                              onClick={() => setEditingTrain({ ...t, fares: { ...t.classFares } })}
                              aria-label={`Edit ${t.number}`}
                            >
                              <Pencil size={13} />
                            </button>
                            <button className="icon-remove" onClick={() => handleDeleteTrain(t)} aria-label={`Delete ${t.number}`}>
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ) : (
                          <span className="subtle-note">Read-only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {tableTotal > PAGE_SIZE && (
              <div className="section-row-between" style={{ marginTop: 12, marginBottom: 0 }}>
                <small className="subtle-note" style={{ margin: 0 }}>
                  Showing {tablePage * PAGE_SIZE + 1}–{Math.min((tablePage + 1) * PAGE_SIZE, tableTotal)} of {tableTotal.toLocaleString("en-IN")}
                </small>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="outline-btn" disabled={tablePage === 0} onClick={() => { const p = tablePage - 1; setTablePage(p); loadTrainsTable(tableQ, p); }}>Prev</button>
                  <button type="button" className="outline-btn" disabled={(tablePage + 1) * PAGE_SIZE >= tableTotal} onClick={() => { const p = tablePage + 1; setTablePage(p); loadTrainsTable(tableQ, p); }}>Next</button>
                </div>
              </div>
            )}
          </div>

          <div className="chart-card">
            <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Code2 size={16} /> API Explorer
            </h3>
            <div className="api-explorer-grid">
              {INBUILT_ENDPOINTS.map(ep => (
                <div className="api-ep-row" key={ep.path}>
                  <span className="method-chip">{ep.method}</span>
                  <div className="api-ep-info">
                    <code>{ep.path}</code>
                    <small>{ep.desc}</small>
                  </div>
                  <button
                    type="button"
                    className="book-btn"
                    onClick={() => testEndpoint(ep.path)}
                    disabled={testingPath === ep.path}
                  >
                    <Play size={12} /> {testingPath === ep.path ? "..." : "Test"}
                  </button>
                </div>
              ))}
            </div>
            {apiResponse && (
              <div style={{ marginTop: 12 }}>
                <div className="api-source-tag">GET {apiResponse.path} → HTTP {apiResponse.status}</div>
                <pre className="live-json-box">{JSON.stringify(apiResponse.body, null, 2)}</pre>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
