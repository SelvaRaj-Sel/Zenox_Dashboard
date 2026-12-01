import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFleetSocket, useRawMqttStream } from './useLiveTelemetry';
import { findBestPlantMatches } from '../utils/plantTopicMatch';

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

// PLC alarm tags (normalized key -> which alarm it is).
const ALARM_TAGS = { alarmwarning: 'warning', alarmshutdown: 'shutdown' };

// Reads "Alarm warning" / "Alarm Shutdown" from a gateway payload such as
// { d: { "Alarm warning": [15], "Alarm Shutdown": [0], ... } }.
// Returns { warning, shutdown }, each { name, value } when non-zero, else null.
function getAlarmState(rawJson) {
  const state = { warning: null, shutdown: null };
  if (!rawJson || typeof rawJson !== 'object') return state;
  const source =
    rawJson.d && typeof rawJson.d === 'object' && !Array.isArray(rawJson.d)
      ? rawJson.d
      : rawJson.tags && typeof rawJson.tags === 'object' && !Array.isArray(rawJson.tags)
      ? rawJson.tags
      : rawJson;

  for (const [name, rawValue] of Object.entries(source)) {
    const kind = ALARM_TAGS[name.toLowerCase().replace(/[\s_-]+/g, '')];
    if (!kind) continue;
    const nonZero = (Array.isArray(rawValue) ? rawValue : [rawValue])
      .map(Number)
      .filter(Number.isFinite)
      .find((v) => v !== 0);
    if (nonZero !== undefined) state[kind] = { name, value: nonZero };
  }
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
    return baseList.map((plant, idx) => {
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
              matchedTopic: latestRawMatch.topic,
              rawPayload: latestRawMatch.raw,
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
      // - Fresh data with "Alarm Shutdown" != 0 (alone or with "Alarm warning")  -> 'fault'
      // - Fresh data with only "Alarm warning" != 0                               -> 'warning'
      // - Fresh data, no alarms                                                   -> 'online'
      let currentStatus = 'offline';
      let faultReason = null;
      let lastSeenText = 'Waiting for data...';

      if (lastSeenAt !== null) {
        const secsAgo = Math.max(0, Math.floor(elapsedSinceData / 1000));
        lastSeenText = secsAgo < 5 ? 'Just now' : `${secsAgo}s ago`;

        const alarms = getAlarmState(liveData?.rawJson);
        const describe = (...items) =>
          items.filter(Boolean).map(({ name, value }) => `${name}: ${value}`).join(', ');

        if (elapsedSinceData > MQTT_TIMEOUT_MS) {
          currentStatus = 'offline';
          faultReason = `Communication lost: no MQTT data for ${secsAgo}s`;
        } else if (alarms.shutdown) {
          currentStatus = 'fault';
          faultReason = describe(alarms.shutdown, alarms.warning);
        } else if (liveData?.status === 'fault') {
          currentStatus = 'fault';
          faultReason = liveData.alarm || 'PLC reported fault status';
        } else if (alarms.warning) {
          currentStatus = 'warning';
          faultReason = describe(alarms.warning);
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

      const baseTelemetry = {
        controller: `Siemens S7-1500 (Unit-${plant.id || idx + 1})`,
        mqttStatus: lastSeenAt !== null && currentStatus !== 'offline' ? 'Live MQTT' : 'Listening',
        mqttPing: lastSeenText,
      };

      return {
        ...plant,
        status: currentStatus,
        faultReason,
        lastSeenText,
        telemetry: liveData
          ? {
              ...baseTelemetry,
              ...liveData,
              mqttStatus: currentStatus === 'offline' ? 'Timeout' : 'Live MQTT',
              mqttPing: lastSeenText,
            }
          : baseTelemetry,
      };
    });
  }, [baseList, latestRawByPlantId, livePlantTelemetryMap, nowMs, monitoringStartedAt]);
}
