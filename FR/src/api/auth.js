// Sign-in session for the admin.
// The backend checks the username/password and returns a signed token. We keep the token
// (localStorage when "Keep me signed in" is ticked, otherwise sessionStorage) and send it
// with every API call and the live socket connection.

const BASE_API_URL = import.meta.env.VITE_API_URL;
const SESSION_KEY = 'zenox-session';

export function getSession() {
  const saved = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
  if (!saved) return null;

  try {
    const session = JSON.parse(saved);
    if (!session.token || Date.now() > session.expiresAt) {
      clearSession();
      return null;
    }
    return session;
  } catch {
    clearSession();
    return null;
  }
}

export function getToken() {
  return getSession()?.token ?? null;
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
}

/** Signs in. Resolves to { token, username, expiresAt } or throws with the server's message. */
export async function login({ username, password, remember }) {
  const response = await fetch(`${BASE_API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, remember }),
  }).catch(() => {
    throw new Error('Unable to contact the server.');
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.message || 'Sign-in failed.');

  clearSession();
  (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(body));
  return body;
}

// App.jsx registers what to do when the server says the token is no longer valid (401).
let handleSignedOut = () => {};

export function onSignedOut(callback) {
  handleSignedOut = callback;
}

export function signalSignedOut() {
  clearSession();
  handleSignedOut();
}
