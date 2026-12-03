export const WARNING_BIT_TAGS = [
  'AIT-01 Oxygen Analyser Transmitter Fault', 
  'PT-01 Vessel-A Pressure Transmitter Fault',                 
  'PT-02 Vessel-B Pressure Transmitter Fault',                 
  'PT-03 Oxygen Pressure Transmitter Fault',                 
  'AIT-01 Oxygen Purity Fault',                 
  'AIT-01 Oxygen Purity Warning',             
  'AIT-01 Oxygen analyser (NOT READY)',
  'Filter Element Service Over due!',
  'FIT-01 Oxygen Flow Transmitter Fault',
  'FIT-01 Oxygen Flow High-High',
  'FIT-01 Oxygen Flow High',
  'MS-01 Moisture Switch Fault -Duty Mode',
  'RD-01 Dyer Fault-Duty Mode',
  'RD-01 Dewpoint Transmitter Fault -Duty Mode',
  'RD-01 Dewpoint  Fault-Duty Mode',
  'RD-01 Dewpoint  Warning',
  'C-01 Air Compressor Fault-Duty Mode',
  'MS-02 Moisture Switch Fault -Duty Mode',
  'RD-02 Dyer Fault-Duty Mode',
  'RD-02 Dewpoint Transmitter Fault -Duty Mode',
  'RD-02 Dewpoint  Fault-Duty Mode',
  'RD-02 Dewpoint  Warning',
  'C-02 Air Compressor Fault-Duty Mode',
  'Air Package - A Low Pressure Fault-Duty mode',
  'Air Package - B Low Pressure Fault-Duty mode',
  'PT-04 Vessel-C Pressure Transmitter Fault',
  'Air Package - C Low Pressure Fault-Duty mode',
  'VAC-01 Vaccum Pressure low warning'
];


export const FAULT_BIT_TAGS = [
  'MS-01 Moisture Switch Fault -Duty Mode',
  'RD-01 Dyer Fault-Duty Mode',
  'RD-01 Dewpoint Transmitter Fault -Duty Mode',
  'RD-01 Dewpoint  Fault-Duty Mode',
  'C-01 Air Compressor Fault-Duty Mode',
  'Air Package - A Low Pressure Fault-Duty mode',
  'MS-02 Moisture Switch Fault -Duty Mode',
  'RD-02 Dyer Fault-Duty Mode',
  'RD-02 Dewpoint Transmitter Fault -Duty Mode',
  'RD-02 Dewpoint  Fault-Duty Mode',
  'C-02 Air Compressor Fault-Duty Mode',
  'Air Package - B Low Pressure Fault-Duty mode',
  'Both A-B AirPackage Fault _Duty Mode',
  'Air Package - C Low Pressure Fault-Duty mode',
  'VAC-01 Vaccum Pressure low-low fault',
  'VAC-01 Vaccum Pump Fault'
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
