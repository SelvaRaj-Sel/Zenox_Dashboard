import { Router } from 'express';
import { UserModel } from '../models/User.js';
import {
  ROLES,
  hashPassword,
  isReservedUsername,
  listVisibleSuperAdmins,
  requireSuperAdmin,
} from '../services/auth.js';

const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,50}$/;
const MIN_PASSWORD_LENGTH = 8;
const ADDABLE_ROLES = [ROLES.ADMIN, ROLES.USER];

// Mounted behind requireAuth, so req.user is always set here.
export function createUsersRouter() {
  const router = Router();

  // Every users route needs the ZenoxUsers table. Until it is created, say so clearly
  // instead of a generic "Server request failed". (Checked until it exists, then remembered.)
  let tableReady = false;
  router.use(async (req, res, next) => {
    try {
      if (!tableReady) tableReady = await UserModel.tableExists();
      if (!tableReady) {
        return res.status(503).json({
          message: 'Users table is not set up yet. Run BC/db/zenox-users-sqlserver.sql on the database.',
        });
      }
      next();
    } catch (error) {
      next(error);
    }
  });

  // GET /api/users -> visible super admin(s) first, then users from the database.
  router.get('/', async (req, res, next) => {
    try {
      const superAdmins = listVisibleSuperAdmins().map((admin) => ({
        id: null, // not in the database, can't be removed
        username: admin.username,
        role: ROLES.SUPER_ADMIN,
        createdAt: null,
      }));
      const users = await UserModel.findAll();
      res.json([...superAdmins, ...users]);
    } catch (error) {
      next(error);
    }
  });

  // POST /api/users  { username, password, role }  (super admins only)
  router.post('/', requireSuperAdmin, async (req, res, next) => {
    try {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const role = req.body?.role;

      if (!USERNAME_PATTERN.test(username)) {
        return res.status(400).json({ message: 'Username must be 3–50 letters, numbers, dot, dash or underscore.' });
      }
      if (password.length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
      }
      if (!ADDABLE_ROLES.includes(role)) {
        return res.status(400).json({ message: 'Role must be admin or user.' });
      }
      if (isReservedUsername(username) || (await UserModel.exists(username))) {
        return res.status(409).json({ message: 'This username is already taken.' });
      }

      const user = await UserModel.create({ username, passwordHash: await hashPassword(password), role });
      res.status(201).json(user);
    } catch (error) {
      next(error);
    }
  });

  // DELETE /api/users/:id  (super admins only)
  router.delete('/:id', requireSuperAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ message: 'Invalid user ID.' });
      }
      const removed = await UserModel.delete(id);
      if (!removed) return res.status(404).json({ message: 'User not found.' });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
