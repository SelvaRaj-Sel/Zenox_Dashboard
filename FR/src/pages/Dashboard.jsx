import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AttributionControl, MapContainer, TileLayer, Marker, ZoomControl, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import smartfixLogo from '../assets/smartfix_logo_cropped.png';
import { LuSearch, LuArrowRight } from 'react-icons/lu';
import DetailCard from '../components/DetailCard';

// Live status/telemetry per plant is computed once in App.jsx (hooks/useLivePlants.js)
// and passed in as `plants`, so Dashboard and All Plants always show the same status.

const WORLD_BOUNDS =L.latLngBounds(
  [-85.0511287798, -180],
  [85.0511287798, 180]
);

function WorldMapLimits() {
  const map = useMap();

  React.useEffect(() => {
    const keepLatitudeInBounds = () => {
      const longitude = map.getCenter().lng;
      map.panInsideBounds([
        [WORLD_BOUNDS.getSouth(), longitude - 180],
        [WORLD_BOUNDS.getNorth(), longitude + 180],
      ], { animate: false });
    };

    const updateLimits = () => {
      const minZoom = map.getBoundsZoom(WORLD_BOUNDS, true);
      map.setMinZoom(minZoom);
      keepLatitudeInBounds();
    };

    updateLimits();
    map.on('resize', updateLimits);
    map.on('moveend', keepLatitudeInBounds);
    return () => {
      map.off('resize', updateLimits);
      map.off('moveend', keepLatitudeInBounds);
    };
  }, [map]);

  return null;
}

// Controller to fly to marker on demand
function MapFlyController({ targetCoord }) {
  const map = useMap();

  useEffect(() => {
    if (targetCoord && Array.isArray(targetCoord) && targetCoord.length === 2) {
      map.flyTo(targetCoord, 12, {
        duration: 1.5,
        easeLinearity: 0.25,
      });
    }
  }, [targetCoord, map]);

  return null;
}

// On first load (after a page refresh), fit the map so every saved pin is visible.
function FitAllPins({ coords }) {
  const map = useMap();
  const fittedRef = useRef(false);

  useEffect(() => {
    if (fittedRef.current || coords.length === 0) return;
    fittedRef.current = true;
    if (coords.length === 1) {
      map.setView(coords[0], 10, { animate: false });
    } else {
      map.fitBounds(coords, { padding: [60, 60], maxZoom: 12, animate: false });
    }
  }, [coords, map]);

  return null;
}

// "Designed & developed by <logo>" box, placed just left of the OpenStreetMap attribution box
// (same row, separate boxes) in the map's bottom-right corner.
function CreditControl() {
  const map = useMap();

  useEffect(() => {
    const control = L.control({ position: 'bottomright' });
    control.onAdd = () => {
      const el = L.DomUtil.create('div', 'map-credit');
      el.innerHTML = `<span>Designed &amp; developed by</span><img class="map-credit-logo" src="${smartfixLogo}" alt="Smartfix" />`;
      L.DomEvent.disableClickPropagation(el);
      return el;
    };
    control.addTo(map);
    const el = control.getContainer();
    // After the other controls mount, sit right after the attribution box so both float on one row.
    const timer = setTimeout(() => {
      const attribution = el.parentNode?.querySelector('.leaflet-control-attribution');
      if (attribution) attribution.after(el);
    }, 0);
    return () => {
      clearTimeout(timer);
      control.remove();
    };
  }, [map]);

  return null;
}

// Reports the map zoom level whenever the user zooms in or out.
function ZoomWatcher({ onZoom }) {
  const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  useEffect(() => onZoom(map.getZoom()), [map, onZoom]);
  return null;
}

const DOT_MAX_ZOOM = 5;
const DOT_SIZES = { 3: 6, 4: 8, 5: 10 }; 
const PIN_SCALE_MIN = 0.5; // at zoom DOT_MAX_ZOOM + 1
const PIN_SCALE_MAX = 1.15; // at zoom >= 13
const PIN_FULL_ZOOM = 13;
const markerLookForZoom = (zoom) => {
  if (zoom <= DOT_MAX_ZOOM) return `dot:${DOT_SIZES[zoom] ?? 6}`;
  const t = Math.max(0, Math.min(1, (zoom - DOT_MAX_ZOOM - 1) / (PIN_FULL_ZOOM - DOT_MAX_ZOOM - 1)));
  return `pin:${Math.round((PIN_SCALE_MIN + t * (PIN_SCALE_MAX - PIN_SCALE_MIN)) * 20) / 20}`;
};

const plantIconCache = {};
const getPlantIcon = (status = 'online', look = 'pin:1') => {
  const [kind, value] = look.split(':');
  const size = Number(value);
  return (plantIconCache[`${status}:${look}`] ??=
    kind === 'dot' ? createDotIcon(status, size) : createPlantIcon(status, size));
};

const STATUS_Z = { fault: 3000, warning: 2000, online: 1000, offline: 0 };
const PlantMarker = React.memo(function PlantMarker({ id, coords, status, name, look, onSelect }) {
  const eventHandlers = useMemo(
    () => ({ click: () => onSelect(id, coords) }),
    [id, coords, onSelect]
  );
  return (
    <Marker
      position={coords}
      icon={getPlantIcon(status, look)}
      title={name}
      zIndexOffset={STATUS_Z[status] ?? 0}
      eventHandlers={eventHandlers}
    />
  );
});


const BASE_PIN_W = 22;
const BASE_PIN_H = 32;
const BASE_HALO_SIZE = 34;

const PIN_STYLES = {
  online: { fill: '#10B981', glow: 'rgba(16,185,129,0.55)' },
  warning: { fill: '#F59E0B', glow: 'rgba(245,158,11,0.7)', halo: 'rgba(245,158,11,0.35)' },
  fault: { fill: '#EF4444', glow: 'rgba(239,68,68,0.8)', halo: 'rgba(239,68,68,0.35)' },
  offline: { fill: '#64748B', glow: 'rgba(100,116,139,0.3)' },
};

const createPlantIcon = (status = 'online', scale = 1) => {
  const st = PIN_STYLES[status] || PIN_STYLES.offline;
  const PIN_W = Math.round(BASE_PIN_W * scale);
  const PIN_H = Math.round(BASE_PIN_H * scale);
  const HALO_SIZE = Math.round(BASE_HALO_SIZE * scale);
  const blink = status === 'fault' ? 'pin-blink-fault' : status === 'warning' ? 'pin-blink-warning' : '';
  // Halo sits around the pin's tip (the real location point)
  const halo = st.halo
    ? `<span class="plant-pin-halo ${blink}"
             style="width:${HALO_SIZE}px;height:${HALO_SIZE}px;left:${(PIN_W - HALO_SIZE) / 2}px;top:${PIN_H - HALO_SIZE / 2}px;
                    background: radial-gradient(circle, ${st.halo} 0%, ${st.halo} 40%, transparent 70%);"></span>`
    : '';
  return L.divIcon({
    className: 'custom-plant-pin-marker',
    html: `
      <div class="plant-pin-wrap" style="width:${PIN_W}px;height:${PIN_H}px;">
        ${halo}
        <div class="plant-pin ${blink}" style="filter: drop-shadow(0 ${Math.max(1, Math.round(4 * scale))}px ${Math.max(2, Math.round(8 * scale))}px ${st.glow});">
          <svg width="${PIN_W}" height="${PIN_H}" viewBox="0 0 34 42" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M17 1C8.163 1 1 8.163 1 17C1 28.5 17 41 17 41C17 41 33 28.5 33 17C33 8.163 25.837 1 17 1Z" fill="${st.fill}" stroke="#FFFFFF" stroke-width="2.5"/>
            <circle cx="17" cy="16" r="6" fill="#FFFFFF"/>
            <circle cx="17" cy="16" r="3.2" fill="${st.fill}"/>
          </svg>
        </div>
      </div>`,
    iconSize: [PIN_W, PIN_H],
    iconAnchor: [PIN_W / 2, PIN_H], // tip of the pin = plant location
    popupAnchor: [0, -PIN_H],
  });
};

// Very zoomed out: a plain dot in the status colour, centred on the plant location.
const createDotIcon = (status = 'online', size = 8) => {
  const st = PIN_STYLES[status] || PIN_STYLES.offline;
  const blink = status === 'fault' ? 'pin-blink-fault' : status === 'warning' ? 'pin-blink-warning' : '';
  const border = size <= 6 ? 1 : 1.5;
  return L.divIcon({
    className: 'custom-plant-pin-marker',
    html: `<span class="plant-dot ${blink}"
                 style="width:${size}px;height:${size}px;background:${st.fill};border:${border}px solid #FFFFFF;
                        box-shadow:0 0 ${size}px ${st.glow};"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
};

const EMPTY_PLANTS = [];

const STATUS_PILL_LABELS = {
  ALL: 'All',
  ONLINE: 'Online',
  FAULT: 'Fault',
  WARNING: 'Warning',
  OFFLINE: 'Offline',
};

const STATUS_DOT_CLASS = {
  online: 'bg-emerald-500',
  fault: 'bg-rose-500',
  warning: 'bg-amber-500',
  offline: 'bg-slate-400',
};


function PlantPickItem({ plant, active, onPick, onHover }) {
  return (
    <button
      type="button"
      // mousedown would blur the search input and close its list before the click lands
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onPick(plant)}
      onMouseEnter={onHover}
      className={`w-full text-left px-4 py-2 flex items-center gap-3 cursor-pointer ${
        active ? 'bg-[#E8E1F4]' : 'hover:bg-[#E8E1F4]/60'
      }`}
    >
      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${STATUS_DOT_CLASS[plant.status] || STATUS_DOT_CLASS.offline}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-[#494354] truncate">{plant.name}</span>
        <span className="block text-[11px] text-[#716B7A] truncate">
          {[plant.location, plant.code].filter(Boolean).join(' · ')}
        </span>
      </span>
      {!plant.coords && <span className="shrink-0 text-[10px] font-semibold text-[#716B7A]">No pin</span>}
    </button>
  );
}

const Dashboard = ({ plants: plantList = EMPTY_PLANTS }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [statusListOpen, setStatusListOpen] = useState(false);

  // The device strip under the pills stays open while the user works with the map or the
  // detail card; clicking the active pill again closes it.
  // The detail card is placed just below the top-right panel (search + pills + device strip),
  // so the strip never covers the card.
  const topRightRef = useRef(null);
  const [cardTop, setCardTop] = useState(112);
  useEffect(() => {
    const el = topRightRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setCardTop(Math.round(el.getBoundingClientRect().bottom + 12));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);
  const [selectedId, setSelectedId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ONLINE' | 'FAULT' | 'WARNING' | 'OFFLINE'
  const [flyCoord, setFlyCoord] = useState(null);
  const [mapZoom, setMapZoom] = useState(parseInt(import.meta.env.VITE_MAP_DEFAULT_ZOOM, 10) || 7);
  const markerLook = markerLookForZoom(mapZoom);

  // Derived counts for filters and KPI cards
  const counts = useMemo(() => {
    const total = plantList.length;
    const online = plantList.filter((p) => p.status === 'online').length;
    const fault = plantList.filter((p) => p.status === 'fault').length;
    const warning = plantList.filter((p) => p.status === 'warning').length;
    const offline = plantList.filter((p) => p.status === 'offline').length;
    return { total, online, fault, warning, offline };
  }, [plantList]);


  const activeFaultPlant = useMemo(() => {
    return (
      plantList.find((p) => p.status === 'fault') ||
      plantList.find((p) => p.status === 'warning') ||
      null
    );
  }, [plantList]);
  const tickerIsWarning = activeFaultPlant?.status === 'warning';
  const tickerCount = tickerIsWarning ? counts.warning : counts.fault;
  const tickerLabel = tickerIsWarning ? 'Warning' : 'Fault';


  const filteredPlants = useMemo(() => {
    return plantList.filter((plant) => {
      if (statusFilter === 'ONLINE') return plant.status === 'online';
      if (statusFilter === 'FAULT') return plant.status === 'fault';
      if (statusFilter === 'WARNING') return plant.status === 'warning';
      if (statusFilter === 'OFFLINE') return plant.status === 'offline';
      return true;
    });
  }, [plantList, statusFilter]);


  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return plantList
      .filter((plant) =>
        [plant.name, plant.location, plant.code, plant.mqttTopic].some((field) =>
          field?.toLowerCase().includes(q)
        )
      )
      .sort((a, b) => {
        const aStarts = a.name?.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.name?.toLowerCase().startsWith(q) ? 0 : 1;
        return aStarts - bStarts || (a.name || '').localeCompare(b.name || '');
      })
      .slice(0, 8);
  }, [plantList, searchQuery]);

  const selectedPlant = plantList.find((plant) => plant.id === selectedId) || null;

  // Pin click only opens the drawer; it does not move or zoom the map.
  const handleMarkerSelect = useCallback((id) => {
    setSelectedId(id);
  }, []);

  const allPinCoords = useMemo(
    () =>
      plantList
        .map((plant) => plant.coords)
        .filter((c) => Array.isArray(c) && c.length === 2 && c.every(Number.isFinite)),
    [plantList]
  );


  const handleSuggestionSelect = (plant) => {
    setSearchQuery(plant.name || '');
    setSuggestionsOpen(false);
    setActiveSuggestion(-1);

    if (!filteredPlants.some((p) => p.id === plant.id)) setStatusFilter('ALL');
    setSelectedId(plant.id);
    if (plant.coords) setFlyCoord(plant.coords);
  };


  const handlePillClick = (filter) => {
    if (filter === statusFilter) {
      setStatusListOpen((open) => !open);
    } else {
      setStatusFilter(filter);
      setStatusListOpen(true);
    }
  };

  const handleStatusListSelect = (plant) => {
    setSelectedId(plant.id);
    if (plant.coords) setFlyCoord(plant.coords);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Escape') {
      setSuggestionsOpen(false);
      setActiveSuggestion(-1);
      return;
    }
    if (!searchSuggestions.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSuggestionsOpen(true);
      setActiveSuggestion((i) => (i + 1) % searchSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSuggestionsOpen(true);
      setActiveSuggestion((i) => (i <= 0 ? searchSuggestions.length - 1 : i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleSuggestionSelect(searchSuggestions[Math.max(0, activeSuggestion)]);
    }
  };

  const handleAlertClick = (faultPlant) => {
    if (faultPlant && faultPlant.coords) {
      setSelectedId(faultPlant.id);
      setFlyCoord(faultPlant.coords);
    }
  };

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#EAEFE6]">
      <style>{`
        .leaflet-container {
          width: 100%;
          height: 100%;
          font-family: inherit;
          background: #e5e5e5;
        }
        /* Muted grayscale filter to make standard OpenStreetMap elegant and low-contrast so green/red pins stand out */
        .industrial-muted-tiles .leaflet-tile {
           filter: invert(100%) hue-rotate(180deg) brightness(90%) contrast(90%) saturate(30%);
        }
        .dashboard-map .leaflet-control-attribution {
          background: rgba(255, 249, 236, 0.9);
          color: #716B7A;
          font-size: 10px;
          height: 28px;
          padding: 0 8px;
          border-radius: 8px 0 0 0;
          display: flex;
          align-items: center;
          line-height: 1;
        }
        .dashboard-map .leaflet-control-attribution a {
          color: #645094;
        }
        /* Soft blink for fault / warning pins: the pin only dims slightly
           (opacity 1 -> 0.6) so its red / amber colour stays visible.
           Fault blinks a little faster than warning. */
        /* Status pin markers */
        .custom-plant-pin-marker { background: transparent; border: none; }
        .plant-pin-wrap { position: relative; cursor: pointer; }
        .plant-pin {
          position: relative;
          transform-origin: 50% 100%;
          transition: transform 150ms ease;
        }
        .plant-pin-wrap:hover .plant-pin { transform: translateY(-3px) scale(1.15); }
        .dashboard-map .leaflet-control.map-credit {
          clear: none; /* same row as the attribution box, to its left */
          margin: 0 6px 0 0;
          height: 28px;
          padding: 0 10px;
          display: flex;
          align-items: center;
          gap: 6px;
          background: rgba(255, 249, 236, 0.9);
          border-radius: 8px 8px 0 0;
          font-size: 10px;
          font-weight: 600;
          color: #494354;
          line-height: 1;
          white-space: nowrap;
        }
        .map-credit-logo {
          height: 18px; /* cropped logo, width follows its own ratio (no stretching) */
          width: auto;
          display: block;
        }
        .plant-dot {
          display: block;
          border-radius: 9999px;
          box-sizing: border-box;
          cursor: pointer;
          transition: transform 150ms ease;
        }
        .plant-dot:hover { transform: scale(1.4); }
        .plant-pin-halo {
          position: absolute;
          border-radius: 9999px;
          pointer-events: none;
        }
        @keyframes pin-blink {
          0%, 100% { opacity: 1; }
          70% { opacity: 0.7; }
        }
        .pin-blink-fault {
          animation: pin-blink 1.2s ease-in-out infinite;
        }
        .pin-blink-warning {
          animation: pin-blink 1.8s ease-in-out infinite;
        }
      `}</style>

      {/* Floating Top Bar (Controls, Stats, Search & Filter Pills) */}
      <div className="absolute top-5 left-6 right-6 z-[1000] flex flex-col md:flex-row items-stretch md:items-start justify-between gap-4 pointer-events-none">

        {/* 1. TOP-LEFT KPI CARD (Fixed Labels & Logical Hierarchy) */}
        <div className="pointer-events-auto bg-[#FFF9EC]/95 backdrop-blur-md border border-[#D5DDCB] shadow-xl rounded-2xl px-5 py-3.5 flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="font-bold text-base text-[#494354] tracking-tight">Live Plant</h1>
              <p className="text-xs text-[#716B7A] font-semibold flex items-center gap-1.5 mt-0.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Online:</span>
                <span className="text-[#494354] font-bold">{counts.online} / {counts.total}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-5 pl-5 border-l border-[#D5DDCB]">
           {counts.warning > 0 && (
              <div className="hidden sm:block">
                <span className="text-[10px] font-bold text-amber-600 uppercase tracking-wider block">Warnings</span>
                <span className="text-base font-extrabold text-amber-600 tracking-tight">{counts.warning} Alert</span>
              </div>
            )}

            {counts.fault > 0 && (
              <div className="hidden sm:block">
                <span className="text-[10px] font-bold text-rose-600 uppercase tracking-wider block">Faults</span>
                <span className="text-base font-extrabold text-rose-600 tracking-tight">{counts.fault} Alert</span>
              </div>
            )}
          </div>
        </div>

        {/* TOP-RIGHT: Search Bar & 5. Filter Pills */}
        <div ref={topRightRef} className="pointer-events-auto flex flex-col items-end gap-2 w-full md:w-auto">
          {/* 5. Filter Chips / Pills: click filters the map and lists the devices in that status */}
          <div className="bg-[#FFF9EC]/90 backdrop-blur-md border border-[#D5DDCB] shadow-md rounded-xl flex flex-col">
          <div className="p-1 flex items-center gap-1">
            <button
              type="button"
              onClick={() => handlePillClick('ALL')}
              className={`px-2 py-1 text-[14px] font-bold rounded-lg transition-all cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-[#7560AD] text-white shadow-sm'
                  : 'text-[#494354] hover:bg-black/5'
              }`}
            >
              All ({counts.total})
            </button>
            <button
              type="button"
              onClick={() => handlePillClick('ONLINE')}
              className={`px-2 py-1 text-[14px] font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                statusFilter === 'ONLINE'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              Online ({counts.online})
            </button>
            <button
              type="button"
              onClick={() => handlePillClick('FAULT')}
              className={`px-2 py-1 text-[14px] font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                statusFilter === 'FAULT'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-rose-700 hover:bg-rose-50'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping"></span>
              Fault ({counts.fault})
            </button>
            <button
              type="button"
              onClick={() => handlePillClick('WARNING')}
              className={`px-2 py-1 text-[14px] font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                statusFilter === 'WARNING'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-amber-700 hover:bg-amber-50'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
              Warning ({counts.warning})
            </button>
            <button
              type="button"
              onClick={() => handlePillClick('OFFLINE')}
              className={`px-2 py-1 text-[14px] font-bold rounded-lg transition-all cursor-pointer ${
                statusFilter === 'OFFLINE'
                  ? 'bg-slate-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Offline ({counts.offline})
            </button>
          </div>

         
          </div>
          
          {/* Search Input Box with suggestion list (does not filter the map) */}
          <div className="relative w-full">
            <div className="bg-[#FFF9EC]/95 backdrop-blur-md border border-[#D5DDCB] shadow-xl rounded-2xl px-4 py-2.5 flex items-center gap-3 w-full">
              <LuSearch className="w-4 h-4 text-[#716B7A] shrink-0" />
              <input
                type="text"
                role="combobox"
                aria-expanded={suggestionsOpen && searchQuery.trim() !== ''}
                aria-controls="plant-search-suggestions"
                aria-autocomplete="list"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSuggestionsOpen(true);
                  setActiveSuggestion(-1);
           
                  if (e.target.value.trim()) setSelectedId(null);
                }}
                onFocus={() => setSuggestionsOpen(true)}
                onBlur={() => setSuggestionsOpen(false)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search plant, PLC or location..."
                className="w-full bg-transparent text-sm text-[#494354] placeholder-[#716B7A] focus:outline-none font-medium"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearchQuery('');
                    setActiveSuggestion(-1);
                  }}
                  className="shrink-0 text-[#716B7A] hover:text-[#494354] text-lg leading-none cursor-pointer"
                >
                  ×
                </button>
              )}
            </div>

            {suggestionsOpen && searchQuery.trim() !== '' && (
              <ul
                id="plant-search-suggestions"
                role="listbox"
                className="absolute left-0 right-0 top-full mt-1.5 max-h-72 overflow-y-auto bg-[#FFF9EC] border border-[#D5DDCB] shadow-xl rounded-2xl py-1.5 z-1100"
              >
                {searchSuggestions.length === 0 ? (
                  <li className="px-4 py-2.5 text-xs text-[#716B7A]">No plants found</li>
                ) : (
                  searchSuggestions.map((plant, index) => (
                    <li key={plant.id} role="option" aria-selected={index === activeSuggestion}>
                      <PlantPickItem
                        plant={plant}
                        active={index === activeSuggestion}
                        onPick={handleSuggestionSelect}
                        onHover={() => setActiveSuggestion(index)}
                      />
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          
        </div>
      </div>

      {/* 4. Bottom / Floating Live Alert Ticker (MQTT Faults) */}
      {activeFaultPlant && (
        <div className="absolute bottom-6 left-6 z-[1000] pointer-events-auto">
          <div
            onClick={() => handleAlertClick(activeFaultPlant)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAlertClick(activeFaultPlant);
            }}
            className={`group flex items-center gap-3 bg-[#FFF9EC]/95 backdrop-blur-md border text-[#494354] px-4 py-2.5 rounded-2xl shadow-xl transition-all cursor-pointer ${
              tickerIsWarning ? 'border-amber-300 hover:border-amber-500' : 'border-rose-300 hover:border-rose-500'
            }`}
          >
            <span className="flex h-3 w-3 relative">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${tickerIsWarning ? 'bg-amber-400' : 'bg-rose-400'}`}></span>
              <span className={`relative inline-flex rounded-full h-3 w-3 ${tickerIsWarning ? 'bg-amber-500' : 'bg-rose-600'}`}></span>
            </span>

            <div className="flex items-center gap-2 text-xs">
              <span className={`font-extrabold uppercase tracking-wide ${tickerIsWarning ? 'text-amber-700' : 'text-rose-700'}`}>
                ⚠️ {tickerCount} {tickerLabel}{tickerCount > 1 ? 's' : ''}:
              </span>
              <span className="font-bold text-[#494354]">{activeFaultPlant.name}</span>
              <span className="text-[#716B7A] hidden sm:inline">
                — {activeFaultPlant.faultReason}
              </span>
            </div>

            <span className="text-xs font-bold text-[#7560AD] flex items-center gap-1 group-hover:translate-x-1 transition-transform pl-1">
              Locate <LuArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      )}

      {/* 3. Map Container with CartoDB Positron Muted Tiles for High Marker Contrast */}
      <MapContainer
        center={[
          parseFloat(import.meta.env.VITE_MAP_DEFAULT_LAT) || 11.1271,
          parseFloat(import.meta.env.VITE_MAP_DEFAULT_LNG) || 78.6569,
        ]}
        zoom={parseInt(import.meta.env.VITE_MAP_DEFAULT_ZOOM, 10) || 7}
        maxZoom={19}
        worldCopyJump={true}
        zoomControl={false}
        attributionControl={false}
        className="dashboard-map w-full h-full z-0"
      >
        <WorldMapLimits />
        <FitAllPins coords={allPinCoords} />
        <ZoomWatcher onZoom={setMapZoom} />
        <MapFlyController targetCoord={flyCoord} />
        <AttributionControl position="bottomright" prefix={false} />
        <CreditControl />
        <ZoomControl position="bottomright" />

    
        <TileLayer
          className="industrial-muted-tiles"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={18}

        />

        {filteredPlants
          .filter((plant) => Array.isArray(plant.coords) && plant.coords.length === 2 && plant.coords.every(Number.isFinite))
          .map((plant) => (
            <PlantMarker
              key={plant.id}
              id={plant.id}
              coords={plant.coords}
              status={plant.status}
              name={plant.name}
              look={markerLook}
              onSelect={handleMarkerSelect}
            />
          ))}
      </MapContainer>

      {/* 2. Right-Side Slide-Over Plant Drawer */}
      {selectedPlant && (
        <DetailCard
          key={selectedPlant.id}
          plant={selectedPlant}
          top={cardTop}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
};

export default Dashboard;
