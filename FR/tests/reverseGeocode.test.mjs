import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { normalizeMapPoint, reverseGeocode } from '../src/api/reverseGeocode.js';

let server;
let endpoint;
const requests = [];

before(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    requests.push(url);
    response.setHeader('Content-Type', 'application/json');
    if (url.pathname === '/error') return response.writeHead(429).end('{}');
    if (url.pathname === '/slow') return;
    if (url.pathname === '/invalid') return response.end('{}');
    if (url.pathname === '/empty') return response.end('{"features":[]}');
    const properties = url.pathname === '/partial'
      ? { name: 'Example Factory', state: 'Tamil Nadu' }
      : { name: 'Example Factory', street: 'Main Road', city: 'Hosur', county: 'Krishnagiri', state: 'Tamil Nadu', country: 'India' };
    response.end(JSON.stringify({ features: [{ properties }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  endpoint = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

test('pin sends latitude/longitude and returns only town, district and state', async () => {
  const result = await reverseGeocode([12.735, 77.825], { endpoint });
  assert.deepEqual(result, { location: 'Hosur, Krishnagiri, Tamil Nadu', complete: true });
  assert.equal(requests.at(-1).searchParams.get('lat'), '12.735');
  assert.ok(Math.abs(Number(requests.at(-1).searchParams.get('lon')) - 77.825) < 1e-9);
  assert.equal(requests.at(-1).searchParams.get('limit'), '1');
});

test('partial and missing addresses are explicit instead of inventing details', async () => {
  assert.deepEqual(await reverseGeocode([0, 0], { endpoint: endpoint + '/partial' }), { location: 'Tamil Nadu', complete: false });
  assert.deepEqual(await reverseGeocode([0, 0], { endpoint: endpoint + '/empty' }), { location: '', complete: false });
});

test('wrapped map clicks use valid longitudes and zero coordinates are valid', async () => {
  assert.deepEqual(normalizeMapPoint([0, 437]), [0, 77]);
  assert.deepEqual(normalizeMapPoint([0, -283]), [0, 77]);
  assert.deepEqual(normalizeMapPoint([0, 0]), [0, 0]);
  await reverseGeocode([0, 437], { endpoint });
  assert.equal(requests.at(-1).searchParams.get('lon'), '77');
});

test('service errors and malformed responses reject', async () => {
  await assert.rejects(reverseGeocode([0, 0], { endpoint: endpoint + '/error' }), /lookup failed/);
  await assert.rejects(reverseGeocode([0, 0], { endpoint: endpoint + '/invalid' }), /Invalid location response/);
});

test('timeout and cancellation stop pending lookups', async () => {
  await assert.rejects(reverseGeocode([0, 0], { endpoint: endpoint + '/slow', timeoutMs: 40 }), { name: 'AbortError' });
  const controller = new AbortController();
  const pending = reverseGeocode([0, 0], { endpoint: endpoint + '/slow', signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('invalid coordinates never reach the provider', async () => {
  const count = requests.length;
  await assert.rejects(reverseGeocode([91, 0], { endpoint }), /Invalid map coordinates/);
  await assert.rejects(reverseGeocode([0, NaN], { endpoint }), /Invalid map coordinates/);
  assert.equal(requests.length, count);
});
