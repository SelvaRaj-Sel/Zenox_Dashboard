import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL;

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });
  }
  return socketInstance;
}

function isPrintableAscii(code) {
  return Number.isInteger(code) && code >= 32 && code <= 126;
}

/**
 * Attempts to decode an 8-bit ASCII byte array, 16-bit packed register(s),
 * or ASCII code into a readable string.
 */
function tryDecodeAscii(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  if (!arr.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0)) return null;

  // 1. Check 8-bit ASCII byte array (e.g. [79, 75] or [82, 85, 78, 0])
  const trimmed8 = arr.filter((n) => n !== 0);
  if (trimmed8.length > 0 && arr.every((n) => n === 0 || isPrintableAscii(n))) {
    return String.fromCharCode(...trimmed8);
  }

  // 2. Check 16-bit Modbus/PLC register ASCII (2 chars per 16-bit int, e.g. [13617] -> 0x3531 -> "51")
  const bytes16 = [];
  let valid16 = false;
  for (const reg of arr) {
    if (reg > 65535) {
      valid16 = false;
      break;
    }
    const hi = (reg >> 8) & 0xff;
    const lo = reg & 0xff;
    if ((hi === 0 || isPrintableAscii(hi)) && (lo === 0 || isPrintableAscii(lo))) {
      if (hi !== 0) bytes16.push(hi);
      if (lo !== 0) bytes16.push(lo);
      valid16 = true;
    } else {
      valid16 = false;
      break;
    }
  }
  if (valid16 && bytes16.length > 0) {
    return String.fromCharCode(...bytes16);
  }

  return null;
}

/**
 * Extracts flat PLC tag key-value pairs from gateway JSON payloads such as:
 * { "d": { "tag1": [11], "tag2": [13617], "tag3": [79, 75] }, "ts": "..." }
 * Returns { [tagName]: { display, ascii } }
 */
export function extractPlcTags(jsonObj) {
  if (!jsonObj || typeof jsonObj !== 'object') return {};

  const source =
    jsonObj.d && typeof jsonObj.d === 'object' && !Array.isArray(jsonObj.d)
      ? jsonObj.d
      : jsonObj.tags && typeof jsonObj.tags === 'object' && !Array.isArray(jsonObj.tags)
      ? jsonObj.tags
      : jsonObj;

  const ignoredKeys = new Set([
    'receivedAt',
    'identifier',
    'topic',
    'raw',
    'plantId',
    'plantName',
    'plantCode',
    'ts',
    'timestamp',
  ]);

  const tags = {};
  for (const [key, val] of Object.entries(source)) {
    if (ignoredKeys.has(key)) continue;
    const keyLooksAscii = /ascii|str|text|char|msg|name/i.test(key);

    if (Array.isArray(val)) {
      const ascii = tryDecodeAscii(val);
      const rawText = val.length === 1 ? val[0] : val.join(', ');
      // Multi-byte ASCII arrays (e.g. [79, 75]) or explicitly named ASCII keys show ASCII as primary
      if (ascii && (val.length > 1 || keyLooksAscii)) {
        tags[key] = { display: ascii, ascii, raw: rawText };
      } else {
        tags[key] = { display: rawText, ascii };
      }
    } else if (typeof val === 'number' && Number.isInteger(val)) {
      const ascii = tryDecodeAscii([val]);
      if (ascii && keyLooksAscii) {
        tags[key] = { display: ascii, ascii, raw: val };
      } else {
        tags[key] = { display: val, ascii };
      }
    } else if (val !== null && typeof val === 'object') {
      tags[key] = { display: JSON.stringify(val), ascii: null };
    } else {
      tags[key] = { display: val, ascii: null };
    }
  }
  return tags;
}

/**
 * Hook to listen for fleet-wide live MQTT alarms & updates.
 */
export function useFleetSocket(onFleetUpdate, onAlarm) {
  useEffect(() => {
    const socket = getSocket();

    const handleFleetUpdate = (payload) => {
      if (onFleetUpdate) onFleetUpdate(payload);
    };

    const handleAlarm = (alarm) => {
      if (onAlarm) onAlarm(alarm);
    };

    socket.on('fleet:telemetry_update', handleFleetUpdate);
    socket.on('fleet:alarm', handleAlarm);

    return () => {
      socket.off('fleet:telemetry_update', handleFleetUpdate);
      socket.off('fleet:alarm', handleAlarm);
    };
  }, [onFleetUpdate, onAlarm]);
}

/**
 * Hook to stream all raw MQTT broker messages & broker connection status via Socket.IO.
 */
export function useRawMqttStream(maxMessages = 60) {
  const [messages, setMessages] = useState([]);
  const [brokerStatus, setBrokerStatus] = useState({
    state: 'connecting',
    brokerUrl: '',
    topic: '#',
    error: null,
  });
  const [socketConnected, setSocketConnected] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const socket = getSocket();

    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    const onStatus = (status) => setBrokerStatus(status);
    const onHistory = (history) => {
      if (Array.isArray(history)) {
        setMessages(history.slice(0, maxMessages));
      }
    };
    const onRaw = (entry) => {
      if (paused) return;
      setMessages((prev) => [entry, ...prev].slice(0, maxMessages));
    };

    setSocketConnected(socket.connected);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('mqtt:status', onStatus);
    socket.on('mqtt:history', onHistory);
    socket.on('mqtt:raw', onRaw);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('mqtt:status', onStatus);
      socket.off('mqtt:history', onHistory);
      socket.off('mqtt:raw', onRaw);
    };
  }, [maxMessages, paused]);

  const clearMessages = () => setMessages([]);

  return {
    messages,
    brokerStatus,
    socketConnected,
    paused,
    setPaused,
    clearMessages,
  };
}

/**
 * Publish a raw or JSON payload to an MQTT topic via the backend Socket.IO bridge.
 */
export function publishMqttMessage({ topic, payload, retain = false }) {
  return new Promise((resolve) => {
    const socket = getSocket();
    if (!socket.connected) {
      resolve({ ok: false, error: 'Backend Socket.IO is not connected.' });
      return;
    }

    const timer = setTimeout(() => {
      resolve({ ok: false, error: 'Publish timed out waiting for broker acknowledgment.' });
    }, 8000);

    socket.emit('mqtt:publish', { topic, payload, retain }, (response) => {
      clearTimeout(timer);
      resolve(response || { ok: false, error: 'No response from server.' });
    });
  });
}
