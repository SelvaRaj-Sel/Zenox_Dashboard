import { db } from '../db.js';

// Users added from the Users page (role "admin" or "user").
// The two super admins are NOT here: they live only in .env (see services/auth.js).
const TABLE_NAME = 'ZenoxUsers';

const selectUsersQuery = `
  SELECT Id AS id, Username AS username, Role AS role, CreatedAt AS createdAt
  FROM [${TABLE_NAME}]
`;

function toUser(row) {
  return { id: row.id, username: row.username, role: row.role, createdAt: row.createdAt };
}

export const UserModel = {
  // The table is created once by hand with BC/db/zenox-users-sqlserver.sql
  // (the app's DB login is not allowed to create tables).
  async tableExists() {
    const rows = await db.query(`SELECT CASE WHEN OBJECT_ID(N'${TABLE_NAME}', N'U') IS NULL THEN 0 ELSE 1 END AS found`);
    return rows[0]?.found === 1;
  },

  async findAll() {
    const rows = await db.query(`${selectUsersQuery} ORDER BY Id DESC`);
    return Array.from(rows).map(toUser);
  },

  // Includes the password hash: only for checking a login, never send it to the browser.
  async findForLogin(username) {
    const rows = await db.query(
      `SELECT Id AS id, Username AS username, Role AS role, PasswordHash AS passwordHash
       FROM [${TABLE_NAME}] WHERE LOWER(Username) = LOWER(?)`,
      [username]
    );
    return rows[0] ?? null;
  },

  async exists(username) {
    const rows = await db.query(
      `SELECT 1 AS found FROM [${TABLE_NAME}] WHERE LOWER(Username) = LOWER(?)`,
      [username]
    );
    return rows.length > 0;
  },

  async create({ username, passwordHash, role }) {
    const rows = await db.query(
      `INSERT INTO [${TABLE_NAME}] (Username, PasswordHash, Role)
       OUTPUT INSERTED.Id AS id, INSERTED.Username AS username, INSERTED.Role AS role, INSERTED.CreatedAt AS createdAt
       VALUES (?, ?, ?)`,
      [username, passwordHash, role]
    );
    return toUser(rows[0]);
  },

  async delete(id) {
    const result = await db.query(`DELETE FROM [${TABLE_NAME}] WHERE Id = ?`, [id]);
    return (result.count ?? 0) > 0;
  },
};
