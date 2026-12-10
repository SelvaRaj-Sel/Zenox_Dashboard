import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { db } from './db.js';
import { createPlantsRouter } from './routes/plants.js';
import { createAuthRouter } from './routes/auth.js';
import { createUsersRouter } from './routes/users.js';
import { UserModel } from './models/User.js';
import { requireAuth, requireSocketAuth } from './services/auth.js';
import { initMqttBridge } from './services/mqttBridge.js';

const app = express();
const server = createServer(app);

const origins = process.env.FRONTEND_ORIGIN;

app.use(helmet()); // standard security headers
app.use(cors({ origin: origins }));
app.use(express.json());

const io = new Server(server, {
  cors: {
    origin: origins,
    methods: ['GET', 'POST'],
  },
});

// Live socket: only signed-in browsers may connect.
io.use(requireSocketAuth);

// Health check: verifies the database connection too.
app.get('/api/health', async (req, res) => {
  await db.query('SELECT 1');

  res.json({
    status: 'ok',
    database: 'connected',
  });
});

// Routes. Everything except /api/auth needs a signed-in user (requireAuth).
app.use('/api/auth', createAuthRouter());
app.use('/api/plants', requireAuth, createPlantsRouter(io));
app.use('/api/users', requireAuth, createUsersRouter());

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

  // Users added from the Users page need the ZenoxUsers table. Super admins (.env) work without it.
  if (!(await UserModel.tableExists())) {
    console.warn('[users] Table ZenoxUsers is missing: run BC/db/zenox-users-sqlserver.sql to enable the Users page.');
  }

  // Initialize MQTT Broker to Socket.io Bridge
  initMqttBridge(io);

  server.listen(port, '0.0.0.0', () => {
    console.log(`Backend: http://localhost:${port}`);
    console.log(`SQL Express (ODBC: ${process.env.DB_DSN}) connected to ${process.env.DB_NAME}`);
  });
} catch (error) {
  console.error('SQL Express (ODBC) startup failed:', error.message || error.code || error.name);
  await db.end();
  process.exitCode = 1;
}
