import { useEffect, useRef, useState } from 'react';
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { formatPlantLocation, getPlaceLocation, joinPlantLocation, parseCoordinates, splitPlantLocation } from '../utils/plantLocation';
import { normalizeMapPoint } from '../api/reverseGeocode';

// Plant location form:
// - City / District / State are typed by the user (never auto-filled from the pin).
// - The map pin is optional: click the map, or search a place name / "lat, lng" to place it.
// The parent still receives one `location` string ("City, District, State") plus `coords`.

const inputClass =
  'w-full px-3 py-2 text-sm bg-white border border-[#D5DDCB] rounded-xl text-[#494354] placeholder-[#716B7A] focus:outline-none focus:border-[#7560AD]';

function MapSelection({ coords, onSelect }) {
  const map = useMap();
  useEffect(() => {
    if (coords) map.setView(coords, Math.max(map.getZoom(), 13));
  }, [coords, map]);
  useMapEvents({ click: ({ latlng }) => onSelect([latlng.lat, latlng.lng]) });
  return coords ? <CircleMarker center={coords} radius={9} pathOptions={{ color: '#7560AD', fillOpacity: 0.8 }} /> : null;
}

export default function LocationPicker({ location, coords, onChange }) {
  // The modal remounts this component each time it opens, so the saved location
  // is split into the three fields once here.
  const [address, setAddress] = useState(() => splitPlantLocation(location));
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef(null);
  const cache = useRef(new Map());
  useEffect(() => () => request.current?.abort(), []);

  const cancelSearch = () => {
    request.current?.abort();
    request.current = null;
    setLoading(false);
  };

  const updateAddress = (field, value) => {
    const next = { ...address, [field]: value };
    setAddress(next);
    onChange(joinPlantLocation(next), coords);
  };

  // Pin only: the address fields are left exactly as the user typed them.
  const placePin = (point) => {
    cancelSearch();
    setResults([]);
    setMessage('');
    onChange(joinPlantLocation(address), normalizeMapPoint(point));
  };

  const search = async () => {
    const text = query.trim();

    // "lat, lng" -> pin goes straight there
    const typedCoords = parseCoordinates(text);
    if (typedCoords?.error) {
      cancelSearch();
      setResults([]);
      setMessage(typedCoords.error);
      return;
    }
    if (typedCoords) {
      placePin(typedCoords.coords);
      return;
    }

    if (text.length < 3) {
      setMessage('Enter at least 3 characters, or "lat, lng".');
      return;
    }
    cancelSearch();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setMessage('');
    setResults([]);
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      let places = cache.current.get(text);
      if (!places) {
        const endpoint = import.meta.env.VITE_GEOCODING_URL || 'https://photon.komoot.io/api/';
        const url = new URL(endpoint, window.location.origin);
        url.searchParams.set('q', text);
        url.searchParams.set('limit', '5');
        ['city', 'locality', 'county', 'state'].forEach((layer) => url.searchParams.append('layer', layer));
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('Search failed');
        const data = await response.json();
        if (!Array.isArray(data.features)) throw new Error('Invalid response');
        places = data.features.filter((place) => {
          const point = place.geometry?.coordinates;
          return Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;
        }).map((place) => ({
          label: formatPlantLocation(getPlaceLocation(place.properties)),
          coords: [place.geometry.coordinates[1], place.geometry.coordinates[0]],
        })).filter((place) => place.label);
        cache.current.set(text, places);
      }
      if (request.current !== controller) return;
      setResults(places);
      if (!places.length) setMessage('No places found.');
    } catch {
      if (request.current === controller) setMessage('Search is unavailable. Click the map to place the pin.');
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label htmlFor="plant-city" className="block text-xs font-bold text-[#494354] mb-1">City / Town</label>
          <input id="plant-city" required value={address.city} onChange={(e) => updateAddress('city', e.target.value)}
            placeholder="City" className={inputClass} />
        </div>
        <div>
          <label htmlFor="plant-district" className="block text-xs font-bold text-[#494354] mb-1">District</label>
          <input id="plant-district" value={address.district} onChange={(e) => updateAddress('district', e.target.value)}
            placeholder="District" className={inputClass} />
        </div>
        <div>
          <label htmlFor="plant-state" className="block text-xs font-bold text-[#494354] mb-1">State</label>
          <input id="plant-state" required value={address.state} onChange={(e) => updateAddress('state', e.target.value)}
            placeholder="State" className={inputClass} />
        </div>
      </div>

      <div className="space-y-2">
        <label htmlFor="plant-map-search" className="block text-xs font-bold text-[#494354]">Map Pin</label>
        <div className="flex gap-2">
          <input id="plant-map-search" value={query}
            onChange={(e) => { setQuery(e.target.value); setMessage(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
            placeholder="Search place or lat, lng" className={`min-w-0 flex-1 ${inputClass}`} />
          <button type="button" onClick={search} disabled={loading} className="px-3 py-2 text-xs font-bold bg-[#7560AD] text-white rounded-xl disabled:opacity-50 cursor-pointer">{loading ? 'Searching...' : 'Search'}</button>
        </div>
        {results.length > 0 && <ul aria-label="Place search results" className="max-h-36 overflow-y-auto border border-[#D5DDCB] rounded-xl bg-white">
          {results.map((place, index) => <li key={index}><button type="button" className="w-full text-left px-3 py-2 text-xs hover:bg-[#E8E1F4] cursor-pointer" onClick={() => placePin(place.coords)}>{place.label}</button></li>)}
        </ul>}
        {message && <p role="status" aria-live="polite" className="text-xs text-red-500">{message}</p>}
        <div className="h-52 rounded-xl overflow-hidden border border-[#D5DDCB] relative z-0">
          <MapContainer center={coords || [11.2, 78.5]} zoom={7} style={{ height: '100%', width: '100%' }}>
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <MapSelection coords={coords} onSelect={placePin} />
          </MapContainer>
        </div>
        {coords && (
          <div className="flex justify-end">
            <button type="button" onClick={() => { cancelSearch(); setMessage(''); onChange(joinPlantLocation(address), null); }} className="text-xs font-bold text-red-400 cursor-pointer">Remove pin</button>
          </div>
        )}
      </div>
    </div>
  );
}
