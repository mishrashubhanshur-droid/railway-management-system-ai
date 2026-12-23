import { useEffect, useMemo, useState } from "react";
import {
  TrainFront, Search, MessageSquare, MapPin, Clock3, ArrowRightLeft,
  CalendarDays, X, Send, ShieldCheck, Route, Radio, BarChart3,
  Filter, SlidersHorizontal, UtensilsCrossed, UserCircle2, LogOut,
  ExternalLink, IndianRupee, Moon, Sun, Star, GitCompareArrows,
  Armchair, Share2, Command, ArrowRight, Building2, Zap, TrendingDown, History,
} from "lucide-react";
import FareModal from "./components/FareModal.jsx";
import RouteModal from "./components/RouteModal.jsx";
import LiveStatusModal from "./components/LiveStatusModal.jsx";
import AuthModal from "./components/AuthModal.jsx";
import CoachGuideModal from "./components/CoachGuideModal.jsx";
import CompareModal from "./components/CompareModal.jsx";
import CommandPalette from "./components/CommandPalette.jsx";
import LiveStatusView from "./components/LiveStatusView.jsx";
import StationBoardView from "./components/StationBoardView.jsx";
import DashboardView from "./components/DashboardView.jsx";
import { COPY } from "./i18n.js";

const API = "/api";
const TRAIN_CATEGORIES = ["All", "Rajdhani", "Shatabdi", "Jan Shatabdi", "Duronto", "Garib Rath", "Vande Bharat", "Superfast", "Express"];
const IRCTC_URL = "https://www.irctc.co.in/nget/train-search";
const money = n => `~₹${Number(n).toLocaleString("en-IN")}`;
const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const QUICK_ROUTES = [
  { from: "Howrah", to: "Patna" },
  { from: "New Delhi", to: "Patna" },
  { from: "Kanpur Central", to: "Patna" },
  { from: "New Delhi", to: "Varanasi" },
  { from: "New Delhi", to: "Mumbai Central" },
  { from: "Chennai", to: "Patna" },
];

const AI_QUICK_PROMPTS = [
  "Delhi to Patna fares",
  "Cheapest train",
  "Fastest train",
  "22436",
  "Where to book tickets",
];

function readInitialParams() {
  const sp = new URLSearchParams(window.location.search);
  return {
    from: sp.get("from") || "",
    to: sp.get("to") || "",
    date: sp.get("date") || localDate(),
    track: sp.get("track") || "",
  };
}

export default function App() {
  const init = useMemo(() => readInitialParams(), []);

  const [theme, setTheme] = useState(() => localStorage.getItem("railmitra_theme") || "light");
  const [lang, setLang] = useState(() => localStorage.getItem("railmitra_lang") || "en");
  const tCopy = COPY[lang] || COPY.en;

  const [activeTab, setActiveTab] = useState(init.track ? "live" : "search");
  const [trackTrainId, setTrackTrainId] = useState(init.track);
  const [from, setFrom] = useState(init.from);
  const [to, setTo] = useState(init.to);
  const [date, setDate] = useState(init.date);
  const [classFilter, setClassFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("All");
  const [sortBy, setSortBy] = useState("departure");
  const [insights, setInsights] = useState(null);
  const [stationBoardCode, setStationBoardCode] = useState("NDLS");
  const [recentSearches, setRecentSearches] = useState(() => {
    try { return JSON.parse(localStorage.getItem("railmitra_recent") || "[]"); } catch { return []; }
  });
  const [stations, setStations] = useState([]);
  const [fromSuggest, setFromSuggest] = useState([]);
  const [toSuggest, setToSuggest] = useState([]);
  const [activeSuggestField, setActiveSuggestField] = useState(null); // "from" | "to" | null
  const [totalStationsCount, setTotalStationsCount] = useState(8989);
  const [totalTrainsCount, setTotalTrainsCount] = useState(5208);
  const [totalMatched, setTotalMatched] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [nameQuery, setNameQuery] = useState("");
  const [allTrains, setAllTrains] = useState([]);
  const [trains, setTrains] = useState([]);
  const [connecting, setConnecting] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState("info");

  const [favorites, setFavorites] = useState(() => {
    try { return JSON.parse(localStorage.getItem("railmitra_favs") || "[]"); } catch { return []; }
  });
  const [compareIds, setCompareIds] = useState([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [coachTrain, setCoachTrain] = useState(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  const [token, setToken] = useState(() => localStorage.getItem("railmitra_token") || "");
  const [user, setUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);

  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Hi! Ask me about train timings, approx. IRCTC fares, route stops, or train numbers." },
  ]);
  const [chatInput, setChatInput] = useState("");

  const [fareTarget, setFareTarget] = useState(null);
  const [routeTrain, setRouteTrain] = useState(null);
  const [liveTrain, setLiveTrain] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Persist dark/light theme on root element
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("railmitra_theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("railmitra_lang", lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem("railmitra_favs", JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem("railmitra_recent", JSON.stringify(recentSearches));
  }, [recentSearches]);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen(v => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Sync shareable URL query params
  function syncUrl(nextTab, f, toVal, dVal, trk) {
    const sp = new URLSearchParams();
    if (nextTab === "live" && trk) {
      sp.set("track", trk);
    } else {
      if (f) sp.set("from", f);
      if (toVal) sp.set("to", toVal);
      if (dVal && dVal !== localDate()) sp.set("date", dVal);
    }
    const qs = sp.toString();
    window.history.replaceState({}, "", qs ? `?${qs}` : window.location.pathname);
  }

  function showNotice(msg, tone = "info") {
    setNotice(msg);
    setNoticeTone(tone);
  }

  async function restoreSession(existingToken) {
    if (!existingToken) return;
    try {
      const r = await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${existingToken}` } });
      if (!r.ok) { localStorage.removeItem("railmitra_token"); setToken(""); setUser(null); return; }
      const d = await r.json();
      setUser(d.user);
    } catch { /* ignore */ }
  }

  async function loadMetaAndAllTrains() {
    try {
      const [sysRes, sRes, tRes] = await Promise.all([
        fetch(`${API}/system/status`),
        fetch(`${API}/trains/meta/stations?limit=30`),
        fetch(`${API}/trains?date=${encodeURIComponent(date)}&limit=30`),
      ]);
      const [sysData, sData, tData] = await Promise.all([sysRes.json(), sRes.json(), tRes.json()]);
      if (sysRes.ok && sysData.data?.database) {
        setTotalTrainsCount(sysData.data.database.trains || 5208);
        setTotalStationsCount(sysData.data.database.stations || 8989);
      }
      if (sRes.ok) setStations(sData.data || []);
      if (tRes.ok) setAllTrains(tData.data || []);
    } catch { /* handled in search */ }
  }

  async function fetchStationSuggestions(term, field) {
    const clean = String(term || "").trim();
    if (clean.length < 2) {
      if (field === "from") setFromSuggest([]);
      if (field === "to") setToSuggest([]);
      return;
    }
    try {
      const r = await fetch(`${API}/trains/meta/stations?q=${encodeURIComponent(clean)}&limit=10`);
      const d = await r.json();
      if (r.ok) {
        const items = d.items || [];
        if (field === "from") setFromSuggest(items);
        if (field === "to") setToSuggest(items);
        setStations(d.data || []);
      }
    } catch { /* ignore */ }
  }

  async function searchTrains(e, overrides = {}) {
    e?.preventDefault();
    const f = overrides.from !== undefined ? overrides.from : from;
    const toVal = overrides.to !== undefined ? overrides.to : to;
    const d = overrides.date !== undefined ? overrides.date : date;
    const cls = overrides.classFilter !== undefined ? overrides.classFilter : classFilter;
    const tf = overrides.typeFilter !== undefined ? overrides.typeFilter : typeFilter;
    const srt = overrides.sortBy !== undefined ? overrides.sortBy : sortBy;
    const qVal = overrides.nameQuery !== undefined ? overrides.nameQuery : nameQuery;
    const append = Boolean(overrides.append);
    const offset = append ? trains.length : 0;

    setLoading(true);
    setNotice("");
    if (!append) { setConnecting([]); setInsights(null); }
    syncUrl("search", f.trim(), toVal.trim(), d, "");
    try {
      const q = new URLSearchParams({ date: d, sort: srt, limit: "25", offset: String(offset) });
      if (f.trim()) q.set("from", f.trim());
      if (toVal.trim()) q.set("to", toVal.trim());
      if (qVal.trim()) q.set("q", qVal.trim());
      if (cls && cls !== "ALL") q.set("class", cls);
      if (tf && tf !== "All") q.set("type", tf);
      const r = await fetch(`${API}/trains?${q}`);
      const data = await r.json();
      if (!r.ok) throw new Error(data.message || "Search failed");
      setTrains(prev => (append ? [...prev, ...(data.data || [])] : (data.data || [])));
      setTotalMatched(data.total ?? data.count ?? 0);
      setHasMore(Boolean(data.hasMore));
      if (!append) {
        setConnecting(data.connecting || []);
        setInsights(data.insights || null);
        if (f.trim() && toVal.trim()) {
          const key = `${f.trim()}→${toVal.trim()}`.toLowerCase();
          setRecentSearches(prev => [{ from: f.trim(), to: toVal.trim() }, ...prev.filter(x => `${x.from}→${x.to}`.toLowerCase() !== key)].slice(0, 4));
        }
      }
      if (!append && !data.data.length && !(data.connecting?.length)) {
        showNotice("No direct or 1-stop routes matched. Try clearing filters or checking station spelling/code.", "warn");
      }
    } catch (error) {
      showNotice(error instanceof TypeError ? "Cannot reach the backend service." : error.message, "warn");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    restoreSession(token);
    loadMetaAndAllTrains();
    searchTrains(null, { from: init.from, to: init.to, date: init.date });
  }, []);

  function handleAuthenticated(newToken, loggedInUser, message) {
    localStorage.setItem("railmitra_token", newToken);
    setToken(newToken);
    setUser(loggedInUser);
    setAuthOpen(false);
    showNotice(message, "success");
    setRefreshKey(k => k + 1);
  }

  function handleLogout() {
    localStorage.removeItem("railmitra_token");
    setToken("");
    setUser(null);
    showNotice("Signed out.", "info");
  }

  function applyRoute(route) {
    setFrom(route.from);
    setTo(route.to);
    setActiveTab("search");
    searchTrains(null, { from: route.from, to: route.to });
  }

  function clearSearch() {
    setFrom("");
    setTo("");
    setNameQuery("");
    setClassFilter("ALL");
    setTypeFilter("All");
    setSortBy("departure");
    searchTrains(null, { from: "", to: "", nameQuery: "", classFilter: "ALL", typeFilter: "All", sortBy: "departure" });
  }

  function openStationBoard(code) {
    setStationBoardCode(code);
    setActiveTab("station");
  }

  function toggleFavoriteCurrent() {
    if (!from.trim() || !to.trim()) return;
    const key = `${from.trim()}→${to.trim()}`;
    setFavorites(prev => {
      const exists = prev.some(x => `${x.from}→${x.to}` === key);
      if (exists) return prev.filter(x => `${x.from}→${x.to}` !== key);
      return [{ from: from.trim(), to: to.trim() }, ...prev].slice(0, 6);
    });
  }

  const isCurrentFav = Boolean(from.trim() && to.trim() && favorites.some(x => x.from === from.trim() && x.to === to.trim()));

  function toggleCompare(trainId) {
    setCompareIds(prev => {
      if (prev.includes(trainId)) return prev.filter(id => id !== trainId);
      if (prev.length >= 3) {
        showNotice("You can compare up to 3 trains at once.", "info");
        return prev;
      }
      return [...prev, trainId];
    });
  }

  const compareTrains = useMemo(() => trains.filter(t => compareIds.includes(t.id)), [trains, compareIds]);

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showNotice("Shareable link copied to clipboard.", "success");
    } catch {
      showNotice(window.location.href, "info");
    }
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
          <span>Rail<span className="brand-accent">Mitra</span><small>{tCopy.brandSub}</small></span>
        </a>
        <nav className="nav-tabs">
          <button className={activeTab === "search" ? "active" : ""} onClick={() => { setActiveTab("search"); syncUrl("search", from, to, date, ""); }}>
            <Search size={14} /> {tCopy.navFares}
          </button>
          <button className={activeTab === "live" ? "active" : ""} onClick={() => { setActiveTab("live"); syncUrl("live", from, to, date, trackTrainId); }}>
            <Radio size={14} /> {tCopy.navLive}
          </button>
          <button className={activeTab === "station" ? "active" : ""} onClick={() => setActiveTab("station")}>
            <Building2 size={14} /> Station Board
          </button>
          <button className={activeTab === "dashboard" ? "active" : ""} onClick={() => setActiveTab("dashboard")}>
            <BarChart3 size={14} /> {tCopy.navOverview}
          </button>
        </nav>
        <div className="header-actions">
          <button className="icon-tool-btn cmd-trigger" onClick={() => setCmdOpen(true)} title="Command Palette (Ctrl+K)">
            <Command size={14} /> <span className="cmd-hint">Ctrl+K</span>
          </button>
          <button className="icon-tool-btn lang-btn" onClick={() => setLang(l => (l === "en" ? "hi" : "en"))} title="Switch language">
            {lang === "en" ? "हिं" : "EN"}
          </button>
          <button className="icon-tool-btn" onClick={() => setTheme(th => (th === "dark" ? "light" : "dark"))} title="Toggle dark mode">
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          {user ? (
            <button className="user-pill" onClick={handleLogout} title="Click to sign out">
              <UserCircle2 size={15} />
              <span>{user.name.split(" ")[0]}</span>
              <LogOut size={12} />
            </button>
          ) : (
            <button className="outline-btn" onClick={() => setAuthOpen(true)}>
              <UserCircle2 size={15} /> {tCopy.signIn}
            </button>
          )}
          <button className="primary-btn header-ai-btn" onClick={() => setChatOpen(true)}>
            <MessageSquare size={14} /> {tCopy.help}
          </button>
        </div>
      </header>

      <div className="mobile-nav no-print">
        <button className={activeTab === "search" ? "active" : ""} onClick={() => setActiveTab("search")}>{tCopy.navFares}</button>
        <button className={activeTab === "live" ? "active" : ""} onClick={() => setActiveTab("live")}>{tCopy.navLive}</button>
        <button className={activeTab === "station" ? "active" : ""} onClick={() => setActiveTab("station")}>Board</button>
        <button className={activeTab === "dashboard" ? "active" : ""} onClick={() => setActiveTab("dashboard")}>{tCopy.navOverview}</button>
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
                  <h1>{tCopy.heroTitle1}<br />{tCopy.heroTitle2}</h1>
                  <p>{tCopy.heroDesc(totalTrainsCount.toLocaleString("en-IN"))}</p>
                  <div className="hero-points">
                    <span><ShieldCheck size={15} /> {tCopy.heroPoint1}</span>
                    <span><Radio size={15} /> {tCopy.heroPoint2}</span>
                  </div>
                </div>
                <div className="hero-metrics">
                  <div><strong className="tnum">{totalTrainsCount.toLocaleString("en-IN")}</strong><span>{tCopy.statRoutes}</span></div>
                  <div><strong className="tnum">{totalStationsCount.toLocaleString("en-IN")}</strong><span>{tCopy.statStations}</span></div>
                  <div><strong className="tnum">7</strong><span>{tCopy.statClasses}</span></div>
                </div>
              </div>
            </section>

            <section className="search-card" id="search">
              <div className="section-row-between" style={{ marginBottom: 4 }}>
                <div className="section-kicker"><Search size={15} /> {tCopy.searchKicker}</div>
                <div style={{ display: "flex", gap: 6 }}>
                  {from.trim() && to.trim() && (
                    <button type="button" className={`mini-tool-btn ${isCurrentFav ? "fav-on" : ""}`} onClick={toggleFavoriteCurrent}>
                      <Star size={13} fill={isCurrentFav ? "currentColor" : "none"} /> {isCurrentFav ? "Saved" : "Save"}
                    </button>
                  )}
                  <button type="button" className="mini-tool-btn" onClick={copyShareLink}>
                    <Share2 size={13} /> Share
                  </button>
                  <button type="button" className="mini-tool-btn" onClick={() => { setCoachTrain(null); setCoachOpen(true); }}>
                    <Armchair size={13} /> Berth Guide
                  </button>
                </div>
              </div>
              <h2>{tCopy.searchHeading}</h2>
              <form className="search-form" onSubmit={e => { setActiveSuggestField(null); searchTrains(e); }}>
                <label className="station-input-label">
                  <span>{tCopy.from}</span>
                  <div className="field">
                    <MapPin size={18} />
                    <input
                      autoComplete="off"
                      value={from}
                      onFocus={() => { setActiveSuggestField("from"); if (from.trim().length >= 2) fetchStationSuggestions(from, "from"); }}
                      onBlur={() => setTimeout(() => setActiveSuggestField(f => (f === "from" ? null : f)), 140)}
                      onChange={e => { setFrom(e.target.value); setActiveSuggestField("from"); fetchStationSuggestions(e.target.value, "from"); }}
                      placeholder="Station or code (e.g. NDLS)"
                    />
                  </div>
                  {activeSuggestField === "from" && fromSuggest.length > 0 && (
                    <div className="station-suggest-list search-drop">
                      {fromSuggest.map(s => (
                        <button
                          key={s.code}
                          type="button"
                          onMouseDown={e => {
                            e.preventDefault();
                            const val = `${s.name} (${s.code})`;
                            setFrom(val);
                            setFromSuggest([]);
                            setActiveSuggestField(null);
                          }}
                        >
                          <MapPin size={13} />
                          <strong>{s.name}</strong>
                          <span className="wimt-code">{s.code}</span>
                          <small>{[s.train_count > 0 ? `${s.train_count} trains` : "", s.state, s.zone].filter(Boolean).join(" · ")}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </label>
                <button type="button" className="swap-btn" onClick={() => { setFrom(to); setTo(from); }} aria-label="Swap stations"><ArrowRightLeft size={18} /></button>
                <label className="station-input-label">
                  <span>{tCopy.to}</span>
                  <div className="field">
                    <MapPin size={18} />
                    <input
                      autoComplete="off"
                      value={to}
                      onFocus={() => { setActiveSuggestField("to"); if (to.trim().length >= 2) fetchStationSuggestions(to, "to"); }}
                      onBlur={() => setTimeout(() => setActiveSuggestField(f => (f === "to" ? null : f)), 140)}
                      onChange={e => { setTo(e.target.value); setActiveSuggestField("to"); fetchStationSuggestions(e.target.value, "to"); }}
                      placeholder="Station or code (e.g. PNBE)"
                    />
                  </div>
                  {activeSuggestField === "to" && toSuggest.length > 0 && (
                    <div className="station-suggest-list search-drop">
                      {toSuggest.map(s => (
                        <button
                          key={s.code}
                          type="button"
                          onMouseDown={e => {
                            e.preventDefault();
                            const val = `${s.name} (${s.code})`;
                            setTo(val);
                            setToSuggest([]);
                            setActiveSuggestField(null);
                          }}
                        >
                          <MapPin size={13} />
                          <strong>{s.name}</strong>
                          <span className="wimt-code">{s.code}</span>
                          <small>{[s.train_count > 0 ? `${s.train_count} trains` : "", s.state, s.zone].filter(Boolean).join(" · ")}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </label>
                <label>
                  <span>{tCopy.date}</span>
                  <div className="field">
                    <CalendarDays size={18} />
                    <input type="date" min={localDate()} value={date} onChange={e => setDate(e.target.value)} required />
                  </div>
                </label>
                <button className="primary-btn search-submit" disabled={loading}>
                  {loading ? tCopy.searching : tCopy.searchBtn} <Search size={16} />
                </button>
              </form>

              <div className="quick-routes">
                {recentSearches.length > 0 && (
                  <>
                    <span className="quick-label"><History size={11} style={{ verticalAlign: "middle" }} /> Recent:</span>
                    {recentSearches.map(r => (
                      <button key={`rec-${r.from}-${r.to}`} type="button" className="quick-chip recent-chip" onClick={() => applyRoute(r)}>
                        {r.from} → {r.to}
                      </button>
                    ))}
                  </>
                )}
                {favorites.length > 0 && (
                  <>
                    <span className="quick-label"><Star size={11} style={{ verticalAlign: "middle" }} /> {tCopy.favorites}</span>
                    {favorites.map(r => (
                      <button key={`fav-${r.from}-${r.to}`} type="button" className="quick-chip fav-chip" onClick={() => applyRoute(r)}>
                        {r.from} → {r.to}
                      </button>
                    ))}
                  </>
                )}
                <span className="quick-label">{tCopy.popular}</span>
                {QUICK_ROUTES.map(r => (
                  <button key={`${r.from}-${r.to}`} type="button" className="quick-chip" onClick={() => applyRoute(r)}>
                    {r.from} → {r.to}
                  </button>
                ))}
                {(from || to || classFilter !== "ALL") && (
                  <button type="button" className="quick-clear" onClick={clearSearch}>{tCopy.showAll}</button>
                )}
              </div>
            </section>

            <section className="results-section">
              <div className="section-heading">
                <div>
                  <div className="section-kicker">{tCopy.resultsKicker}</div>
                  <h2>{from || to ? `${from || "Any"} → ${to || "Any"}` : tCopy.allRoutes}</h2>
                </div>
                <div className="results-controls">
                  <div className="control-group">
                    <Search size={13} />
                    <input
                      value={nameQuery}
                      onChange={e => setNameQuery(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter") searchTrains(null, { nameQuery: e.target.value }); }}
                      placeholder="Train # or name"
                      style={{ border: 0, outline: 0, background: "transparent", width: 120, fontSize: 11, color: "inherit" }}
                    />
                  </div>
                  <div className="control-group">
                    <Filter size={14} />
                    <select value={classFilter} onChange={e => { setClassFilter(e.target.value); searchTrains(null, { classFilter: e.target.value }); }}>
                      <option value="ALL">All Classes</option>
                      <option value="1A">1A</option><option value="2A">2A</option><option value="3A">3A</option>
                      <option value="SL">SL</option><option value="EC">EC</option><option value="CC">CC</option><option value="2S">2S</option>
                    </select>
                  </div>
                  <div className="control-group">
                    <SlidersHorizontal size={14} />
                    <select value={sortBy} onChange={e => { setSortBy(e.target.value); searchTrains(null, { sortBy: e.target.value }); }}>
                      <option value="departure">Sort: Departure</option>
                      <option value="duration">Sort: Fastest</option>
                      <option value="fare">Sort: Lowest Fare</option>
                    </select>
                  </div>
                  <span className="result-count tnum">
                    {trains.length} of {totalMatched.toLocaleString("en-IN")} trains
                  </span>
                </div>
              </div>

              <div className="category-pill-strip">
                {TRAIN_CATEGORIES.map(cat => (
                  <button
                    key={cat}
                    type="button"
                    className={`pill-btn ${typeFilter === cat ? "active" : ""}`}
                    onClick={() => {
                      setTypeFilter(cat);
                      searchTrains(null, { typeFilter: cat });
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {insights && !loading && (
                <div className="insights-strip">
                  <button type="button" className="insight-pill" onClick={() => { setSortBy("duration"); searchTrains(null, { sortBy: "duration" }); }}>
                    <Zap size={13} /> Fastest: <strong>#{insights.fastestNumber}</strong> ({insights.fastestDuration})
                  </button>
                  <button type="button" className="insight-pill" onClick={() => { setSortBy("fare"); searchTrains(null, { sortBy: "fare" }); }}>
                    <TrendingDown size={13} /> Lowest: <strong>#{insights.cheapestNumber}</strong> ({money(insights.cheapestFare)})
                  </button>
                  <div className="insight-pill static">
                    <Clock3 size={13} /> Avg duration: <strong>{insights.avgDuration}</strong>
                  </div>
                </div>
              )}

              {loading && (
                <div className="train-list">
                  {[1, 2, 3].map(n => <div className="skeleton-card" key={n} />)}
                </div>
              )}

              {!loading && trains.length > 0 && (
                <div className="train-list">
                  {trains.map(t => {
                    const isChecked = compareIds.includes(t.id);
                    return (
                      <article className="train-card" key={t.id}>
                        <div className="train-card-main">
                          <div className="train-name">
                            <span className="train-icon"><TrainFront size={20} /></span>
                            <div>
                              <div className="train-title-row">
                                <strong>{t.name}</strong>
                                <span className="train-type-badge">{t.type}</span>
                                {t.isSegment && <span className="seg-badge">Intermediate stop · {t.segmentDistanceKm} km</span>}
                              </div>
                              <small>
                                <span className="tnum">#{t.number}</span> · {t.days}
                                {!t.runsOnSelectedDate && <span className="not-running-tag"> · Not on selected date</span>}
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
                            <small>{tCopy.approxFrom}</small>
                            <strong className="tnum">{money(t.fare)}</strong>
                            <span className="fare-approx-note">{tCopy.estIrctc}</span>
                            <a href={IRCTC_URL} target="_blank" rel="noopener noreferrer" className="book-btn" style={{ textDecoration: "none" }}>
                              {tCopy.bookIrctc} <ExternalLink size={13} />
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
                              <IndianRupee size={13} /> {tCopy.fareDetails}
                            </button>
                            <button type="button" className="text-action-btn" onClick={() => setRouteTrain(t)}>
                              <Route size={14} /> {tCopy.route} ({t.segmentStopsCount ?? t.stops?.length ?? 0})
                            </button>
                            <button type="button" className="text-action-btn" onClick={() => { setCoachTrain(t); setCoachOpen(true); }}>
                              <Armchair size={14} /> {tCopy.coaches}
                            </button>
                            <button type="button" className="text-action-btn" onClick={() => setLiveTrain(t)}>
                              <Radio size={14} /> {tCopy.trackLive}
                            </button>
                            <button type="button" className={`compare-toggle ${isChecked ? "active" : ""}`} onClick={() => toggleCompare(t.id)}>
                              <GitCompareArrows size={13} /> {isChecked ? "Added" : tCopy.compare}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {!loading && trains.length > 0 && hasMore && (
                <div style={{ textAlign: "center", marginTop: 18 }}>
                  <button type="button" className="outline-btn" onClick={() => searchTrains(null, { append: true })}>
                    Load more trains ({trains.length} / {totalMatched.toLocaleString("en-IN")})
                  </button>
                </div>
              )}

              {!loading && connecting.length > 0 && (
                <div className="connecting-section">
                  <h3><Route size={17} /> {tCopy.connectingTitle} — No direct train found</h3>
                  <div className="connecting-grid">
                    {connecting.map((c, idx) => (
                      <div className="conn-card" key={idx}>
                        <div className="conn-head">
                          <strong>Via {c.viaStation} ({c.viaCode})</strong>
                          <span className="tnum">Total {money(c.combinedMinFare)} · {c.totalDistanceKm} km</span>
                        </div>
                        <div className="conn-leg">
                          <span className="tnum"><strong>#{c.leg1.number}</strong> {c.leg1.from} ({c.leg1.departure}) <ArrowRight size={11} /> {c.leg1.to} ({c.leg1.arrival})</span>
                          <small className="tnum">{money(c.leg1.minFare)}</small>
                        </div>
                        <div className="conn-leg">
                          <span className="tnum"><strong>#{c.leg2.number}</strong> {c.leg2.from} ({c.leg2.departure}) <ArrowRight size={11} /> {c.leg2.to} ({c.leg2.arrival})</span>
                          <small className="tnum">{money(c.leg2.minFare)}</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="subtle-note" style={{ marginTop: 14 }}>{tCopy.disclaimer}</p>
            </section>
          </>
        )}

        {activeTab === "live" && (
          <LiveStatusView
            trains={allTrains.length ? allTrains : trains}
            defaultDate={date}
            initialTrainId={trackTrainId}
            theme={theme}
            onTrackChange={id => { setTrackTrainId(id); syncUrl("live", from, to, date, id); }}
            onOpenStation={openStationBoard}
          />
        )}

        {activeTab === "station" && (
          <StationBoardView
            initialCode={stationBoardCode}
            theme={theme}
            onTrackTrain={num => { setTrackTrainId(String(num)); setActiveTab("live"); syncUrl("live", from, to, date, String(num)); }}
            onJumpRoute={(f, t) => { applyRoute({ from: f, to: t }); }}
          />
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

      {compareTrains.length > 0 && activeTab === "search" && (
        <div className="compare-bar no-print">
          <span><strong>{compareTrains.length}/3</strong> selected: {compareTrains.map(t => `#${t.number}`).join(", ")}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="outline-btn" onClick={() => setCompareIds([])}>Clear</button>
            <button className="primary-btn" onClick={() => setCompareOpen(true)} disabled={compareTrains.length < 2}>
              <GitCompareArrows size={14} /> Compare ({compareTrains.length})
            </button>
          </div>
        </div>
      )}

      <footer className="no-print">
        <a className="brand footer-brand" href="#top" onClick={e => { e.preventDefault(); setActiveTab("search"); }}>
          <span className="brand-icon"><TrainFront size={18} /></span>
          <span>Rail<span className="brand-accent">Mitra</span><small>{tCopy.brandSub}</small></span>
        </a>
        <span>{tCopy.footerNote}</span>
      </footer>

      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} />}
      {fareTarget && <FareModal train={fareTarget.train} classCode={fareTarget.classCode} onClose={() => setFareTarget(null)} />}
      {routeTrain && <RouteModal train={routeTrain} onClose={() => setRouteTrain(null)} onOpenStation={openStationBoard} />}
      {liveTrain && <LiveStatusModal train={liveTrain} date={date} theme={theme} onClose={() => setLiveTrain(null)} />}
      {coachOpen && <CoachGuideModal train={coachTrain} onClose={() => setCoachOpen(false)} />}
      {compareOpen && <CompareModal trains={compareTrains} onClose={() => setCompareOpen(false)} />}
      {cmdOpen && (
        <CommandPalette
          trains={allTrains.length ? allTrains : trains}
          stations={stations}
          theme={theme}
          onClose={() => setCmdOpen(false)}
          onToggleTheme={() => setTheme(th => (th === "dark" ? "light" : "dark"))}
          onOpenTab={tab => setActiveTab(tab)}
          onOpenCoachGuide={() => { setCoachTrain(null); setCoachOpen(true); }}
          onSelectStation={st => { setFrom(st); setTo(""); setActiveTab("search"); searchTrains(null, { from: st, to: "" }); }}
          onSelectTrainTrack={tr => { setTrackTrainId(String(tr.id)); setActiveTab("live"); syncUrl("live", from, to, date, String(tr.id)); }}
        />
      )}

      {chatOpen && (
        <div className="chat-backdrop no-print" onClick={() => setChatOpen(false)}>
          <section className="chat-panel" onClick={e => e.stopPropagation()}>
            <div className="chat-header">
              <div className="chat-avatar"><MessageSquare size={18} /></div>
              <div><strong>RailMitra Assistant</strong><small><span className="live-dot"></span> Online</small></div>
              <button onClick={() => setChatOpen(false)} className="close-chat" aria-label="Close chat"><X /></button>
            </div>
            <div className="chat-messages">
              {messages.map((m, i) => (
                <div className={`message ${m.role}`} key={i} style={{ whiteSpace: "pre-line" }}>{m.text}</div>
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
            <div className="chat-footnote">Approx. IRCTC base fares · Book official tickets on irctc.co.in.</div>
          </section>
        </div>
      )}
    </div>
  );
}
