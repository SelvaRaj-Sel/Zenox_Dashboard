// Map clicks can report longitudes outside [-180, 180] after panning around the
// world; wrap them back. Throws on invalid input.
export function normalizeMapPoint([latitude, longitude]) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90) {
    throw new Error('Invalid map coordinates.');
  }
  return [latitude, ((longitude + 180) % 360 + 360) % 360 - 180];
}

export function formatPlantLocation({ town = '', district = '', state = '' }) {
  return [...new Set([town, district, state].map((part) => part.trim()).filter(Boolean))].join(', ');
}

// Plant form stores the address as three fields (City, District, State) but the
// API/DB keep one `location` string "City, District, State".
export function joinPlantLocation({ city = '', district = '', state = '' }) {
  return [city, district, state].map((part) => part.trim()).filter(Boolean).join(', ');
}

// Best-effort split of a saved location back into the three form fields.
// "A, B, C" -> city A, district B, state C; "A, C" -> city A, state C; "A" -> city A.
export function splitPlantLocation(location) {
  const parts = String(location ?? '').split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return { city: '', district: '', state: '' };
  if (parts.length === 1) return { city: parts[0], district: '', state: '' };
  if (parts.length === 2) return { city: parts[0], district: '', state: parts[1] };
  return {
    city: parts.slice(0, -2).join(', '),
    district: parts[parts.length - 2],
    state: parts[parts.length - 1],
  };
}

// Reads "lat, lng" typed into the location search box. Accepts
//   "13.1143, 80.1548"  "13.1143 80.1548"  "13.1143°N, 80.1548°E"  "33.86 S, 151.2 E"
// Returns { coords: [lat, lng] } for valid coordinates, { error } when it looks like
// coordinates but is out of range, or null when the text is a place name.
const COORD_PART = String.raw`([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([NSEW])?`;
const COORDS_RE = new RegExp(String.raw`^\s*${COORD_PART}\s*[,;\s]\s*${COORD_PART}\s*$`, 'i');

export function parseCoordinates(text) {
  const m = COORDS_RE.exec(String(text ?? ''));
  if (!m) return null;
  const [, latText, latHemi, lngText, lngHemi] = m;
  const signed = (value, hemi) => {
    const n = Number(value);
    return hemi && /[SW]/i.test(hemi) ? -Math.abs(n) : n;
  };
  if ((latHemi && /[EW]/i.test(latHemi)) || (lngHemi && /[NS]/i.test(lngHemi))) {
    return { error: 'Enter latitude first, then longitude (e.g. 13.1143, 80.1548).' };
  }
  const lat = signed(latText, latHemi);
  const lng = signed(lngText, lngHemi);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90) return { error: 'Latitude must be between -90 and 90.' };
  if (!Number.isFinite(lng) || Math.abs(lng) > 180) return { error: 'Longitude must be between -180 and 180.' };
  return { coords: [lat, lng] };
}

export function getPlaceLocation(properties = {}) {
  const isTown = ['city', 'town', 'village', 'hamlet', 'locality'].includes(properties.osm_value);
  return {
    town: (isTown ? properties.name : properties.city) || properties.city || properties.locality || '',
    district: properties.county || (properties.type === 'county' ? properties.name : '') || '',
    state: properties.state || (properties.type === 'state' ? properties.name : '') || '',
  };
}
