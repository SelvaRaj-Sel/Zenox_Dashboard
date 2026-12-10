import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { checkCredentials, createSession, requireAuth } from '../services/auth.js';

// Brute-force guard: at most 5 wrong sign-ins per IP every 15 minutes (correct ones don't count).
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many attempts. Try again in 15 minutes.' },
});

export function createAuthRouter() {
  const router = Router();

  // POST /api/auth/login  { username, password, remember }  ->  { token, username, role, expiresAt }
  router.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const { username, password, remember } = req.body || {};
      if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
        return res.status(400).json({ message: 'Enter your username and password.' });
      }

      const account = await checkCredentials(username, password);
      if (!account) {
        // Same message for a wrong username or a wrong password.
        return res.status(401).json({ message: 'Invalid username or password.' });
      }

      res.json(createSession(account, Boolean(remember)));
    } catch (error) {
      next(error);
    }
  });

  // GET /api/auth/me  ->  { username, role }   (checks that a saved token is still valid)
  router.get('/me', requireAuth, (req, res) => {
    res.json({ username: req.user.displayName, role: req.user.role });
  });

  return router;
}
