import { Router } from "express";
import db from "../db.js";
import { hashPassword, requireAuth, signToken, verifyPassword } from "../services/authService.js";

const router = Router();

router.post("/register", (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (!name || name.length > 80) {
    return res.status(400).json({ success: false, message: "Please enter a valid full name." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, message: "Please enter a valid email address." });
  }
  if (password.length < 6) {
    return res.status(400).json({ success: false, message: "Password must be at least 6 characters." });
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    return res.status(409).json({ success: false, message: "An account with this email already exists." });
  }

  const userCount = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
  const adminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const role = (adminEmail && email === adminEmail) || userCount === 0 ? "admin" : "user";

  const passwordHash = hashPassword(password);
  const result = db.prepare(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)"
  ).run(name, email, passwordHash, role);

  const user = db.prepare("SELECT id, name, email, role, created_at FROM users WHERE id = ?").get(result.lastInsertRowid);
  const token = signToken(user);

  res.status(201).json({
    success: true,
    message: role === "admin"
      ? "Account created with Admin privileges (first account)."
      : "Account created successfully.",
    token,
    user,
  });
});

router.post("/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (!email || !password) {
    return res.status(400).json({ success: false, message: "Email and password are required." });
  }

  const row = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ success: false, message: "Invalid email or password." });
  }

  const user = { id: row.id, name: row.name, email: row.email, role: row.role, created_at: row.created_at };
  const token = signToken(user);

  res.json({ success: true, message: "Signed in successfully.", token, user });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ success: true, user: req.user });
});

export default router;
