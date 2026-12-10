// Sign-in for Zenox.
//
// Who can sign in:
//   1. Two super admins from .env. They are never stored in the database.
//        ADMIN_USERNAME / ADMIN_PASSWORD                 -> shown on the Users page as "Super Admin"
//        CREATE_ADMIN_USERNAME / CREATE_ADMIN_PASSWORD   -> hidden: never listed, shown as "Super Admin"
//      Only super admins can add or remove users.
//   2. Users added on the Users page (role "admin" or "user"), stored in the ZenoxUsers table
//      with a bcrypt password hash.
//
// A successful login returns a JWT. Every API call and the live socket must send it back.

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserModel } from '../models/User.js';

export const ROLES = { SUPER_ADMIN: 'superadmin', ADMIN: 'admin', USER: 'user' };
const SUPER_ADMIN_LABEL = 'Super Admin';
const SESSION_LENGTH = '12h'; // normal sign-in
const REMEMBER_LENGTH = '7d'; // "Keep me signed in"

// Secret used to sign tokens. Set AUTH_TOKEN_SECRET in .env so sessions survive a restart.
const TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.AUTH_TOKEN_SECRET) {
  console.warn('[auth] AUTH_TOKEN_SECRET is not set: using a temporary secret, everyone is signed out on restart.');
}

const superAdmins = [
  { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD, hidden: false },
  { username: process.env.CREATE_ADMIN_USERNAME, password: process.env.CREATE_ADMIN_PASSWORD, hidden: true },
]
  .filter((admin) => admin.username && admin.password)
  .map((admin) => ({ ...admin, username: admin.username.trim() }));

if (superAdmins.length === 0) {
  console.warn('[auth] No super admin credentials in .env.');
}

// A real bcrypt hash of a random password. Checked when the username doesn't exist,
// so a wrong username takes as long as a wrong password (doesn't reveal which usernames exist).
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10);

// Compares two strings in constant time.
function safeEqual(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function findSuperAdmin(username) {
  const wanted = String(username).trim().toLowerCase();
  return superAdmins.find((admin) => admin.username.toLowerCase() === wanted) ?? null;
}

// The hidden super admin's real username never reaches the browser.
function displayNameOf(username, role) {
  if (role !== ROLES.SUPER_ADMIN) return username;
  return findSuperAdmin(username)?.hidden ? SUPER_ADMIN_LABEL : username;
}

/** Super admins that may appear on the Users page (the hidden one is left out). */
export function listVisibleSuperAdmins() {
  return superAdmins.filter((admin) => !admin.hidden).map((admin) => ({ username: admin.username }));
}

/** True when a new user may not take this name (it belongs to a super admin). */
export function isReservedUsername(username) {
  return findSuperAdmin(username) !== null;
}

/** Checks a username/password. Returns { username, role } or null. */
export async function checkCredentials(username, password) {
  // Super admins (.env): check every one, no early exit, so timing is the same for any name.
  let matchedAdmin = null;
  for (const admin of superAdmins) {
    const userOk = safeEqual(admin.username.toLowerCase(), String(username).trim().toLowerCase());
    const passOk = safeEqual(admin.password, password);
    if (userOk && passOk) matchedAdmin = admin;
  }
  if (matchedAdmin) return { username: matchedAdmin.username, role: ROLES.SUPER_ADMIN };
  if (isReservedUsername(username)) return null;

  // Users from the database. If the lookup fails (e.g. ZenoxUsers table not created yet),
  // treat it as "no such user" so super admins can still sign in.
  let user = null;
  try {
    user = await UserModel.findForLogin(String(username).trim());
  } catch (error) {
    console.error('[auth] User lookup failed:', error.odbcErrors?.[0]?.message || error.message);
  }
  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  return user && passwordOk ? { username: user.username, role: user.role } : null;
}

export function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

// A JWT can be decoded by anyone holding it, so super admins are put in the token as a hash,
// not by name (keeps the hidden super admin's username out of the browser).
function superAdminId(username) {
  return 'super:' + crypto.createHash('sha256').update(username.toLowerCase()).digest('hex').slice(0, 16);
}

function findSuperAdminById(id) {
  return superAdmins.find((admin) => superAdminId(admin.username) === id) ?? null;
}

/** Makes the token sent to the browser after a successful login. */
export function createSession({ username, role }, remember) {
  const token = jwt.sign({ role }, TOKEN_SECRET, {
    subject: role === ROLES.SUPER_ADMIN ? superAdminId(username) : username,
    expiresIn: remember ? REMEMBER_LENGTH : SESSION_LENGTH,
  });
  const { exp } = jwt.decode(token);
  return { token, expiresAt: exp * 1000, role, username: displayNameOf(username, role) };
}

/** Returns { username, role, displayName } for a valid token whose account still exists, otherwise null. */
async function readSession(token) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, TOKEN_SECRET);
  } catch {
    return null; // bad signature or expired
  }

  const { sub, role } = payload;

  // The account may have been removed since the token was made.
  if (role === ROLES.SUPER_ADMIN) {
    const admin = findSuperAdminById(sub);
    if (!admin) return null;
    return { username: admin.username, role, displayName: displayNameOf(admin.username, role) };
  }
  if (!(await UserModel.exists(sub))) return null;
  return { username: sub, role, displayName: sub };
}

function tokenFromHeader(header) {
  return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
}

/** Express middleware: lets the request through only with a valid token. Sets req.user. */
export async function requireAuth(req, res, next) {
  try {
    const session = await readSession(tokenFromHeader(req.headers.authorization));
    if (!session) return res.status(401).json({ message: 'Please sign in again.' });
    req.user = session;
    next();
  } catch (error) {
    next(error);
  }
}

/** Express middleware (after requireAuth): only super admins. */
export function requireSuperAdmin(req, res, next) {
  if (req.user?.role !== ROLES.SUPER_ADMIN) {
    return res.status(403).json({ message: 'Only a super admin can do this.' });
  }
  next();
}

/** Socket.IO middleware: the browser sends the token in `auth.token` when connecting. */
export async function requireSocketAuth(socket, next) {
  try {
    const session = await readSession(socket.handshake.auth?.token);
    if (!session) return next(new Error('unauthorized'));
    socket.data.user = session;
    next();
  } catch {
    next(new Error('unauthorized'));
  }
}
