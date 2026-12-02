export const WARNING_BIT_TAGS = [
  'AIT01_PURITY_TRANSMITTER_FAULTY', 
  'PT01_V_A_PRESSURE_TRANSMITTER_FAULTY',                 
  'PT02_V_B_PRESSURE_TRANSMITTER_FAULTY',                 
  'PT03_O2_PRESSURE_TRANSMITTER_FAULTY',                 
  'AIT01_PURITY_FAULT',                 
  'AIT01_PURITY_WARNING',                 
  'FILTER_ELEMENT_OVERDUE',                   
];


export const FAULT_BIT_TAGS = [
  '[FAULT BIT 0]', 
  '[FAULT BIT 1]', 
  '[FAULT BIT 2]', 
  '[FAULT BIT 3]', 
  '[FAULT BIT 4]', 
  '[FAULT BIT 5]', 
  '[FAULT BIT 6]', 
  '[FAULT BIT 7]', 
  '[FAULT BIT 8]', 
  '[FAULT BIT 9]', 
  '[FAULT BIT 10]',
  '[FAULT BIT 11]', 
  '[FAULT BIT 12]', 
  '[FAULT BIT 13]', 
  '[FAULT BIT 14]', 
  '[FAULT BIT 15]', 
];


export const ALARM_WARNING_TAG = 'Alarm warning';
export const ALARM_SHUTDOWN_TAG = 'Alarm Shutdown';

function normalizeTag(name) {
  return String(name ?? '').toLowerCase().replace(/[\s_-]+/g, '');
}

export function isAlarmWarningTag(name) {
  return normalizeTag(name) === normalizeTag(ALARM_WARNING_TAG);
}


export function decodeWarningBits(value, tags = WARNING_BIT_TAGS) {
  const num = Number(Array.isArray(value) ? value[0] : value);
  if (!Number.isFinite(num) || num <= 0) return [];
  const bits = Math.trunc(num) & 0xffff;
  const names = [];
  for (let i = 0; i < 16; i += 1) {
    if (bits & (1 << i)) names.push(tags[i] || `Bit ${i}`);
  }
  return names;
}



function findActiveBits(source, registerName, tags) {
  if (!source || typeof source !== 'object') return [];
  const key = normalizeTag(registerName);
  for (const [name, value] of Object.entries(source)) {
    if (normalizeTag(name) === key) return decodeWarningBits(value, tags);
  }
  return [];
}

export function findActiveWarnings(source, tags = WARNING_BIT_TAGS) {
  return findActiveBits(source, ALARM_WARNING_TAG, tags);
}

export function findActiveFaults(source, tags = FAULT_BIT_TAGS) {
  return findActiveBits(source, ALARM_SHUTDOWN_TAG, tags);
}
