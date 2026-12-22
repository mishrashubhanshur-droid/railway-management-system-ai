# RailMitra — Railway Fares, Schedules & Live Tracker

A clean, full-stack Indian Railways fare explorer, timetable viewer, and **Where Is My Train**-style live tracker built with React, Vite, Express, and SQLite.

**Live Site:** https://railmitraxyz.vercel.app

## Features
- **Train Search & IRCTC-Aligned Fares:** Search 12 major Indian Railways routes across 41 stations with station autocomplete, class filter (`1A`, `2A`, `3A`, `SL`, `EC`, `CC`, `2S`), sorting (Departure / Fastest / Lowest Fare), and clear **`~₹` approx.** base fare badges.
- **Fare Breakdown Modal:** View adult base fare, child estimate (50%), Tatkal estimate (N/A for `1A`), catering info, and a direct **`Book on IRCTC`** link (`https://www.irctc.co.in/nget/train-search`).
- **Where Is My Train Tracker:** Vertical and horizontal animated live track view with station codes, platforms, distance left, timetable segment speed (`km/h`), remaining time, **Live Clock** mode, and silky 60fps **Route Playback** slider.
- **Route & Schedule Timeline:** Full stop-by-stop arrival, departure, halt duration, platform, day, and distance table.
- **Overview Dashboard & Admin Train CRUD:** Average fare by class and trains-by-category charts, salted `scrypt` authentication (first registered account gets Admin privileges), live SQLite train management, and an interactive **API Explorer**.
- **Built-in Assistant:** Query fares, routes, cheapest/fastest trains, and train numbers in English or Hinglish.

## Tech Stack
- **Frontend:** React 18, Vite 6, Lucide Icons
- **Backend:** Node.js, Express 4, SQLite (`better-sqlite3`, WAL mode)
- **Auth:** Built-in `crypto.scrypt` password hashing + HMAC-SHA256 signed bearer tokens
- **Deployment:** Vercel (`services` architecture for Vite frontend + Express backend)

## Local Setup
```bash
npm run install:all
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000`

## Environment Variables (Optional)
Copy `backend/.env.example` to `backend/.env`:
- `AUTH_SECRET` — Secret key for signing login tokens (recommended in production)
- `ADMIN_EMAIL` — Email to automatically grant Admin role on registration
- `RAPIDAPI_KEY` / `RAPIDAPI_HOST` — Optional external live railway API
- `GEMINI_API_KEY` or `OPENAI_API_KEY` — Optional LLM provider for the assistant

## Disclaimer
Ticket prices displayed are approximate Indian Railways (IRCTC) base fares. Exact live fares may vary by journey date, dynamic flexi-fare pricing, catering choices, and GST. RailMitra is not affiliated with IRCTC and does not issue tickets — use official [irctc.co.in](https://www.irctc.co.in/nget/train-search) for actual bookings.
