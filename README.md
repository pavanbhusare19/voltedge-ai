# VoltEdge AI — Edge-Based AI Smart EV Charging Station Optimizer

Full-stack EV Charging Management SaaS platform built from the VoltEdge AI design system (`#0A1325` Dark Navy, `#0066FF` Electric Blue, `#10B981` Emerald Green, `#8B5CF6` AI Purple, `#06B6D4` Energy Cyan, `#F59E0B` Revenue Orange) with persistent SQLite storage, Edge-AI load optimization, and ESP32/MQTT/ThingsBoard telemetry support.

## Project Structure

```
├── design/                     # Reference Google Stitch HTML & design prompt
├── src/                        # React + Vite + Tailwind CSS + Chart.js frontend
│   ├── api/                    # Typed REST API client
│   ├── components/             # Landing Page & 12 Operator Console modules
│   ├── data/                   # Fallback/seed constants
│   └── types/                  # Shared TypeScript interfaces
├── server.ts                   # Integrated Express + Vite + SQLite server (Port 3000)
├── server/                     # Node SQLite schema & Edge-AI optimization engine
├── backend/                    # Python Flask + NumPy/Pandas/Scikit-learn API
│   ├── app.py                  # Flask REST server
│   ├── ai_engine.py            # Scikit-learn demand prediction & peak-shaving
│   ├── database.py             # SQLite schema & connection helper
│   └── requirements.txt        # Python dependencies
├── iot/esp32_charger_node/     # ESP32 C++ MQTT + ThingsBoard firmware (PlatformIO)
└── database/voltedge.db        # SQLite database (auto-initialized on startup)
```

## Application Modules

1. **Overview Dashboard** — Network KPIs, Chart.js Revenue & Energy/AI Forecast charts, AI optimization banner, live charging controls, and recent transactions.
2. **Charging Station Management** — Hub capacity, region filters, and full station CRUD.
3. **Charger Management** — OCPP & ESP32-MQTT inventory, search/status filters, relay controls, sensor diagnostics, and session history.
4. **Live Charging Sessions** — Active session launcher, duration/kWh tracking, and session completion with automatic invoice creation.
5. **AI Load Optimization** — Demand forecasting, transformer headroom slider, peak-hour shaving, and anomaly detection.
6. **Energy Analytics** — Time-series comparison of Simulated Telemetry vs. AI Forecast vs. AI Optimized Target.
7. **Customer Management** — Driver & corporate fleet accounts, wallet balances, and CRUD operations.
8. **Tariffs & Pricing** — Time-of-use $/kWh rules and peak/off-peak schedules.
9. **Payments & Transactions** — Settled invoices, manual entry, and CSV export.
10. **IoT Device Monitoring** — ESP32-MQTT & OCPP 2.0.1 node health, RSSI, latency, and simulated heartbeat injection.
11. **Reports & Analytics** — Executive KPI rollups and CSV download.
12. **Settings** — MQTT/ThingsBoard endpoints, transformer cap, and telemetry mode configuration.

## Local Installation & Running

### Integrated Full-Stack App (Port 3000)
```bash
npm install
npm run dev
```
This initializes `database/voltedge.db` automatically and serves both the React frontend and `/api/*` REST endpoints on `http://localhost:3000`.

### Python Flask + Scikit-learn Backend (Optional Standalone API)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

### ESP32 IoT Firmware
Open `iot/esp32_charger_node` in PlatformIO, update `WIFI_SSID`, `WIFI_PASS`, `MQTT_HOST`, and `THINGSBOARD_TOKEN`, then flash to your ESP32 board. When physical hardware is absent, the backend runs a built-in MQTT/OCPP telemetry simulator clearly labeled as **Simulated** across all screens.

## Production Build & Deployment

VoltEdge AI includes production configuration for **Render** (`render.yaml` with persistent SQLite disk + Python Flask AI service) and **Vercel** (`vercel.json`):

```bash
npm run build
NODE_ENV=production npm start
```

Create an atomic SQLite hot backup snapshot at any time:
```bash
npm run db:backup
```

See [`DEPLOYMENT.md`](./DEPLOYMENT.md) for complete Render + Vercel setup instructions, environment variables, CORS configuration, operator authentication, and backup/restore commands.

