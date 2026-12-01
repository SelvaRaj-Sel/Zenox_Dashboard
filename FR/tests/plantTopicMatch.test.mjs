import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findBestPlantMatches } from '../src/utils/plantTopicMatch.js';

const plants = [
  { id: 11, name: 'srichakratest', code: '01' },
  { id: 10, name: 'Zenox', code: '01' },
  { id: 7, name: 'Zenox/sample01', code: 'zx002' },
  { id: 6, name: 'zenox_sample/Test1', code: 'ZX-001' },
];
const ids = (topic, parsed = null) => findBestPlantMatches(topic, parsed, plants).map((p) => p.id);

test('plants sharing code "01" each get only their own name+code topic', () => {
  assert.deepEqual(ids('zenox01'), [10]);
  assert.deepEqual(ids('srichakratest_01'), [11]);
});

test('exact plant-name topics beat shorter overlapping names', () => {
  assert.deepEqual(ids('Zenox/sample01'), [7]);
  assert.deepEqual(ids('zenox_sample/Test1'), [6]);
});

test('code as a topic segment', () => {
  assert.deepEqual(ids('zenox/plants/ZX-001/telemetry'), [6]);
});

test('short codes are never substring-matched', () => {
  assert.deepEqual(ids('other/device01'), []);
});

const withTopics = [
  { id: 10, name: 'Zenox', code: '01', mqttTopic: 'zenox/ambattur01/data' },
  { id: 11, name: 'srichakratest', code: '01', mqttTopic: 'srichakratest_01' },
  { id: 7, name: 'Zenox/sample01', code: 'zx002' },
];
const topicIds = (topic, parsed = null) => findBestPlantMatches(topic, parsed, withTopics).map((p) => p.id);

test('saved MQTT topic matches exactly', () => {
  assert.deepEqual(topicIds('zenox/ambattur01/data'), [10]);
  assert.deepEqual(topicIds('srichakratest_01'), [11]);
  assert.deepEqual(topicIds('  srichakratest_01 '), [11]);
});

test('plant with a saved topic never receives other topics, even with its name in them', () => {
  assert.deepEqual(topicIds('zenox01'), []);
  assert.deepEqual(topicIds('zenox/ambattur01/alarm'), []);
  assert.deepEqual(topicIds('x', { name: 'srichakratest', code: '01' }), []);
});

test('plants without a saved topic still use name/code matching', () => {
  assert.deepEqual(topicIds('Zenox/sample01'), [7]);
});
