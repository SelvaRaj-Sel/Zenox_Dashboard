# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Zenox is an industrial IoT plant-monitoring dashboard. Two independent npm projects (no root package.json, no monorepo tooling):

- `BC/` — backend: Express 5 + MySQL (`mysql2`) + Socket.IO, plus an MQTT client that bridges a PLC gateway broker to the browser.
- `FR/` — frontend: React 19 + Vite + Tailwind v4 (via `@tailwindcss/vite`; `tailwind.config.js` is empty) + Leaflet maps.

Both are ESM (`"type": "module"`). Plain JavaScript, no TypeScript.

## Commands

Backend (run in `BC/`):
- `npm run dev` — `node --watch src/server.js`
- `npm start`
- `node src/simulate-gateway.js` — publishes one sample telemetry + one alarm message to the public `broker.emqx.io` under `zenox/plants/<code>/<event>`. Only useful if the backend's `MQTT_BROKER_URL`/`MQTT_BASE_TOPIC` point at that broker.

Frontend (run in `FR/`):
- `npm run dev` / `npm run build` / `npm run preview`
- `npm run lint` — oxlint (`.oxlintrc.json`)
- Tests use Node's built-in runner (no test script): `node --test tests/*.test.mjs` (a bare `tests/` dir path fails on Node 24) — single file: `node --test tests/reverseGeocode.test.mjs`; single test: add `--test-name-pattern="<name>"`.

## Configuration

Copy `.env.example` → `.env` in each project.
- Backend requires `DB_HOST`, `DB_USER`, `DB_NAME`, `DB_PASSWORD` (`src/db.js` throws at import time otherwise) and `MQTT_BROKER_URL` (no default; `initMqttBridge` will crash if unset). Server binds to `127.0.0.1` only. Startup aborts if `SELECT 1` fails against MySQL.
- Port mismatch to watch for: server code defaults to `5050`, but `.env.example` and the frontend defaults (`VITE_API_URL`, `VITE_SOCKET_URL`) use `5000`.
- `FRONTEND_ORIGIN` controls CORS for both Express and Socket.IO.
- Frontend: `VITE_API_URL` (REST base incl. `/api`), `VITE_SOCKET_URL`, `VITE_MAP_DEFAULT_LAT/LNG/ZOOM`; optional `VITE_GEOCODING_URL` / `VITE_REVERSE_GEOCODING_URL` (default Photon/komoot).

## Database

Schema + current data: `BC/db/zenox-tidb.sql` (MySQL 8 / TiDB compatible; no migration tooling). For TiDB Cloud set `DB_SSL=true` (and optionally `DB_SSL_CA`), port 4000. `BC/src/models/Plant.js` assumes a MySQL table `Plants` with PascalCase columns `Id, Name, Code, Location, Latitude, Longitude, MqttTopic, CreatedAt` (`MqttTopic VARCHAR(200) NULL` with unique index `UX_Plants_MqttTopic`, added by hand); the model aliases them to camelCase and collapses lat/lng into `coords: [lat, lng] | null`. The API contract everywhere uses `coords` as a two-element array. `mongoose` is installed but unused.

## Architecture: data flow

**REST (plant CRUD):** `FR/src/api/Plants.js` → `/api/plants` (`BC/src/routes/plants.js`, validation lives in the router) → `PlantModel`. `App.jsx` owns the `plants` array and passes CRUD handlers down; view switching is a `currentView` state persisted in `sessionStorage` (no router, despite `react-router` being installed). After successful writes the backend emits `plant:created|updated|deleted` over Socket.IO.

**Live telemetry (MQTT → Socket.IO):** `BC/src/services/mqttBridge.js` subscribes to `MQTT_BASE_TOPIC` (default `#`) and for every message:
1. Emits `mqtt:raw` (`{id, topic, raw, parsed, receivedAt}`) and keeps a 50-message ring buffer sent as `mqtt:history` (plus `mqtt:status`) to each new socket.
2. Matches the topic/payload against DB plants (cached 5s) with `findBestPlantMatches` (`plantTopicMatch.js`). A plant whose saved `mqttTopic` equals the topic exactly wins outright, and plants with a saved topic never receive any other topic. Plants without one fall back to scoring: each plant gets a score (name+code topic like `zenox01` > exact name > exact code > topic segment > payload name/code > name substring) and **only the top-scoring plant(s) receive the message**. Plant codes are not unique (several plants use `01`), so codes are never substring-matched. On match it emits `telemetry:plant:<id>`, `telemetry:<code>`, `fleet:telemetry_update`, and `fleet:alarm` when `status === 'fault'` or the topic contains `alarm`.
3. Unmatched fallback: topics shaped `zenox/plants/<identifier>/<eventType>` emit `plant:<identifier>:<eventType>` and `telemetry:<identifier>`.

Clients can also publish back via the `mqtt:publish` socket event (ack callback returns `{ok, error?}`).

**Frontend consumption:** `FR/src/hooks/useLiveTelemetry.js` holds a singleton socket (`getSocket`) and the hooks `useFleetSocket`, `useRawMqttStream`, `publishMqttMessage`. `hooks/useLivePlants.js` (called once in `App.jsx`, result passed as `plants` to both `Dashboard` and `AllPlants`) is the single source of per-plant live data: it assigns `mqtt:raw`/`mqtt:history` messages to plants with the same matcher, stores fleet updates keyed by plant id (never by code), runs the 30s watchdog (`MQTT_TIMEOUT_MS`) for online/fault status, and passes the computed `plant.telemetry` to `DetailCard` (which has no socket listeners of its own). The matcher exists as two identical files, `FR/src/utils/plantTopicMatch.js` and `BC/src/services/plantTopicMatch.js` — change both together; tests are in `FR/tests/plantTopicMatch.test.mjs`. `extractPlcTags` decodes gateway payloads of the form `{ d: { tag: [..] }, ts }` (or `tags`), including 8-bit ASCII byte arrays and 16-bit Modbus register ASCII. `mapJsonToTelemetry` normalizes field aliases (`kw/mw→power`, `volt/v→voltage`, etc.) and appends units.

**Location picking:** `components/LocationPicker.jsx` (Leaflet) + `utils/plantLocation.js`. The form has separate City / District / State inputs (joined into the single `location` string with `joinPlantLocation`, split back with `splitPlantLocation`); the map pin only sets `coords` and never fills the address. The pin search box accepts a place name (Photon) or "lat, lng" (`parseCoordinates`). `api/reverseGeocode.js` is no longer used by the picker but is kept with its tests. `reverseGeocode` accepts `{ endpoint, timeoutMs, signal }` so it can be tested against a local HTTP server; `normalizeMapPoint` wraps longitudes from map clicks into [-180, 180].
