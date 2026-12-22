import { useEffect, useState } from "react";
import {
  TrainFront, Search, MessageSquare, MapPin, Clock3, ArrowRightLeft,
  CalendarDays, X, Send, ShieldCheck, Route, Radio, BarChart3,
  Filter, SlidersHorizontal, UtensilsCrossed, UserCircle2, LogOut,
  ExternalLink, IndianRupee,
} from "lucide-react";
import FareModal from "./components/FareModal.jsx";
import RouteModal from "./components/RouteModal.jsx";
import LiveStatusModal from "./components/LiveStatusModal.jsx";
import AuthModal from "./components/AuthModal.jsx";
import LiveStatusView from "./components/LiveStatusView.jsx";
import DashboardView from "./components/DashboardView.jsx";

const API = "/api";
const IRCTC_URL = "https://www.irctc.co.in/nget/train-search";
const money = n => `~₹${Number(n).toLocaleString("en-IN")}`;
const localDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const QUICK_ROUTES = [
  { from: "Howrah", to: "Patna" },
  { from: "New Delhi", to: "Patna" },
  { from: "New Delhi", to: "Varanasi" },
  { from: "New Delhi", to: "Mumbai Central" },
  { from: "New Delhi", to: "Lucknow" },
];

const AI_QUICK_PROMPTS = [
  "Delhi to Patna fares",
  "Cheapest train",
  "Fastest train",
  "22436",
  "Where to book tickets",
];

export default function App() {
  const [activeTab, setActiveTab] = useState("search");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(localDate);
  const [classFilter, setClassFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("departure");
  const [stations, setStations] = useState([]);
  const [allTrains, setAllTrains] = useState([]);
  const [trains, setTrains] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState("info");

  const [token, setToken] = useState(() => localStorage.getItem("railmate_token") || "");
  const [user, setUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);

  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Hi! Ask me about train timings, indicative IRCTC fares, route stops, or train numbers." },
  ]);
  const [chatInput, setChatInput] = useState("");

  const [fareTarget, setFareTarget] = useState(null); // { train, classCode }
  const [routeTrain, setRouteTrain] = useState(null);
  const [liveTrain, setLiveTrain] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  function showNotice(msg, tone = "info") {
    setNotice(msg);
    setNoticeTone(tone);
  }

  async function restoreSession(existingToken) {
    if (!existingToken) return;
    try {
      const r = await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${existingToken}` } });
      if (!r.ok) {
        localStorage.removeItem("railmate_token");
        setToken("");
        setUser(null);
        return;
      }
      const d = await r.json();
      setUser(d.user);
    } catch {
      // ignore offline
    }
  }

  async function loadMetaAndAllTrains() {
    try {
      const [sRes, tRes] = await Promise.all([
        fetch(`${API}/trains/meta/stations`),
        fetch(`${API}/trains?date=${encodeURIComponent(date)}`),
      ]);
      const [sData, tData] = await Promise.all([sRes.json(), tRes.json()]);
      if (sRes.ok) setStations(sData.data || []);
      if (tRes.ok) setAllTrains(tData.data || []);
    } catch {
      // handled in searchTrains
    }
  }

  async function searchTrains(e, overrides = {}) {
    e?.preventDefault();
    const f = overrides.from !== undefined ? overrides.from : from;
    const t = overrides.to !== undefined ? overrides.to : to;
    const d = overrides.date !== undefined ? overrides.date : date;
    const cls = overrides.classFilter !== undefined ? overrides.classFilter : classFilter;
    const srt = overrides.sortBy !== undefined ? overrides.sortBy : sortBy;

    setLoading(true);
    setNotice("");
    try {
      const q = new URLSearchParams({ date: d, sort: srt });
      if (f.trim()) q.set("from", f.trim());
      if (t.trim()) q.set("to", t.trim());
      if (cls && cls !== "ALL") q.set("class", cls);
      const r = await fetch(`${API}/trains?${q}`);
      const data = await r.json();
      if (!r.ok) throw new Error(data.message || "Search failed");
      setTrains(data.data || []);
      if (!data.data.length) showNotice("No trains matched that filter. Try clearing stations or picking another route.", "warn");
    } catch (error) {
      showNotice(error instanceof TypeError ? "Cannot reach the backend service." : error.message, "warn");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    restoreSession(token);
    loadMetaAndAllTrains();
    searchTrains();
  }, []);

  function handleAuthenticated(newToken, loggedInUser, message) {
    localStorage.setItem("railmate_token", newToken);
    setToken(newToken);
    setUser(loggedInUser);
    setAuthOpen(false);
    showNotice(message, "success");
    setRefreshKey(k => k + 1);
  }

  function handleLogout() {
    localStorage.removeItem("railmate_token");
    setToken("");
    setUser(null);
    showNotice("Signed out.", "info");
  }

  function applyQuickRoute(route) {
    setFrom(route.from);
    setTo(route.to);
    setActiveTab("search");
    searchTrains(null, { from: route.from, to: route.to });
  }

  function clearSearch() {
    setFrom("");
    setTo("");
    setClassFilter("ALL");
    setSortBy("departure");
    searchTrains(null, { from: "", to: "", classFilter: "ALL", sortBy: "departure" });
  }

  function swapStations() {
    setFrom(to);
    setTo(from);
  }

  async function sendChat(e, overrideText) {
    e?.preventDefault();
    const message = (overrideText !== undefined ? overrideText : chatInput).trim();
    if (!message) return;
    setMessages(m => [...m, { role: "user", text: message }]);
    if (overrideText === undefined) setChatInput("");
    try {
      const r = await fetch(`${API}/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Assistant request failed.");
      setMessages(m => [...m, { role: "assistant", text: d.reply || "Sorry, I couldn't answer." }]);
    } catch {
      setMessages(m => [...m, { role: "assistant", text: "Unable to reach the assistant right now." }]);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar no-print">
        <a className="brand" href="#top" onClick={e => { e.preventDefault(); setActiveTab("search"); }}>
          <span className="brand-icon"><TrainFront size={20} /></span>
          <span>Rail<span className="brand-accent">Mate</span><small>RAILWAY FARES &amp; TRACKER</small></span>
        </a>
        <nav className="nav-tabs">
          <button className={activeTab === "search" ? "active" : ""} onClick={() => setActiveTab("search")}>
            <Search size={14} /> Trains &amp; Fares
          </button>
          <button className={activeTab === "live" ? "active" : ""} onClick={() => setActiveTab("live")}>
            <Radio size={14} /> Live Tracker
          </button>
          <button className={activeTab === "dashboard" ? "active" : ""} onClick={() => setActiveTab("dashboard")}>
            <BarChart3 size={14} /> Overview
          </button>
        </nav>
        <div className="header-actions">
          {user ? (
            <button className="user-pill" onClick={handleLogout} title="Click to sign out">
              <UserCircle2 size={16} />
              <span>{user.name.split(" ")[0]} ({user.role})</span>
              <LogOut size={13} />
            </button>
          ) : (
            <button className="outline-btn" onClick={() => setAuthOpen(true)}>
              <UserCircle2 size={16} /> Sign In
            </button>
          )}
          <button className="primary-btn header-ai-btn" onClick={() => setChatOpen(true)}>
            <MessageSquare size={15} /> Help
          </button>
        </div>
      </header>

      <div className="mobile-nav no-print">
        <button className={activeTab === "search" ? "active" : ""} onClick={() => setActiveTab("search")}>Fares</button>
        <button className={activeTab === "live" ? "active" : ""} onClick={() => setActiveTab("live")}>Live</button>
        <button className={activeTab === "dashboard" ? "active" : ""} onClick={() => setActiveTab("dashboard")}>Overview</button>
      </div>

      <main className="no-print">
        {notice && (
          <div className={`notice notice-${noticeTone}`}>
            <span>{notice}</span>
            <button onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button>
          </div>
        )}

        {activeTab === "search" && (
          <>
            <section className="hero">
              <div className="hero-inner">
                <div className="hero-copy">
                  <h1>Check train fares,<br />schedules &amp; live routes.</h1>
                  <p>Browse indicative Indian Railways class-wise ticket prices across {allTrains.length} major routes, view stoppages, and track trains in real time.</p>
                  <div className="hero-points">
                    <span><ShieldCheck size={15} /> IRCTC-aligned base fares</span>
                    <span><Radio size={15} /> Where Is My Train-style tracker</span>
                  </div>
                </div>
                <div className="hero-metrics">
                  <div><strong className="tnum">{allTrains.length}</strong><span>Routes</span></div>
                  <div><strong className="tnum">{stations.length || 41}</strong><span>Stations</span></div>
                  <div><strong className="tnum">7</strong><span>Classes</span></div>
                </div>
              </div>
            </section>

            <section className="search-card" id="search">
              <div className="section-kicker"><Search size={15} /> SEARCH TRAINS &amp; FARES</div>
              <h2>Where are you travelling?</h2>
              <form className="search-form" onSubmit={searchTrains}>
                <label>
                  <span>FROM</span>
                  <div className="field">
                    <MapPin size={18} />
                    <input list="station-list" value={from} onChange={e => setFrom(e.target.value)} placeholder="Any departure station" />
                  </div>
                </label>
                <button type="button" className="swap-btn" onClick={swapStations} aria-label="Swap stations"><ArrowRightLeft size={18} /></button>
                <label>
                  <span>TO</span>
                  <div className="field">
                    <MapPin size={18} />
                    <input list="station-list" value={to} onChange={e => setTo(e.target.value)} placeholder="Any destination station" />
                  </div>
                </label>
                <label>
                  <span>JOURNEY DATE</span>
                  <div className="field">
                    <CalendarDays size={18} />
                    <input type="date" min={localDate()} value={date} onChange={e => setDate(e.target.value)} required />
                  </div>
                </label>
                <button className="primary-btn search-submit" disabled={loading}>
                  {loading ? "Searching..." : "Check fares"} <Search size={16} />
                </button>
              </form>
              <datalist id="station-list">
                {stations.map(s => <option key={s} value={s} />)}
              </datalist>

              <div className="quick-routes">
                <span className="quick-label">Popular:</span>
                {QUICK_ROUTES.map(r => (
                  <button key={`${r.from}-${r.to}`} type="button" className="quick-chip" onClick={() => applyQuickRoute(r)}>
                    {r.from} → {r.to}
                  </button>
                ))}
                {(from || to || classFilter !== "ALL") && (
                  <button type="button" className="quick-clear" onClick={clearSearch}>Show all trains</button>
                )}
              </div>
            </section>

            <section className="results-section">
              <div className="section-heading">
                <div>
                  <div className="section-kicker">INDICATIVE IRCTC BASE FARES</div>
                  <h2>{from || to ? `${from || "Any"} → ${to || "Any"}` : "All Train Routes & Ticket Prices"}</h2>
                </div>
                <div className="results-controls">
                  <div className="control-group">
                    <Filter size={14} />
                    <select
                      value={classFilter}
                      onChange={e => {
                        setClassFilter(e.target.value);
                        searchTrains(null, { classFilter: e.target.value });
                      }}
                    >
                      <option value="ALL">All Classes</option>
                      <option value="1A">1A (First AC)</option>
                      <option value="2A">2A (AC 2 Tier)</option>
                      <option value="3A">3A (AC 3 Tier)</option>
                      <option value="SL">SL (Sleeper)</option>
                      <option value="EC">EC (Exec Chair)</option>
                      <option value="CC">CC (Chair Car)</option>
                      <option value="2S">2S (2nd Sitting)</option>
                    </select>
                  </div>
                  <div className="control-group">
                    <SlidersHorizontal size={14} />
                    <select
                      value={sortBy}
                      onChange={e => {
                        setSortBy(e.target.value);
                        searchTrains(null, { sortBy: e.target.value });
                      }}
                    >
                      <option value="departure">Sort: Departure</option>
                      <option value="duration">Sort: Fastest</option>
                      <option value="fare">Sort: Lowest Fare</option>
                    </select>
                  </div>
                  <span className="result-count tnum">{trains.length} trains</span>
                </div>
              </div>

              <div className="train-list">
                {trains.map(t => (
                  <article className="train-card" key={t.id}>
                    <div className="train-card-main">
                      <div className="train-name">
                        <span className="train-icon"><TrainFront size={20} /></span>
                        <div>
                          <div className="train-title-row">
                            <strong>{t.name}</strong>
                            <span className="train-type-badge">{t.type}</span>
                          </div>
                          <small>
                            <span className="tnum">#{t.number}</span> · {t.days}
                            {!t.runsOnSelectedDate && <span className="not-running-tag"> · Not scheduled on selected date</span>}
                            {t.pantry && <span className="pantry-tag"> · <UtensilsCrossed size={10} /> Pantry</span>}
                          </small>
                        </div>
                      </div>

                      <div className="journey-time tnum">
                        <div><strong>{t.departure}</strong><small>{t.from}</small></div>
                        <div className="duration"><span></span><small><Clock3 size={12} /> {t.duration}</small></div>
                        <div><strong>{t.arrival}</strong><small>{t.to}</small></div>
                      </div>

                      <div className="fare">
                        <small>APPROX. FARE FROM</small>
                        <strong className="tnum">{money(t.fare)}</strong>
                        <span className="fare-approx-note">est. IRCTC price</span>
                        <a
                          href={IRCTC_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="book-btn"
                          style={{ textDecoration: "none" }}
                        >
                          Book on IRCTC <ExternalLink size={13} />
                        </a>
                      </div>
                    </div>

                    <div className="train-card-classes">
                      <div className="class-chip-strip">
                        {t.classes.map(cls => {
                          const detail = t.fareDetails?.[cls];
                          return (
                            <button
                              key={cls}
                              type="button"
                              className="mini-class-card"
                              onClick={() => setFareTarget({ train: t, classCode: cls })}
                              title={`View ${detail?.className || cls} fare breakdown`}
                            >
                              <div className="mini-class-top">
                                <strong>{cls}</strong>
                                <span className="tnum">{money(t.classFares?.[cls] ?? t.fare)}</span>
                              </div>
                              <em className="fare-sub-label">{detail?.className || cls}</em>
                            </button>
                          );
                        })}
                      </div>
                      <div className="train-secondary-actions">
                        <button type="button" className="text-action-btn" onClick={() => setFareTarget({ train: t, classCode: t.classes[0] })}>
                          <IndianRupee size={13} /> Fare Details
                        </button>
                        <button type="button" className="text-action-btn" onClick={() => setRouteTrain(t)}>
                          <Route size={14} /> Route ({t.stops?.length || 0} stops)
                        </button>
                        <button type="button" className="text-action-btn" onClick={() => setLiveTrain(t)}>
                          <Radio size={14} /> Track Live
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
              <p className="subtle-note" style={{ marginTop: 14 }}>
                Prices shown are approximate Indian Railways (IRCTC) end-to-end base fares. Exact live prices may vary with dynamic flexi-fare, catering choices, and GST.
              </p>
            </section>

            <section className="services" id="services">
              <div className="service-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
                <div onClick={() => setActiveTab("search")} className="clickable">
                  <IndianRupee size={18} />
                  <strong>IRCTC-Aligned Fares</strong>
                  <span>Compare class-wise base, child, and Tatkal estimated ticket prices.</span>
                </div>
                <div onClick={() => setActiveTab("live")} className="clickable">
                  <Radio size={18} />
                  <strong>Where Is My Train Tracker</strong>
                  <span>Vertical live track view with platform info, speed, and route playback.</span>
                </div>
                <div onClick={() => setActiveTab("dashboard")} className="clickable">
                  <BarChart3 size={18} />
                  <strong>Fare &amp; Route Analytics</strong>
                  <span>Average prices by class, train categories, and admin schedule updates.</span>
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === "live" && (
          <LiveStatusView trains={allTrains.length ? allTrains : trains} defaultDate={date} />
        )}

        {activeTab === "dashboard" && (
          <DashboardView
            refreshKey={refreshKey}
            user={user}
            token={token}
            onOpenAuth={() => setAuthOpen(true)}
            onTrainsChanged={() => { loadMetaAndAllTrains(); searchTrains(); }}
          />
        )}
      </main>

      <footer className="no-print">
        <a className="brand footer-brand" href="#top" onClick={e => { e.preventDefault(); setActiveTab("search"); }}>
          <span className="brand-icon"><TrainFront size={18} /></span>
          <span>Rail<span className="brand-accent">Mate</span><small>RAILWAY FARES &amp; TRACKER</small></span>
        </a>
        <span>Indicative fares only · Book official tickets at irctc.co.in</span>
      </footer>

      {authOpen && (
        <AuthModal onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} />
      )}

      {fareTarget && (
        <FareModal
          train={fareTarget.train}
          classCode={fareTarget.classCode}
          onClose={() => setFareTarget(null)}
        />
      )}

      {routeTrain && (
        <RouteModal train={routeTrain} onClose={() => setRouteTrain(null)} />
      )}

      {liveTrain && (
        <LiveStatusModal train={liveTrain} date={date} onClose={() => setLiveTrain(null)} />
      )}

      {chatOpen && (
        <div className="chat-backdrop no-print" onClick={() => setChatOpen(false)}>
          <section className="chat-panel" onClick={e => e.stopPropagation()}>
            <div className="chat-header">
              <div className="chat-avatar"><MessageSquare size={18} /></div>
              <div>
                <strong>RailMate Assistant</strong>
                <small><span className="live-dot"></span> Online</small>
              </div>
              <button onClick={() => setChatOpen(false)} className="close-chat" aria-label="Close chat"><X /></button>
            </div>
            <div className="chat-messages">
              {messages.map((m, i) => (
                <div className={`message ${m.role}`} key={i} style={{ whiteSpace: "pre-line" }}>
                  {m.text}
                </div>
              ))}
            </div>
            <div className="chat-prompts">
              {AI_QUICK_PROMPTS.map(prompt => (
                <button key={prompt} type="button" onClick={() => sendChat(null, prompt)}>{prompt}</button>
              ))}
            </div>
            <form className="chat-compose" onSubmit={sendChat}>
              <input value={chatInput} onChange={e => setChatInput(e.target.value)} placeholder="Ask train fares, timings, or route stops..." />
              <button aria-label="Send message"><Send size={17} /></button>
            </form>
            <div className="chat-footnote">Indicative IRCTC base fares · Book official tickets on irctc.co.in.</div>
          </section>
        </div>
      )}
    </div>
  );
}
