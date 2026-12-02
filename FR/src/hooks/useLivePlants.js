import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFleetSocket, useRawMqttStream } from './useLiveTelemetry';
import { findBestPlantMatches } from '../utils/plantTopicMatch';
import { findActiveFaults, findActiveWarnings } from '../utils/alarmWarningBits';

// Live status and telemetry for every plant, shared by Dashboard and All Plants.
// Called once in App.jsx so both pages show the same status and the watchdog
// keeps running when the user switches pages.

export const MQTT_TIMEOUT_MS = 30 * 1000; // 30 seconds watchdog timeout

function parseJsonSafe(text) {
  if (typeof text !== 'string') return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

// Reads the alarms from a gateway payload such as
// { d: { "Alarm Shutdown": [0], "Alarm warning": [5], ... } }.
// Returns { faults, warnings } (see utils/alarmWarningBits.js):
// - faults: names of the set bits in "Alarm Shutdown"
// - warnings: names of the set bits in "Alarm warning"
function getAlarmState(rawJson) {
  const state = { faults: [], warnings: [] };
  if (!rawJson || typeof rawJson !== 'object') return state;
  const source =
    rawJson.d && typeof rawJson.d === 'object' && !Array.isArray(rawJson.d)
      ? rawJson.d
      : rawJson.tags && typeof rawJson.tags === 'object' && !Array.isArray(rawJson.tags)
      ? rawJson.tags
      : rawJson;

  state.faults = findActiveFaults(source);
  state.warnings = findActiveWarnings(source);
  return state;
}

/**
 * Returns `plants` with live fields added to each plant:
 * status ('online' | 'warning' | 'fault' | 'offline'), faultReason, lastSeenText, telemetry.
 */
export function useLivePlants(plants) {
  const [livePlantTelemetryMap, setLivePlantTelemetryMap] = useState({});
  const [monitoringStartedAt] = useState(() => Date.now());
  const [nowMs, setNowMs] = useState(() => Date.now());

  // 1-second tick for the MQTT watchdog timer
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Raw MQTT stream & history, matched to plants by saved topic (or name/code)
  const { messages: rawMqttMessages } = useRawMqttStream(60);

  // Fleet-wide live updates already matched by the backend
  useFleetSocket(
    useCallback((payload) => {
      if (payload?.data) {
        setLivePlantTelemetryMap((prev) => {
          const next = { ...prev };
          // Matched by the backend -> store under the plant id only (codes are not unique).
          if (payload.plantId) next[`id:${payload.plantId}`] = payload.data;
          // Unmatched fallback topics (zenox/plants/<identifier>/...) carry only an identifier.
          else if (payload.identifier) next[`ident:${payload.identifier}`] = payload.data;
          return next;
        });
      }
    }, [])
  );

  const baseList = useMemo(() => plants || [], [plants]);

  // Latest raw message per plant id. Each message is assigned only to its
  // best-matching plant(s), so plants sharing a code don't swap data.
  const latestRawByPlantId = useMemo(() => {
    const byId = new Map();
    for (const msg of rawMqttMessages) {
      // rawMqttMessages is newest-first, so the first hit per plant is the latest
      for (const plant of findBestPlantMatches(msg.topic, msg.parsed, baseList)) {
        if (!byId.has(plant.id)) byId.set(plant.id, msg);
      }
    }
    return byId;
  }, [rawMqttMessages, baseList]);

  return useMemo(() => {
    return baseList.map((plant) => {
      const latestRawMatch = latestRawByPlantId.get(plant.id);

      const socketLiveData =
        livePlantTelemetryMap[`id:${plant.id}`] ||
        (plant.code ? livePlantTelemetryMap[`ident:${plant.code}`] : undefined);

      // Pick whichever is newer between socketLiveData and latestRawMatch
      const liveData =
        latestRawMatch && (!socketLiveData?.receivedAt || latestRawMatch.receivedAt >= socketLiveData.receivedAt)
          ? {
              ...(latestRawMatch.parsed && typeof latestRawMatch.parsed === 'object' ? latestRawMatch.parsed : {}),
              rawJson: latestRawMatch.parsed,
              receivedAt: latestRawMatch.receivedAt,
            }
          : socketLiveData
          ? { ...socketLiveData, rawJson: socketLiveData.rawJson ?? parseJsonSafe(socketLiveData.raw) }
          : null;

      const lastSeenAt = liveData?.receivedAt || null;
      const elapsedSinceData = lastSeenAt ? nowMs - lastSeenAt : null;
      const elapsedSinceStart = nowMs - monitoringStartedAt;

      // Status rules:
      // - No data within MQTT_TIMEOUT_MS (communication lost / never received) -> 'offline'
      // - Fresh data with any "Alarm Shutdown" bit set                             -> 'fault'
      // - Fresh data with any "Alarm warning" bit set (utils/alarmWarningBits.js) -> 'warning'
      // - Fresh data, no alarms                                                   -> 'online'
      let currentStatus = 'offline';
      let faultReason = null;
      let activeWarnings = [];
      let activeFaults = [];
      let lastSeenText = 'Waiting for data...';

      if (lastSeenAt !== null) {
        const secsAgo = Math.max(0, Math.floor(elapsedSinceData / 1000));
        lastSeenText = secsAgo < 5 ? 'Just now' : `${secsAgo}s ago`;

        const alarms = getAlarmState(liveData?.rawJson);
        const warningText = alarms.warnings.length ? `Warnings: ${alarms.warnings.join(', ')}` : '';
        const faultText = alarms.faults.length ? `Faults: ${alarms.faults.join(', ')}` : '';

        if (elapsedSinceData > MQTT_TIMEOUT_MS) {
          currentStatus = 'offline';
          faultReason = `Communication lost: no MQTT data for ${secsAgo}s`;
        } else if (alarms.faults.length) {
          currentStatus = 'fault';
          activeFaults = alarms.faults;
          activeWarnings = alarms.warnings;
          faultReason = [faultText, warningText].filter(Boolean).join(' | ');
        } else if (liveData?.status === 'fault') {
          currentStatus = 'fault';
          activeWarnings = alarms.warnings;
          faultReason = liveData.alarm || 'PLC reported fault status';
        } else if (alarms.warnings.length) {
          currentStatus = 'warning';
          activeWarnings = alarms.warnings;
          faultReason = warningText;
        } else {
          currentStatus = 'online';
        }
      } else if (elapsedSinceStart >= MQTT_TIMEOUT_MS) {
        currentStatus = 'offline';
        lastSeenText = 'No data';
        faultReason = 'Communication lost: no MQTT data received.';
      } else {
        const remaining = Math.max(0, Math.ceil((MQTT_TIMEOUT_MS - elapsedSinceStart) / 1000));
        lastSeenText = `Waiting (${remaining}s)`;
        currentStatus = 'offline';
      }

      return {
        ...plant,
        status: currentStatus,
        faultReason,
        activeWarnings, // names of the set "Alarm warning" bits
        activeFaults, // names of the set "Alarm Shutdown" bits

        lastSeenText,
        telemetry: liveData, // latest payload ({ rawJson, receivedAt, ... }) or null
      };
    });
  }, [baseList, latestRawByPlantId, livePlantTelemetryMap, nowMs, monitoringStartedAt]);
}
