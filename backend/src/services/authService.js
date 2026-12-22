import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import db from "../db.js";

const SECRET = process.env.AUTH_SECRET || randomBytes(32).toString("hex");
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored || "").split(":");
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

export function signToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      exp: Date.now() + TOKEN_TTL_MS,
    })
  ).toString("base64url");
  const sig = createHmac("sha256", SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = createHmac("sha256", SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.exp || Date.now() > data.exp) return null;
    const user = db.prepare("SELECT id, name, email, role, created_at FROM users WHERE id = ?").get(data.sub);
    return user || null;
  } catch {
    return null;
  }
}

export function extractBearer(req) {
  const auth = String(req.headers.authorization || "");
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  return null;
}

export function attachUser(req, _res, next) {
  const token = extractBearer(req);
  req.user = token ? verifyToken(token) : null;
  next();
}

export function requireAuth(req, res, next) {
  const user = req.user || verifyToken(extractBearer(req));
  if (!user) {
    return res.status(401).json({ success: false, message: "Authentication required. Please sign in." });
  }
  req.user = user;
  next();
}

export function requireAdmin(req, res, next) {
  const user = req.user || verifyToken(extractBearer(req));
  if (!user) {
    return res.status(401).json({ success: false, message: "Admin sign-in required." });
  }
  if (user.role !== "admin") {
    return res.status(403).json({ success: false, message: "Admin privileges required for this action." });
  }
  req.user = user;
  next();
}
