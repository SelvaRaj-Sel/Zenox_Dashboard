// Matches an MQTT topic (and optional parsed JSON payload) to plants.
// NOTE: an identical copy lives in FR/src/utils/plantTopicMatch.js â€” keep both in sync.
//
// Each message goes only to the plant(s) with the single best score, so plants
// that share a code (e.g. "01") or have overlapping names (e.g. "Zenox" vs
// "Zenox/sample01") never receive each other's data.

function normalize(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-/.]+/g, '');
}

export function scorePlantMatch(topic, plant, parsed = null) {
  if (!topic || !plant) return 0;

  const topicLower = String(topic).trim().toLowerCase();
  const topicNorm = normalize(topic);
  if (!topicNorm) return 0;

  const name = plant.name?.trim().toLowerCase() || '';
  const code = plant.code?.trim().toLowerCase() || '';
  const nameNorm = normalize(plant.name);
  const codeNorm = normalize(plant.code);

  // Topic is name + code, e.g. "zenox01" or "srichakratest_01"
  if (nameNorm && codeNorm && (topicNorm === nameNorm + codeNorm || topicNorm === codeNorm + nameNorm)) {
    return 100;
  }

  const parsedName = normalize(parsed?.name ?? parsed?.plantName);
  const parsedCode = normalize(parsed?.code ?? parsed?.plantCode);
  if (parsedName && parsedCode && parsedName === nameNorm && parsedCode === codeNorm) return 95;

  // Topic is exactly the plant name, e.g. "zenox_sample/Test1"
  if ((name && topicLower === name) || (nameNorm && topicNorm === nameNorm)) return 90;
  // Topic is exactly the plant code
  if ((code && topicLower === code) || (codeNorm && topicNorm === codeNorm)) return 80;

  // A topic segment equals the code/name, e.g. "zenox/plants/ZX-001/telemetry"
  const segments = topicLower.split('/').map(normalize).filter(Boolean);
  if (codeNorm && segments.includes(codeNorm)) return 70;
  if (nameNorm && segments.includes(nameNorm)) return 60;

  // Payload identifies the plant
  if (parsedName && parsedName === nameNorm) return 50;
  if (parsedCode && parsedCode === codeNorm) return 40;

  // Loose fallback: topic contains the plant name (longer names win). Codes are
  // never substring-matched â€” short codes like "01" appear in many topics.
  if (nameNorm.length >= 3 && topicNorm.includes(nameNorm)) {
    return 10 + Math.min(nameNorm.length, 29);
  }

  return 0;
}

export function findBestPlantMatches(topic, parsed, plants) {
  const list = plants || [];
  const topicText = String(topic ?? '').trim();

  // 1. Plant has this exact topic saved (Plants.MqttTopic): no guessing needed
  const exact = list.filter((p) => p.mqttTopic && p.mqttTopic.trim() === topicText);
  if (exact.length > 0) return exact;

  // 2. Fallback guess by name/code, only for plants without a saved topic.
  //    A plant with a saved topic never receives data from any other topic.
  let best = 0;
  let matches = [];
  for (const plant of list) {
    if (plant.mqttTopic) continue;
    const score = scorePlantMatch(topic, plant, parsed);
    if (score === 0 || score < best) continue;
    if (score > best) {
      best = score;
      matches = [];
    }
    matches.push(plant);
  }
  return matches;
}
