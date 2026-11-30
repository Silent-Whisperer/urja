# UrjaFlex India

**Intelligent Industrial Energy Management, 3D Factory Digital Twin, MPERC Tariff Optimisation & Grid Resilience Platform for India's Manufacturing MSMEs.**

Built for **BUILD 2036 (11th TiE Global Summit 2026 × Hack2skill)** — anchored on the **Indore–Pithampur Industrial Cluster** (Madhya Pradesh).

---

## Architecture

```mermaid
flowchart LR
    CSV["Smart Meter CSV / Telemetry API"] --> Parser["csvMeterParser.ts"]
    Weather["Open-Meteo Live Solar (22.61°N, 75.68°E)"] --> Server["Express Server (server.ts)"]
    Parser --> Engine["Deterministic Physics & DP Optimiser (factoryModel.ts)"]
    Tariff["MPERC FY 2026-27 HV-3.1 & CEA v21.0 (mpTariff.ts)"] --> Engine
    Server --> Engine
    Engine --> Twin["3D Factory Digital Twin (Three.js)"]
    Engine --> ROI["2036 VPP Cluster & ROI Dossier (FutureGridView.tsx)"]
    Engine --> Advisor["Gemini AI Copilot + Live UI Tool Calls (/api/advisor)"]
    Advisor -->|Updates scenario & asset overrides| Twin
```

## Key Capabilities

- **Real-Data Smart Meter Ingestion:** Upload industrial smart-meter CSVs (`timestamp, meter_id, kwh_import, kw_demand, pf`) to validate anomalies and drive the 24-hour DP optimiser, power-factor billing, and 3D substation telemetry.
- **Live Indore–Pithampur Solar Feed:** Toggle between clear-sky modeling and live Open-Meteo hourly solar irradiance (`GET /api/live-solar`).
- **Verified Regulatory & Carbon Math:** MPERC FY 2026–27 HV-3.1 slabs (11/33/132/220 kV, ToD energy-only rules, 75% demand billing floor) and CEA CO₂ Baseline v21.0 (`0.710 kg CO₂/kWh`).
- **Agentic AI Energy Copilot:** Gemini-powered advisor (`POST /api/advisor`) with deterministic solver tools and live UI-mutating actions (`set_resilience_scenario`, `apply_asset_control_override`) plus 1-click CSV anomaly diagnosis.
- **2036 VPP Cluster & Unit Economics:** Scale from 1 pilot factory to a 25-MSME Virtual Power Plant cluster with CapEx, Simple Payback, 5-year ROI, India CCTS carbon credits, and printable executive dossiers.

## API Endpoints

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/health` | `GET` | Service health and Gemini API key status |
| `/api/live-solar` | `GET` | Live Open-Meteo hourly solar irradiance curve for Indore–Pithampur |
| `/api/telemetry` | `POST` | Ingest live smart-meter / edge gateway readings |
| `/api/telemetry/latest` | `GET` | Retrieve recent ingested telemetry readings |
| `/api/advisor` | `POST` | Grounded Gemini AI Energy Advisor with deterministic tool calling |

## Local Setup

1. Install dependencies:
   ```bash
   npm install --legacy-peer-deps
   ```
2. Configure environment variables in `.env`:
   ```env
   GEMINI_API_KEY=your_gemini_api_key
   PORT=3000
   ```
3. Run development server:
   ```bash
   npm run dev
   ```
4. Run type checks, tests, and production build:
   ```bash
   npm run lint
   npm test
   npm run build
   ```
