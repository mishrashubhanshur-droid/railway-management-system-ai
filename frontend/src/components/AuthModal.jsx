import { useState } from "react";
import { X, ShieldCheck, LogIn, UserPlus } from "lucide-react";

export default function AuthModal({ onClose, onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = mode === "login" ? { email, password } : { name, email, password };
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Authentication failed.");
      onAuthenticated(d.token, d.user, d.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-sm" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon"><ShieldCheck size={20} /></span>
            <div>
              <h3>{mode === "login" ? "Sign In" : "Create Account"}</h3>
              <p>Sign in to manage your bookings and trains</p>
            </div>
          </div>
          <button className="icon-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <div className="auth-toggle">
            <button type="button" className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); }}>
              <LogIn size={14} /> Sign In
            </button>
            <button type="button" className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); }}>
              <UserPlus size={14} /> Register
            </button>
          </div>

          {mode === "register" && (
            <div className="form-section">
              <label className="form-label" htmlFor="auth-name">Full Name</label>
              <input id="auth-name" className="text-input" value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" required />
            </div>
          )}

          <div className="form-section">
            <label className="form-label" htmlFor="auth-email">Email Address</label>
            <input id="auth-email" type="email" className="text-input" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" required />
          </div>

          <div className="form-section">
            <label className="form-label" htmlFor="auth-pass">Password</label>
            <input id="auth-pass" type="password" className="text-input" value={password} onChange={e => setPassword(e.target.value)} placeholder="Minimum 6 characters" minLength={6} required />
          </div>

          {mode === "register" && (
            <p className="subtle-note">The first registered account receives Admin access for managing routes and schedules.</p>
          )}

          {error && <div className="form-error">{error}</div>}

          <div className="modal-footer" style={{ padding: "14px 0 0", background: "transparent", borderTop: 0 }}>
            <button type="button" className="outline-btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary-btn" disabled={loading}>
              {loading ? "Please wait..." : mode === "login" ? "Sign In" : "Create Account"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
