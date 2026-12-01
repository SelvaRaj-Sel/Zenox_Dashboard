import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { db } from './db.js';
import { createPlantsRouter } from './routes/plants.js';
import { initMqttBridge } from './services/mqttBridge.js';

const app = express();
const server = createServer(app);

const origins = process.env.FRONTEND_ORIGIN;

app.use(cors({ origin: origins }));
app.use(express.json());

const io = new Server(server, {
  cors: {
    origin: origins,
    methods: ['GET', 'POST'],
  },
});

// Health check: verifies the database connection too.
app.get('/api/health', async (req, res) => {
  await db.query('SELECT 1');

  res.json({
    status: 'ok',
    database: 'connected',
  });
});

// Mount Plants Router (All routes & validation handled in routes/plants.js)
app.use('/api/plants', createPlantsRouter(io));

// Unknown endpoint.
app.use((req, res) => {
  res.status(404).json({
    message: 'Endpoint not found.',
  });
});

// Express error handler
app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      message: 'Invalid JSON request.',
    });
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({
      message: 'Request is too large.',
    });
  }

  // Log details on the server; keep credentials/SQL out of responses.
  console.error('Request failed:', error.code || error.name);

  res.status(500).json({
    message: 'Server request failed. Please try again.',
  });
});

const port = Number(process.env.PORT || 5050);

try {
  await db.query('SELECT 1');

  // Initialize MQTT Broker to Socket.io Bridge
  initMqttBridge(io);

  server.listen(port, '127.0.0.1', () => {
    console.log(`Backend: http://localhost:${port}`);
    console.log('MySQL connected');
  });
} catch (error) {
  console.error('MySQL startup failed:', error.code || error.name);
  await db.end();
  process.exitCode = 1;
}
