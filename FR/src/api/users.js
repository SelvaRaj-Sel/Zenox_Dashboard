import { BASE_API_URL, request } from './http';

const API = `${BASE_API_URL}/users`;

export const ROLES = { SUPER_ADMIN: 'superadmin', ADMIN: 'admin', USER: 'user' };

export function getUsers() {
  return request(API);
}

/** Super admins only. user = { username, password, role: 'admin' | 'user' } */
export function createUser(user) {
  return request(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(user),
  });
}

/** Super admins only. */
export function deleteUser(id) {
  return request(`${API}/${id}`, { method: 'DELETE' });
}
