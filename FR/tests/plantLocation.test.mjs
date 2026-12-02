import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinPlantLocation, normalizeMapPoint, parseCoordinates, splitPlantLocation } from '../src/utils/plantLocation.js';

test('wrapped map clicks use valid longitudes and zero coordinates are valid', () => {
  assert.deepEqual(normalizeMapPoint([0, 437]), [0, 77]);
  assert.deepEqual(normalizeMapPoint([0, -283]), [0, 77]);
  assert.deepEqual(normalizeMapPoint([0, 0]), [0, 0]);
  assert.throws(() => normalizeMapPoint([91, 0]));
  assert.throws(() => normalizeMapPoint([Number.NaN, 0]));
});

test('city/district/state join into one location and split back', () => {
  const full = { city: 'Ambattur', district: 'Chennai', state: 'Tamil Nadu' };
  assert.equal(joinPlantLocation(full), 'Ambattur, Chennai, Tamil Nadu');
  assert.deepEqual(splitPlantLocation('Ambattur, Chennai, Tamil Nadu'), full);
  // Same city and district are kept (not de-duplicated) so editing round-trips
  assert.equal(joinPlantLocation({ city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu' }), 'Chennai, Chennai, Tamil Nadu');
});

test('missing district and older saved locations', () => {
  assert.equal(joinPlantLocation({ city: 'Guindy', district: ' ', state: 'Tamil Nadu' }), 'Guindy, Tamil Nadu');
  assert.deepEqual(splitPlantLocation('Guindy, Tamil Nadu'), { city: 'Guindy', district: '', state: 'Tamil Nadu' });
  assert.deepEqual(splitPlantLocation('Guindy'), { city: 'Guindy', district: '', state: '' });
  assert.deepEqual(splitPlantLocation('Plot 5, SIDCO, Ambattur, Chennai, Tamil Nadu'), {
    city: 'Plot 5, SIDCO, Ambattur', district: 'Chennai', state: 'Tamil Nadu',
  });
  assert.deepEqual(splitPlantLocation(''), { city: '', district: '', state: '' });
});

test('plain "lat, lng" and space-separated coordinates', () => {
  assert.deepEqual(parseCoordinates('13.1143, 80.1548'), { coords: [13.1143, 80.1548] });
  assert.deepEqual(parseCoordinates('  13.1143 80.1548 '), { coords: [13.1143, 80.1548] });
  assert.deepEqual(parseCoordinates('13.1143,80.1548'), { coords: [13.1143, 80.1548] });
  assert.deepEqual(parseCoordinates('-33.86, 151.2'), { coords: [-33.86, 151.2] });
});

test('degree and hemisphere letters', () => {
  assert.deepEqual(parseCoordinates('13.1143° N, 80.1548° E'), { coords: [13.1143, 80.1548] });
  assert.deepEqual(parseCoordinates('33.86 S, 151.2 E'), { coords: [-33.86, 151.2] });
  assert.deepEqual(parseCoordinates('40.7 N 74.0 W'), { coords: [40.7, -74] });
});

test('out-of-range or swapped values give an error', () => {
  assert.ok(parseCoordinates('95, 80')?.error);
  assert.ok(parseCoordinates('13, 200')?.error);
  assert.ok(parseCoordinates('80.15 E, 13.11 N')?.error);
});

test('place names are not coordinates', () => {
  assert.equal(parseCoordinates('Ambattur, Chennai'), null);
  assert.equal(parseCoordinates('Guindy'), null);
  assert.equal(parseCoordinates('600058'), null);
  assert.equal(parseCoordinates(''), null);
});
