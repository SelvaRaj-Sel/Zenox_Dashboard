import { db } from '../db.js';

const selectPlantsQuery = `
  SELECT
    Id AS id,
    Name AS name,
    Code AS code,
    Location AS location,
    Latitude AS latitude,
    Longitude AS longitude,
    MqttTopic AS mqttTopic,
    CreatedAt AS createdAt
  FROM Plants
`;

export function toPlant(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    location: row.location,
    coords:
      row.latitude !== null && row.longitude !== null
        ? [Number(row.latitude), Number(row.longitude)]
        : null,
    mqttTopic: row.mqttTopic ?? null,
    createdAt: row.createdAt,
  };
}

export const PlantModel = {
  // Find all plants ordered by newest first
  async findAll() {
    const [rows] = await db.execute(`
      ${selectPlantsQuery}
      ORDER BY Id DESC
    `);
    return rows.map(toPlant);
  },

  // Find a single plant by its numeric primary ID
  async findById(id) {
    const [rows] = await db.execute(
      `${selectPlantsQuery} WHERE Id = ?`,
      [id]
    );
    if (rows.length === 0) return null;
    return toPlant(rows[0]);
  },

  // Create a new plant
  async create({ name, code = null, location, coords = null, mqttTopic = null }) {
    const createdAt = new Date();
    const [result] = await db.execute(
      `
        INSERT INTO Plants
          (Name, Code, Location, Latitude, Longitude, MqttTopic, CreatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      [
        name,
        code,
        location,
        coords?.[0] ?? null,
        coords?.[1] ?? null,
        mqttTopic,
        createdAt,
      ]
    );

    return {
      id: result.insertId,
      name,
      code,
      location,
      coords,
      mqttTopic,
      createdAt,
    };
  },

  // Update an existing plant
  async update(id, { name, code = null, location, coords = null, mqttTopic = null }) {
    await db.execute(
      `UPDATE Plants SET Name = ?, Code = ?, Location = ?, Latitude = ?, Longitude = ?, MqttTopic = ? WHERE Id = ?`,
      [name, code, location, coords?.[0] ?? null, coords?.[1] ?? null, mqttTopic, id]
    );
    return this.findById(id);
  },

  // Delete a plant by ID
  async delete(id) {
    const [result] = await db.execute(
      'DELETE FROM Plants WHERE Id = ?',
      [id]
    );
    return result.affectedRows > 0;
  },
};
