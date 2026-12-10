import { Router } from 'express';
import { PlantModel } from '../models/Plant.js';

const DUPLICATE_TOPIC_MESSAGE = 'This MQTT topic is already used by another plant.';

export function createPlantsRouter(io) {
  const router = Router();

  // Validate internal database IDs.
  router.param('id', (req, res, next, value) => {
    const id = Number(value);

    if (
      !/^\d+$/.test(value) ||
      !Number.isSafeInteger(id) ||
      id < 1 ||
      id > 2147483647
    ) {
      return res.status(400).json({
        message: 'Invalid plant ID.',
      });
    }

    res.locals.plantId = id;
    next();
  });

  // Validation helper for payload
  function validatePlantPayload(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return 'A JSON object is required.';
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const location = typeof body.location === 'string' ? body.location.trim() : '';

    if (body.code != null && typeof body.code !== 'string') {
      return 'Plant ID must be text.';
    }

    if (!name || name.length > 150) {
      return 'Plant name must be 1–150 characters.';
    }

    if (!location || location.length > 300) {
      return 'Location must be 1–300 characters.';
    }

    if (body.code && body.code.length > 100) {
      return 'Plant ID must be at most 100 characters.';
    }

    if (body.mqttTopic != null) {
      if (typeof body.mqttTopic !== 'string') {
        return 'MQTT topic must be text.';
      }
      const topic = body.mqttTopic.trim();
      if (topic.length > 200) {
        return 'MQTT topic must be at most 200 characters.';
      }
      if (/[+#]/.test(topic)) {
        return 'MQTT topic cannot contain + or # wildcards.';
      }
    }

    const coords = body.coords ?? null;
    if (
      coords !== null &&
      (
        !Array.isArray(coords) ||
        coords.length !== 2 ||
        !coords.every(Number.isFinite) ||
        Math.abs(coords[0]) > 90 ||
        Math.abs(coords[1]) > 180
      )
    ) {
      return 'Invalid map coordinates.';
    }

    return null;
  }

  // GET /api/plants - Get all plants
  router.get('/', async (req, res) => {
    const plants = await PlantModel.findAll();
    res.json(plants);
  });

  // GET /api/plants/:id - Get one plant
  router.get('/:id', async (req, res) => {
    const plant = await PlantModel.findById(res.locals.plantId);
    if (!plant) {
      return res.status(404).json({
        message: 'Plant not found.',
      });
    }
    res.json(plant);
  });

  // POST /api/plants - Add a plant
  router.post('/', async (req, res) => {
    const errorMsg = validatePlantPayload(req.body);
    if (errorMsg) {
      return res.status(400).json({ message: errorMsg });
    }

    const { name, code, location, coords, mqttTopic, vncIp } = req.body;
    let plant;
    try {
      plant = await PlantModel.create({
        name: name.trim(),
        code: code ? code.trim() : null,
        location: location.trim(),
        coords: coords ?? null,
        mqttTopic: mqttTopic?.trim() || null,
        vncIp: vncIp != null ? String(vncIp).trim() || null : null,
      });
    } catch (err) {
      if (err.statusCode === 400) return res.status(400).json({ message: err.message });
      const isDup =
        err.code === 'ER_DUP_ENTRY' ||
        err.odbcErrors?.some((e) => e.code === 2627 || e.code === 2601);
      if (isDup) return res.status(409).json({ message: DUPLICATE_TOPIC_MESSAGE });
      throw err;
    }

    // Broadcast only after the database insert succeeds
    if (io) {
      io.emit('plant:created', plant);
    }

    res.status(201).location(`/api/plants/${plant.id}`).json(plant);
  });

  // PUT /api/plants/:id - Update a plant
  router.put('/:id', async (req, res) => {
    const id = res.locals.plantId;
    const errorMsg = validatePlantPayload(req.body);
    if (errorMsg) {
      return res.status(400).json({ message: errorMsg });
    }

    const { name, code, location, coords, mqttTopic, vncIp } = req.body;
    let updatedPlant;
    try {
      updatedPlant = await PlantModel.update(id, {
        name: name.trim(),
        code: code ? code.trim() : null,
        location: location.trim(),
        coords: coords ?? null,
        mqttTopic: mqttTopic?.trim() || null,
        vncIp: vncIp != null ? String(vncIp).trim() || null : null,
      });
    } catch (err) {
      if (err.statusCode === 400) return res.status(400).json({ message: err.message });
      const isDup =
        err.code === 'ER_DUP_ENTRY' ||
        err.odbcErrors?.some((e) => e.code === 2627 || e.code === 2601);
      if (isDup) return res.status(409).json({ message: DUPLICATE_TOPIC_MESSAGE });
      throw err;
    }

    if (!updatedPlant) {
      return res.status(404).json({ message: 'Plant not found.' });
    }

    if (io) {
      io.emit('plant:updated', updatedPlant);
    }

    res.json(updatedPlant);
  });

  // DELETE /api/plants/:id - Remove a plant
  router.delete('/:id', async (req, res) => {
    const id = res.locals.plantId;
    const deleted = await PlantModel.delete(id);

    if (!deleted) {
      return res.status(404).json({
        message: 'Plant not found.',
      });
    }

    if (io) {
      io.emit('plant:deleted', { id });
    }

    res.status(204).end();
  });

  return router;
}
