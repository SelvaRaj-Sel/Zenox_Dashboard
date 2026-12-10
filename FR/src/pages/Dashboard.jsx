import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AttributionControl, MapContainer, TileLayer, Marker, ZoomControl, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import smartfixLogo from '../assets/smartfix_logo_cropped.png';
import '../styles/dashboard-map.css';
import { LuSearch, LuArrowRight, LuChevronDown, LuTriangleAlert } from 'react-icons/lu';
import DetailCard from '../components/DetailCard';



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


// The Dashboard stays mounted while other pages are open (just hidden), so the map
// is never rebuilt. This component:
//   - tells Leaflet to re-measure the map when the Dashboard becomes visible again
//   - smoothly zooms to the filtered plants whenever the status filter changes
function MapFilterView({ visible, filter, coords }) {
  const map = useMap();
  const lastFilterRef = useRef(filter);

  useEffect(() => {
    if (visible) map.invalidateSize({ animate: false });
  }, [visible, map]);

  useEffect(() => {
    if (lastFilterRef.current === filter) return; // only react to a change, not to live updates
    lastFilterRef.current = filter;
    if (coords.length === 0) return;

    map.invalidateSize({ animate: false });
    if (coords.length === 1) {
      map.flyTo(coords[0], 10, { duration: 0.8 });
    } else {
      map.flyToBounds(coords, { padding: [60, 60], maxZoom: 12, duration: 0.8 });
    }
  }, [filter, coords, map]);

  return null;
}

function FitAllPins({ coords, visible }) {
  const map = useMap();
  const fittedRef = useRef(false);

  useEffect(() => {
    // Wait until the map is on screen: a hidden map has no size to fit into.
    if (!visible || fittedRef.current || coords.length === 0) return;
    fittedRef.current = true;
    if (coords.length === 1) {
      map.setView(coords[0], 10, { animate: false });
    } else {
      map.fitBounds(coords, { padding: [60, 60], maxZoom: 12, animate: false });
    }
  }, [coords, map, visible]);

  return null;
}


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

// Clicking empty map space (not a pin, not a drag) closes the detail card.
function MapClickCloser({ onMapClick }) {
  useMapEvents({ click: onMapClick });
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

const Dashboard = ({ plants: plantList = EMPTY_PLANTS, statusFilter = 'ALL', onStatusFilterChange, visible = true }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);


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
  // statusFilter ('ALL' | 'FAULT' | 'WARNING' | 'OFFLINE') is chosen with the chips in the navbar (owned by App.jsx).
  const [flyCoord, setFlyCoord] = useState(null);
  const [mapZoom, setMapZoom] = useState(parseInt(import.meta.env.VITE_MAP_DEFAULT_ZOOM, 10) || 7);
  const markerLook = markerLookForZoom(mapZoom);



  // Every plant with a fault or warning, faults first, for the bottom-left alert list.
  const alertPlants = useMemo(
    () =>
      plantList
        .filter((p) => p.status === 'fault' || p.status === 'warning')
        .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'fault' ? -1 : 1)),
    [plantList]
  );
  const [openAlertId, setOpenAlertId] = useState(null); // alert line whose reason is expanded


  const filteredPlants = useMemo(() => {
    return plantList.filter((plant) => {
      if (statusFilter === 'FAULT') return plant.status === 'fault';
      if (statusFilter === 'WARNING') return plant.status === 'warning';
      if (statusFilter === 'OFFLINE') return plant.status === 'offline';
      return true;
    });
  }, [plantList, statusFilter]);

  // Map positions of the filtered plants, for zooming to them when the filter changes.
  const filteredPinCoords = useMemo(
    () => filteredPlants.filter((plant) => plant.coords).map((plant) => plant.coords),
    [filteredPlants]
  );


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

    if (!filteredPlants.some((p) => p.id === plant.id)) onStatusFilterChange?.('ALL');
    setSelectedId(plant.id);
    if (plant.coords) setFlyCoord(plant.coords);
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
    <div className="relative w-full h-full overflow-hidden bg-[#EAEFE6]">

      
      <div data-keep-detail className="absolute top-[4.75rem] left-6 right-6 z-[1000] flex flex-col md:flex-row items-stretch md:items-start justify-between gap-4 pointer-events-none">

        
        
        {alertPlants.length > 0 && (
        <div className="pointer-events-auto shrink-0 w-65 max-w-full flex flex-col max-h-[45vh] rounded-2xl border border-[#D5DDCB] bg-[#FFF9EC]/95 backdrop-blur-md text-[#494354] shadow-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#E4DFD0] text-xs font-extrabold uppercase tracking-wide">
            <LuTriangleAlert className="h-4 w-4 text-rose-600" />
            <span className="text-[#3F3A4A]">Alerts</span>
            {/* <span className="ml-auto flex items-center gap-2 normal-case tracking-normal">
              {counts.fault > 0 && <span className="text-rose-700">{counts.fault} Fault{counts.fault > 1 ? 's' : ''}</span>}
              {counts.warning > 0 && <span className="text-amber-700">{counts.warning} Warning{counts.warning > 1 ? 's' : ''}</span>}
            </span> */}
          </div>

          <ul className="overflow-y-auto divide-y divide-[#E4DFD0]">
            {alertPlants.map((plant) => {
              const isFault = plant.status === 'fault';
              const isOpen = openAlertId === plant.id;
              const reasons = isFault
                ? [...(plant.activeFaults || []), ...(plant.activeWarnings || [])]
                : plant.activeWarnings || [];
              return (
                <li key={plant.id}>
                  <button
                    type="button"
                    onClick={() => setOpenAlertId(isOpen ? null : plant.id)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-xs hover:bg-[#DDD3EE]/35 transition-colors cursor-pointer"
                  >
                    <span className="relative flex h-2.5 w-2 shrink-0">
                      <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isFault ? 'bg-rose-400' : 'bg-amber-400'}`} />
                      <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${isFault ? 'bg-rose-600' : 'bg-amber-500'}`} />
                    </span>
                    <span className="min-w-0 flex-1 truncate font-bold text-[#3F3A4A]">{plant.name}</span>
                    <span className={`shrink-0 text-[10px] font-extrabold uppercase ${isFault ? 'text-rose-700' : 'text-amber-700'}`}>
                      {isFault ? 'Fault' : 'Warning'}
                    </span>
                    <LuChevronDown className={`h-4 w-4 shrink-0 text-[#716B7A] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-3 pl-6 text-[11px]">
                      {reasons.length > 0 ? (
                        <ul className="space-y-1">
                          {reasons.map((reason, i) => (
                            <li key={`${reason}-${i}`} className={`font-semibold ${isFault && i < (plant.activeFaults || []).length ? 'text-rose-700' : 'text-amber-700'}`}>
                              • {reason}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-semibold text-[#716B7A]">{plant.faultReason || 'No details'}</p>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAlertClick(plant)}
                        className="mt-2 inline-flex items-center gap-1 font-bold text-[#7560AD] hover:underline cursor-pointer"
                      >
                        Locate on map <LuArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

        {/* TOP-RIGHT: search bar (the status filter chips are in the navbar) */}
        <div ref={topRightRef} className="pointer-events-auto flex flex-col items-end gap-2 w-full md:w-96 md:ml-auto">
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
      
      {/* 3. Map Container with CartoDB Positron Muted Tiles for High Marker Contrast */}
      <MapContainer
        center={[
          parseFloat(import.meta.env.VITE_MAP_DEFAULT_LAT),
          parseFloat(import.meta.env.VITE_MAP_DEFAULT_LNG),
        ]}
        zoom={parseInt(import.meta.env.VITE_MAP_DEFAULT_ZOOM, 10)}
        maxZoom={19}
        worldCopyJump={true}
        zoomControl={false}
        attributionControl={false}
        className="dashboard-map w-full h-full z-0"
      >
        <WorldMapLimits />
        <FitAllPins coords={allPinCoords} visible={visible} />
        <MapFilterView visible={visible} filter={statusFilter} coords={filteredPinCoords} />
        <ZoomWatcher onZoom={setMapZoom} />
        <MapClickCloser onMapClick={() => setSelectedId(null)} />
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
