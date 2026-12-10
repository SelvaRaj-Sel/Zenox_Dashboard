import { db } from '../db.js';

const TABLE_NAME = process.env.DB_TABLE || 'Zenox';

const selectPlantsQuery = `
  SELECT
    Id AS id,
    Name AS name,
    Code AS code,
    Location AS location,
    Latitude AS latitude,
    Longitude AS longitude,
    MqttTopic AS mqttTopic,
    VncIp AS vncIp,
    CreatedAt AS createdAt
  FROM [${TABLE_NAME}]
`;

export function toPlant(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    code: row.code != null ? String(row.code) : null,
    location: row.location,
    coords:
      row.latitude != null && row.longitude != null
        ? [Number(row.latitude), Number(row.longitude)]
        : null,
    mqttTopic: row.mqttTopic ?? null,
    vncIp: row.vncIp ?? null,
    createdAt: row.createdAt,
  };
}

function parseIntCode(code) {
  if (code === undefined || code === null || String(code).trim() === '') {
    return 0;
  }
  const num = Number(String(code).trim());
  if (!Number.isInteger(num) || num < -2147483648 || num > 2147483647) {
    const err = new Error('Plant Code must be a valid integer.');
    err.statusCode = 400;
    throw err;
  }
  return num;
}

let isIdIdentityCache = null;

async function isIdIdentity() {
  if (isIdIdentityCache !== null) return isIdIdentityCache;
  try {
    const res = await db.query(
      `SELECT COLUMNPROPERTY(OBJECT_ID(?), 'Id', 'IsIdentity') AS isIdentity`,
      [TABLE_NAME]
    );
    isIdIdentityCache = res[0]?.isIdentity === 1;
  } catch {
    isIdIdentityCache = false;
  }
  return isIdIdentityCache;
}

export const PlantModel = {
  // Find all plants ordered by newest first
  async findAll() {
    const result = await db.query(`
      ${selectPlantsQuery}
      ORDER BY Id DESC
    `);
    return Array.from(result).map(toPlant);
  },

  // Find a single plant by its numeric primary ID
  async findById(id) {
    const result = await db.query(
      `${selectPlantsQuery} WHERE Id = ?`,
      [id]
    );
    if (result.length === 0) return null;
    return toPlant(result[0]);
  },

  // Create a new plant
  async create({ name, code = null, location, coords = null, mqttTopic = null, vncIp = null }) {
    const createdAt = new Date();
    const numericCode = parseIntCode(code);
    const hasIdentity = await isIdIdentity();

    let insertedId;
    if (hasIdentity) {
      const result = await db.query(
        `
          INSERT INTO [${TABLE_NAME}]
            (Name, Code, Location, Latitude, Longitude, MqttTopic, VncIp, CreatedAt)
          OUTPUT INSERTED.Id AS id
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          name,
          numericCode,
          location,
          coords?.[0] ?? null,
          coords?.[1] ?? null,
          mqttTopic,
          vncIp,
          createdAt,
        ]
      );
      insertedId = result[0]?.id;
    } else {
      const maxRes = await db.query(`SELECT ISNULL(MAX(Id), 0) + 1 AS nextId FROM [${TABLE_NAME}]`);
      insertedId = Number(maxRes[0]?.nextId || 1);
      await db.query(
        `
          INSERT INTO [${TABLE_NAME}]
            (Id, Name, Code, Location, Latitude, Longitude, MqttTopic, VncIp, CreatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          insertedId,
          name,
          numericCode,
          location,
          coords?.[0] ?? null,
          coords?.[1] ?? null,
          mqttTopic,
          vncIp,
          createdAt,
        ]
      );
    }

    return {
      id: insertedId,
      name,
      code: String(numericCode),
      location,
      coords,
      mqttTopic,
      vncIp,
      createdAt,
    };
  },

  // Update an existing plant
  async update(id, { name, code = null, location, coords = null, mqttTopic = null, vncIp = null }) {
    const numericCode = parseIntCode(code);

    await db.query(
      `UPDATE [${TABLE_NAME}]
       SET Name = ?, Code = ?, Location = ?, Latitude = ?, Longitude = ?, MqttTopic = ?, VncIp = ?
       WHERE Id = ?`,
      [
        name,
        numericCode,
        location,
        coords?.[0] ?? null,
        coords?.[1] ?? null,
        mqttTopic,
        vncIp,
        id,
      ]
    );

    return this.findById(id);
  },

  // Delete a plant by ID
  async delete(id) {
    const result = await db.query(
      `DELETE FROM [${TABLE_NAME}] WHERE Id = ?`,
      [id]
    );
    return (result.count ?? 0) > 0;
  },
};
