const BASE_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const API = `${BASE_API_URL}/plants`;

function formatPlant(plant) {
  return {
    ...plant,
    addedDate: new Date(plant.createdAt).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
  };
}

async function request(url, options = {}) {
  const response = await fetch(url, options);

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || 'Unable to contact the server.');
  }

  return response.status === 204 ? null : response.json();
}

export async function getPlants() {
  const plants = await request(API);
  return plants.map(formatPlant);
}

export async function createPlant(plant) {
  const saved = await request(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: plant.name,
      code: plant.code || null,
      location: plant.location,
      coords: plant.coords ?? null,
      mqttTopic: plant.mqttTopic || null,
    }),
  });

  return formatPlant(saved);
}
export async function editPlant(id, updatedPlant) {
  const saved = await request(`${API}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updatedPlant),
  });

  return formatPlant(saved);
}

export async function deletePlant(id) {
  await request(`${API}/${id}`, {
    method: 'DELETE',
  });
}