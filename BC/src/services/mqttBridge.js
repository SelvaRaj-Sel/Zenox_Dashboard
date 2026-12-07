import fs from 'node:fs';
import mqtt from 'mqtt';
import { PlantModel } from '../models/Plant.js';
import { findBestPlantMatches } from './plantTopicMatch.js';

let mqttClient = null;
let cachedPlants = [];
let lastPlantsFetch = 0;

async function getPlantsCached() {
  const now = Date.now();
  if (now - lastPlantsFetch > 5000 || cachedPlants.length === 0) {
    try {
      cachedPlants = await PlantModel.findAll();
      lastPlantsFetch = now;
    } catch (err) {
      console.warn('[MQTT] Unable to refresh plants list for topic matching:', err.message);
    }
  }
  return cachedPlants;
}

// --- Outbound throttling -------------------------------------------------------------
// Gateways publish every ~0.5 s, but the UI only refreshes every 2 s. To save bandwidth,
// the latest update per plant is kept here and sent at most once per FLUSH_MS, except
// that a change in the alarm registers (or a plant's first message) is sent at once.
const FLUSH_MS = 2000;
const STALE_MS = 10 * 60 * 1000; // forget plants that have been silent this long
const latestByKey = new Map(); // key -> fleet:telemetry_update payload
const pendingKeys = new Set(); // keys with an update not yet sent
const sentAlarmSig = new Map(); // key -> alarm registers as last sent

const normalizeTag = (name) => String(name ?? '').toLowerCase().replace(/[\s_-]+/g, '');
const ALARM_KEYS = new Set(['alarmshutdown', 'alarmwarning']);

// The "Alarm Shutdown" / "Alarm warning" values of a payload, as a string to compare.
function alarmSignature(parsed) {
  if (!parsed || typeof parsed !== 'object') return '';
  const source =
    parsed.d && typeof parsed.d === 'object' ? parsed.d : parsed.tags && typeof parsed.tags === 'object' ? parsed.tags : parsed;
  const parts = [];
  for (const [key, value] of Object.entries(source)) {
    if (ALARM_KEYS.has(normalizeTag(key))) parts.push(`${normalizeTag(key)}=${JSON.stringify(value)}`);
  }
  return parts.sort().join('|');
}

function queueFleetUpdate(io, key, update, alarmSig) {
  latestByKey.set(key, update);
  if (!sentAlarmSig.has(key) || sentAlarmSig.get(key) !== alarmSig) {
    sentAlarmSig.set(key, alarmSig);
    pendingKeys.delete(key);
    io.emit('fleet:telemetry_update', update);
  } else {
    pendingKeys.add(key);
  }
}

function flushPending(io) {
  for (const key of pendingKeys) {
    const update = latestByKey.get(key);
    if (update) io.emit('fleet:telemetry_update', update);
  }
  pendingKeys.clear();

  const cutoff = Date.now() - STALE_MS;
  for (const [key, update] of latestByKey) {
    if (update.data.receivedAt < cutoff) {
      latestByKey.delete(key);
      sentAlarmSig.delete(key);
    }
  }
}

let brokerStatus = {
  state: 'connecting',
  brokerUrl: '',
  topic: '',
  error: null,
  updatedAt: Date.now(),
};

function updateBrokerStatus(io, state, error = null) {
  brokerStatus = {
    ...brokerStatus,
    state,
    error,
    updatedAt: Date.now(),
  };
  io.emit('mqtt:status', brokerStatus);
}

/**
 * Initializes MQTTS/MQTT connection and bridges all incoming raw & plant-specific
 * telemetry messages to Socket.IO.
 */
export function initMqttBridge(io) {
  let brokerUrl = process.env.MQTT_BROKER_URL;
  // Normalize accidental "mqtts:host:port" without "//"
  brokerUrl = brokerUrl.replace(/^(mqtts?):(?!\/\/)/, '$1://');

  // MQTT_CLIENT_ID is only a prefix. A random suffix keeps every running backend
  // (other PCs, a server, a second `npm run dev`) unique; brokers drop the older
  // connection when two clients share one id, which made both reconnect in a loop.
  const clientId = `${process.env.MQTT_CLIENT_ID || 'zenox_bc'}_${Math.random()
    .toString(16)
    .substring(2, 8)}`;
  const baseTopic = process.env.MQTT_BASE_TOPIC || '#';
  const caCertPath = process.env.MQTT_CA_CERT_PATH;

  brokerStatus.brokerUrl = brokerUrl;
  brokerStatus.topic = baseTopic;

  const connectOptions = {
    clientId,
    username: process.env.MQTT_USERNAME,
    password: process.env.MQTT_PASSWORD,
    reconnectPeriod: 5000,
    connectTimeout: 15000,
    rejectUnauthorized: true,
  };

  if (caCertPath) {
    if (fs.existsSync(caCertPath)) {
      connectOptions.ca = fs.readFileSync(caCertPath);
      console.log(`[MQTT] Loaded CA certificate from ${caCertPath}`);
    } else {
      console.warn(`[MQTT] CA certificate not found at ${caCertPath}; using system trust store`);
    }
  }

  // A newly connected client gets the broker status and the latest update of every plant
  io.on('connection', (socket) => {
    socket.emit('mqtt:status', brokerStatus);
    if (latestByKey.size > 0) {
      socket.emit('fleet:snapshot', [...latestByKey.values()]);
    }
  });

  setInterval(() => flushPending(io), FLUSH_MS).unref();

  console.log(`[MQTT] Connecting to broker at ${brokerUrl} ...`);
  updateBrokerStatus(io, 'connecting');

  mqttClient = mqtt.connect(brokerUrl, connectOptions);

  mqttClient.on('connect', () => {
    console.log(`[MQTT] Connected to broker successfully (${clientId})`);
    updateBrokerStatus(io, 'connected');

    mqttClient.subscribe(baseTopic, (err) => {
      if (!err) {
        console.log(`[MQTT] Subscribed to topic pattern: ${baseTopic}`);
      } else {
        console.error('[MQTT] Subscription error:', err);
        updateBrokerStatus(io, 'error', err.message);
      }
    });
  });

  mqttClient.on('error', (err) => {
    console.warn('[MQTT] Broker connection error (will retry):', err.message);
    updateBrokerStatus(io, 'error', err.message);
  });

  mqttClient.on('offline', () => {
    updateBrokerStatus(io, 'offline');
  });

  mqttClient.on('close', () => {
    console.warn(`[MQTT] Connection closed (${clientId})`);
  });

  mqttClient.on('reconnect', () => {
    console.log('[MQTT] Reconnecting to broker...');
    updateBrokerStatus(io, 'reconnecting');
  });

  mqttClient.on('message', async (topic, message) => {
    try {
      const rawText = message.toString();
      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }

      const receivedAt = Date.now();
      const alarmSig = alarmSignature(parsed);
      // Only what the UI reads: the parsed JSON (or the raw text when it isn't JSON) and the time.
      const data = parsed !== null ? { rawJson: parsed, receivedAt } : { raw: rawText, receivedAt };

      // 1. Match against DB plants using BOTH plant name and plant code
      const plants = await getPlantsCached();
      const matchedPlants = findBestPlantMatches(topic, parsed, plants);

      if (matchedPlants.length > 0) {
        for (const matched of matchedPlants) {
          queueFleetUpdate(io, `id:${matched.id}`, { plantId: matched.id, topic, data }, alarmSig);
        }
      } else {
        // Fallback: zenox/plants/{plantIdentifier}/{eventType}
        const topicParts = topic.split('/').filter(Boolean);
        const isZenoxTopic = topicParts.length >= 4 && topicParts[0] === 'zenox' && topicParts[1] === 'plants';
        const plantIdentifier = isZenoxTopic
          ? topicParts[2]
          : parsed?.code || parsed?.plantCode || parsed?.id || null;

        if (plantIdentifier) {
          queueFleetUpdate(io, `ident:${plantIdentifier}`, { identifier: plantIdentifier, topic, data }, alarmSig);
        }
      }
    } catch (err) {
      console.error('[MQTT] Error processing message:', err);
    }
  });

  return mqttClient;
}

export function getMqttClient() {
  return mqttClient;
}
