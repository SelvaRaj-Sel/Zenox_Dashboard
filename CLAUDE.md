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
- Tests use Node's built-in runner (no test script): `node --test tests/*.test.mjs` (a bare `tests/` dir path fails on Node 24) — single file: `node --test tests/plantLocation.test.mjs`; single test: add `--test-name-pattern="<name>"`.

## Configuration

Copy `.env.example` → `.env` in each project.
- Backend requires `DB_HOST`, `DB_USER`, `DB_NAME`, `DB_PASSWORD` (`src/db.js` throws at import time otherwise) and `MQTT_BROKER_URL` (no default; `initMqttBridge` will crash if unset). Server binds to `127.0.0.1` only. Startup aborts if `SELECT 1` fails against MySQL.
- Port mismatch to watch for: server code defaults to `5050`, but `.env.example` and the frontend defaults (`VITE_API_URL`, `VITE_SOCKET_URL`) use `5000`.
- `FRONTEND_ORIGIN` controls CORS for both Express and Socket.IO.
- Frontend: `VITE_API_URL` (REST base incl. `/api`), `VITE_SOCKET_URL`, `VITE_MAP_DEFAULT_LAT/LNG/ZOOM`; optional `VITE_GEOCODING_URL` (place search, default Photon/komoot).

## Database

Schema + current data: `BC/db/zenox-tidb.sql` (MySQL 8 / TiDB compatible; no migration tooling). For TiDB Cloud set `DB_SSL=true` (and optionally `DB_SSL_CA`), port 4000. `BC/src/models/Plant.js` assumes a MySQL table `Plants` with PascalCase columns `Id, Name, Code, Location, Latitude, Longitude, MqttTopic, CreatedAt` (`MqttTopic VARCHAR(200) NULL` with unique index `UX_Plants_MqttTopic`, added by hand); the model aliases them to camelCase and collapses lat/lng into `coords: [lat, lng] | null`. The API contract everywhere uses `coords` as a two-element array.

## Architecture: data flow

**REST (plant CRUD):** `FR/src/api/Plants.js` → `/api/plants` (`BC/src/routes/plants.js`, validation lives in the router) → `PlantModel`. `App.jsx` owns the `plants` array and passes CRUD handlers down; view switching is a `currentView` state persisted in `sessionStorage` (no router). After successful writes the backend emits `plant:created|updated|deleted` over Socket.IO.

**Live telemetry (MQTT → Socket.IO):** `BC/src/services/mqttBridge.js` subscribes to `MQTT_BASE_TOPIC` (default `#`) and for every message:
1. Builds `data = { rawJson: parsed, receivedAt }` (or `{ raw, receivedAt }` when not JSON). Nothing else of the payload is sent; there is no raw-message stream.
2. Matches the topic/payload against DB plants (cached 5s) with `findBestPlantMatches` (`plantTopicMatch.js`). A plant whose saved `mqttTopic` equals the topic exactly wins outright, and plants with a saved topic never receive any other topic. Plants without one fall back to scoring: each plant gets a score (name+code topic like `zenox01` > exact name > exact code > topic segment > payload name/code > name substring) and **only the top-scoring plant(s) receive the message**. Plant codes are not unique (several plants use `01`), so codes are never substring-matched. On match it queues `fleet:telemetry_update` `{ plantId, topic, data }`.
3. Unmatched fallback: topics shaped `zenox/plants/<identifier>/<eventType>` (or payloads with `code`/`plantCode`/`id`) queue `fleet:telemetry_update` with only an `identifier`.
4. Bandwidth throttle: only the latest update per plant is kept and flushed every `FLUSH_MS` (2 s); a plant's first message or any change in its `Alarm Shutdown` / `Alarm warning` values is emitted at once. New sockets get `mqtt:status` plus `fleet:snapshot` (array of every plant's latest update).

**Frontend consumption:** `FR/src/hooks/useLiveTelemetry.js` holds a singleton socket (`getSocket`), `extractPlcTags`, and `useFleetSocket` (handles `fleet:telemetry_update` and `fleet:snapshot`). `hooks/useLivePlants.js` (called once in `App.jsx`, result passed as `plants` to both `Dashboard` and `AllPlants`) is the single source of per-plant live data: it stores fleet updates keyed by plant id (never by code), runs the 30s watchdog (`MQTT_TIMEOUT_MS`) for online/warning/fault/offline status (16-bit registers decoded to names by `utils/alarmWarningBits.js`, bit 0 = 1st name: any set bit in `Alarm Shutdown` → fault, names from `FAULT_BIT_TAGS` exposed as `plant.activeFaults`; any set bit in `Alarm warning` → warning, names from `WARNING_BIT_TAGS` exposed as `plant.activeWarnings`; the raw `Alarm warning` value still shows in DetailCard's Live Data list), and passes the computed `plant.telemetry` to `DetailCard` (which has no socket listeners of its own). The matcher exists as two identical files, `FR/src/utils/plantTopicMatch.js` and `BC/src/services/plantTopicMatch.js` — change both together; tests are in `FR/tests/plantTopicMatch.test.mjs`. `extractPlcTags` decodes gateway payloads of the form `{ d: { tag: [..] }, ts }` (or `tags`), including 8-bit ASCII byte arrays and 16-bit Modbus register ASCII.

**Location picking:** `components/LocationPicker.jsx` (Leaflet) + `utils/plantLocation.js`. The form has separate City / District / State inputs (joined into the single `location` string with `joinPlantLocation`, split back with `splitPlantLocation`); the map pin only sets `coords` and never fills the address. The pin search box accepts a place name (Photon) or "lat, lng" (`parseCoordinates`). `normalizeMapPoint` wraps longitudes from map clicks into [-180, 180].
