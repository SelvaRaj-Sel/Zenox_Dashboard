import fs from 'node:fs';
import mqtt from 'mqtt';
import { PlantModel } from '../models/Plant.js';
import { findBestPlantMatches } from './plantTopicMatch.js';

let mqttClient = null;
const MAX_HISTORY = 50;
const recentMessages = [];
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

  // Send recent raw messages & current broker status whenever a frontend client connects
  io.on('connection', (socket) => {
    socket.emit('mqtt:status', brokerStatus);
    if (recentMessages.length > 0) {
      socket.emit('mqtt:history', recentMessages);
    }
  });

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
      const rawEntry = {
        id: `${receivedAt}-${Math.random().toString(36).slice(2, 7)}`,
        topic,
        raw: rawText,
        parsed,
        receivedAt,
      };

      // Keep rolling buffer for newly connected UI clients
      recentMessages.unshift(rawEntry);
      if (recentMessages.length > MAX_HISTORY) {
        recentMessages.length = MAX_HISTORY;
      }

      // console.log(`[MQTT] ${topic} -> ${rawText.slice(0, 160)}`);

      // Broadcast EVERY raw message to UI Live MQTT Stream
      io.emit('mqtt:raw', rawEntry);

      // 1. Match against DB plants using BOTH plant name and plant code
      const plants = await getPlantsCached();
      const matchedPlants = findBestPlantMatches(topic, parsed, plants);

      const payload = parsed && typeof parsed === 'object' ? { ...parsed } : { raw: rawText };
      payload.receivedAt = receivedAt;
      payload.topic = topic;
      payload.raw = rawText;

      if (matchedPlants.length > 0) {
        for (const matched of matchedPlants) {
          const matchedPayload = {
            ...payload,
            plantId: matched.id,
            identifier: matched.code || matched.id,
            plantName: matched.name,
            plantCode: matched.code,
          };

          io.emit('fleet:telemetry_update', {
            plantId: matched.id,
            identifier: matched.code || matched.id,
            name: matched.name,
            code: matched.code,
            topic,
            data: matchedPayload,
          });
        }
      } else {
        // Fallback: zenox/plants/{plantIdentifier}/{eventType}
        const topicParts = topic.split('/').filter(Boolean);
        const isZenoxTopic = topicParts.length >= 4 && topicParts[0] === 'zenox' && topicParts[1] === 'plants';
        const plantIdentifier = isZenoxTopic
          ? topicParts[2]
          : parsed?.code || parsed?.plantCode || parsed?.id || null;
        const eventType = isZenoxTopic ? topicParts[3] : 'telemetry';

        if (plantIdentifier) {
          payload.identifier = plantIdentifier;

          io.emit('fleet:telemetry_update', {
            identifier: plantIdentifier,
            eventType,
            topic,
            data: payload,
          });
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
