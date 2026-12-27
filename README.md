# BattiGayi ⚡

**Real-Time Crowdsourced Power Outage & JPDCL Accountability Map for Jammu**

🌐 **Live App:** https://battigayi.vercel.app/  
🎭 **Stage Demo Mode:** https://battigayi.vercel.app/?demo=true  
📦 **Repository:** https://github.com/abhinavm945/BattiGayi

---

## Overview

**BattiGayi** closes the accountability gap between Jammu residents and JPDCL sub-divisions during power cuts. Citizens report outages in one tap using live GPS, watch a real-time 60-minute escalation clock, and receive official restoration updates (ETR) without officials needing to install an app or log in.

---

## Core Modules & Features

### 1. Live Jammu Thermal Map & GPS Crowd Reporting
- **15 Pre-Seeded Jammu Localities & Sub-Divisions:** Gandhi Nagar, Channi Himmat, Talab Tillo, Janipur, Sainik Colony, Trikuta Nagar, Nanak Nagar, Satwari, Shastri Nagar, Roop Nagar, Muthi, Bakshi Nagar, Bahu Fort / Gujjar Nagar, Subhash Nagar, and Jagti / Nagrota.
- **Strict GPS Verification:** Outage reports (`Light Gayi ⚡`) require live browser GPS within Jammu—preventing remote fake reports.
- **150m Localized vs. Area-Wide Quorum:**
  - `1–4` GPS reports render as **150m localized dashed circles** (single transformer / 2–3 houses).
  - `5+` unique GPS reports in the same area flip the entire locality to **Red (`OUTAGE`)** with a glowing thermal hotspot.
- **Quick Restoration:** Tapping `Light Aa Gayi ✅` works immediately even if power returns within minutes.

### 2. 1-Hour Auto-Escalation Engine
- **1st-Report Clock:** The 60-minute accountability timer starts from the **very first citizen's report**.
- **Live UI Countdown:** Each active locality card displays an `MM:SS` countdown timer and progress bar to JPDCL escalation.
- **Automatic Alerting:** Once an outage crosses 60 minutes, the backend generates a single-use `action_token`, flips the zone to **Pulsing Dark Red (`ESCALATED`)**, and sends an HTML email via **Resend** (plus optional Telegram/webhook alerts).

### 3. Zero-Friction Official Reply (Magic Links)
Clicking any button in the escalation email opens `/official/respond?token=<uuid>&action=<type>` with zero login required:
- **Fault Detected – Team Dispatched** → Flips map to **Blue (`DISPATCHED`)**
- **Report Shutdown / Add ETR** → Sets reason + Expected Restoration Time, flipping map to **Amber (`SHUTDOWN`)** with a live ETR countdown
- **Power Restored** → Closes incident, logs downtime, and flips map back to **Green (`NORMAL`)**

### 4. AI JPDCL Shutdown Notice Parser
- Paste raw WhatsApp/newspaper shutdown text (or choose from 3 pre-generated templates) to extract localities, reason, and ETR via **Gemini / OpenAI** (with deterministic fallback) and auto-pin **Amber (`SHUTDOWN`)** zones.

### 5. Real-Time Extras
- **Live Weather & Trip-Risk Overlay:** Open-Meteo Jammu weather feed with full-screen animated rain/snow cues and feeder-trip risk alerts.
- **Instant SSE Sync:** `/api/stream` pushes live updates across connected devices.
- **JPDCL SLA & Reliability Board:** Ranks Jammu sub-divisions by logged outage cuts, downtime minutes, and SLA score.
- **Audience QR Share & Demo Controls:** Built-in QR modal and `Demo: ON / OFF` toggle (plus `?demo=true` stage pitch bar).

---

## Tech Stack

- **Framework:** Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4
- **Map:** MapLibre GL JS (Carto Dark Matter + Esri Satellite + Thermal Heatmap)
- **Database:** SQLite (`node:sqlite`, using `/tmp/battigayi.db` on Vercel)
- **Email & Alerts:** Resend, Telegram Bot API, Custom Webhooks
- **Weather & Geocoding:** Open-Meteo, OpenStreetMap Nominatim

---

## Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000` (or `http://localhost:3000/?demo=true` for stage demo controls).

### Environment Variables

See [`.env.example`](.env.example):
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `DEMO_OFFICIAL_EMAIL`, `NEXT_PUBLIC_APP_URL`
- Optional: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ESCALATION_WEBHOOK_URL`

---

## Key API Routes

- `GET /api/map` — All Jammu localities, active incidents, localized GPS spots, and auto-escalation check
- `POST /api/report` — GPS-verified `OUTAGE` / `RESTORED` reporting with 5-report quorum
- `GET | POST /api/escalate/check` — Checks outages `>= 60` mins and dispatches magic-link alerts
- `GET | POST /api/official/respond` — Validates `action_token` and updates incident/locality status
- `POST /api/parse-notice` — Parses raw JPDCL shutdown notices into `SHUTDOWN` pins
- `GET /api/stream` — Server-Sent Events stream for real-time map sync
- `GET /api/weather` — Cached live Jammu weather & storm-risk status
- `POST /api/demo/trigger` — Powers `simulate_reports`, `fast_forward`, `official_shutdown`, `seed_demo`, and `reset`
