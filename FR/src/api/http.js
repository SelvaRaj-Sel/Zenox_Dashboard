import { getToken, signalSignedOut } from './auth';

export const BASE_API_URL = import.meta.env.VITE_API_URL;

/**
 * fetch() for our backend: adds the sign-in token, turns error responses into an Error
 * with the server's message, and signs out when the server says the token is no longer valid.
 */
export async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${getToken()}` },
  });

  if (response.status === 401) {
    signalSignedOut();
    throw new Error('Your session has ended. Please sign in again.');
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || 'Unable to contact the server.');
  }

  return response.status === 204 ? null : response.json();
}
