import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AttributionControl, MapContainer, TileLayer, Marker, ZoomControl, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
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

// One cached icon per status. Creating a new L.divIcon on every render made
// react-leaflet call marker.setIcon(), which rebuilt the pin's DOM several times
// a second and swallowed clicks (mousedown/mouseup landed on different elements).
const plantIconCache = {};
const getPlantIcon = (status = 'online') =>
  (plantIconCache[status] ??= createPlantIcon(status));

// Memoized marker: re-renders only when its own position/status/name changes,
// and keeps stable eventHandlers so Leaflet doesn't re-bind click listeners.
const PlantMarker = React.memo(function PlantMarker({ id, coords, status, name, onSelect }) {
  const eventHandlers = useMemo(
    () => ({ click: () => onSelect(id, coords) }),
    [id, coords, onSelect]
  );
  return (
    <Marker position={coords} icon={getPlantIcon(status)} title={name} eventHandlers={eventHandlers} />
  );
});

// ---- Pin clustering -------------------------------------------------------
// Pins closer than CLUSTER_RADIUS_PX on screen are drawn as one numbered bubble
// so they don't overlap. Clicking the bubble zooms in until the pins separate.
// From CLUSTER_OFF_ZOOM onwards every plant is always drawn as its own pin.
const CLUSTER_RADIUS_PX = 40;
const CLUSTER_OFF_ZOOM = 15;

// Bubble colour = most serious status inside it
const STATUS_RANK = { fault: 3, warning: 2, online: 1, offline: 0 };
const STATUS_COLORS = { fault: '#EF4444', warning: '#F59E0B', online: '#10B981', offline: '#64748B' };

const clusterIconCache = {};
const getClusterIcon = (status, count) =>
  (clusterIconCache[`${status}-${count}`] ??= L.divIcon({
    className: 'custom-plant-pin-marker',
    html: `
      <div class="${status === 'fault' ? 'pin-blink-fault' : status === 'warning' ? 'pin-blink-warning' : ''}"
           style="width:34px;height:34px;border-radius:9999px;background:${STATUS_COLORS[status] || STATUS_COLORS.offline};
                  border:3px solid #FFFFFF;box-shadow:0 4px 12px rgba(0,0,0,0.3);color:#FFFFFF;
                  display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;cursor:pointer;">
        ${count}
      </div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  }));

const ClusterMarker = React.memo(function ClusterMarker({ center, bounds, status, count, title }) {
  const map = useMap();
  const eventHandlers = useMemo(
    () => ({
      click: () => {
        map.flyToBounds(bounds, {
          padding: [80, 80],
          maxZoom: CLUSTER_OFF_ZOOM,
          duration: 0.8,
        });
      },
    }),
    [map, bounds]
  );
  return (
    <Marker position={center} icon={getClusterIcon(status, count)} title={title} eventHandlers={eventHandlers} />
  );
});

function ClusteredPlantMarkers({ plants, onSelect }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());

  useEffect(() => {
    const onZoom = () => setZoom(map.getZoom());
    map.on('zoomend', onZoom);
    return () => map.off('zoomend', onZoom);
  }, [map]);

  const groups = useMemo(() => {
    const valid = plants.filter(
      (p) => Array.isArray(p.coords) && p.coords.length === 2 && p.coords.every(Number.isFinite)
    );
    if (zoom >= CLUSTER_OFF_ZOOM) return valid.map((p) => [p]);

    // Greedy grouping in screen pixels at the current zoom
    const result = [];
    for (const plant of valid) {
      const pt = map.project(plant.coords, zoom);
      const group = result.find((g) => g.pt.distanceTo(pt) <= CLUSTER_RADIUS_PX);
      if (group) group.plants.push(plant);
      else result.push({ pt, plants: [plant] });
    }
    return result.map((g) => g.plants);
  }, [plants, zoom, map]);

  return groups.map((group) => {
    if (group.length === 1) {
      const plant = group[0];
      return (
        <PlantMarker
          key={plant.id}
          id={plant.id}
          coords={plant.coords}
          status={plant.status}
          name={plant.name}
          onSelect={onSelect}
        />
      );
    }
    return <PlantClusterGroup key={`cluster-${group.map((p) => p.id).join('-')}`} group={group} />;
  });
}

function PlantClusterGroup({ group }) {
  const ids = group.map((p) => p.id).join('-');
  const coordsKey = group.map((p) => p.coords.join(',')).join('|');
  // Recompute geometry only when membership/positions change, so the
  // bubble's click handler stays stable across the 1s status refresh.
  const { center, bounds } = useMemo(() => {
    const b = L.latLngBounds(group.map((p) => p.coords));
    return { center: b.getCenter(), bounds: b };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, coordsKey]);
  const status = group.reduce(
    (worst, p) => ((STATUS_RANK[p.status] ?? 0) > (STATUS_RANK[worst] ?? 0) ? p.status : worst),
    'offline'
  );
  const title = group.map((p) => `${p.name} (${p.status})`).join('\n');
  return <ClusterMarker center={center} bounds={bounds} status={status} count={group.length} title={title} />;
}

// Enhanced High-Contrast IIoT Pins (Online: Emerald, Fault: Pulsing Amber-Red, Offline: Slate)
const createPlantIcon = (status = 'online') => {
  const width = 22;
  const height = 32;
  const isOnline = status === 'online';
  const isFault = status === 'fault';
  const isWarning = status === 'warning';

  const fillColor = isOnline ? '#10B981' : isFault ? '#EF4444' : isWarning ? '#F59E0B' : '#64748B';
  const pingColor = isOnline ? '#10B981' : isFault ? '#F43F5E' : isWarning ? '#FBBF24' : '#94A3B8';
  const glowShadow = isOnline
    ? 'rgba(16, 185, 129, 0.6)'
    : isFault
    ? 'rgba(239, 68, 68, 0.8)'
    : isWarning
    ? 'rgba(245, 158, 11, 0.7)'
    : 'rgba(100, 116, 139, 0.3)';

  return L.divIcon({
    className: 'custom-plant-pin-marker',
    html: `
      <div class="relative flex flex-col items-center cursor-pointer group">
        <!-- Live status radar ping ripple -->
        <span class="absolute -bottom-1 w-6 h-2 rounded-full ${isFault ? 'animate-ping' : 'animate-pulse'}" style="background-color: ${pingColor}; opacity: 0.6;"></span>
        <span class="absolute -bottom-0.5 w-4 h-1 rounded-full bg-black/40 blur-[1px]"></span>
        
        <div class="relative transition-all duration-200 group-hover:-translate-y-1.5 group-hover:scale-115 ${isFault ? 'pin-blink-fault' : isWarning ? 'pin-blink-warning' : ''}" style="filter: drop-shadow(0 6px 12px ${glowShadow});">
          <svg width="${width}" height="${height}" viewBox="0 0 34 42" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M17 1C8.163 1 1 8.163 1 17C1 28.5 17 41 17 41C17 41 33 28.5 33 17C33 8.163 25.837 1 17 1Z" fill="${fillColor}" stroke="#FFFFFF" stroke-width="2.5"/>
            <circle cx="17" cy="16" r="6" fill="#FFFFFF"/>
            <circle cx="17" cy="16" r="3.2" fill="${fillColor}"/>
          </svg>
        </div>
      </div>
    `,
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
    popupAnchor: [0, -height],
  });
};

const EMPTY_PLANTS = [];

const Dashboard = ({ plants: plantList = EMPTY_PLANTS, onViewDiagnostics }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ONLINE' | 'FAULT' | 'WARNING' | 'OFFLINE'
  const [flyCoord, setFlyCoord] = useState(null);

  // Derived counts for filters and KPI cards
  const counts = useMemo(() => {
    const total = plantList.length;
    const online = plantList.filter((p) => p.status === 'online').length;
    const fault = plantList.filter((p) => p.status === 'fault').length;
    const warning = plantList.filter((p) => p.status === 'warning').length;
    const offline = plantList.filter((p) => p.status === 'offline').length;

    // Calculate total output across online plants (MW)
    const totalMW = plantList.reduce((acc, p) => {
      const mw = parseFloat(p.telemetry?.power || '0');
      return acc + (isNaN(mw) ? 0 : mw);
    }, 0);

    // System health / uptime percentage
    const healthPercent = total > 0 ? (((total - fault) / total) * 100).toFixed(1) : '100.0';

    return { total, online, fault, warning, offline, totalMW: totalMW.toFixed(0) || '163', healthPercent };
  }, [plantList]);

  // Plant for the bottom alert ticker: faults first, then warnings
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

  // Filter plants based on search query and status filter
  const filteredPlants = useMemo(() => {
    return plantList.filter((plant) => {
      const matchesSearch =
        plant.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        plant.location?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        plant.code?.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      if (statusFilter === 'ONLINE') return plant.status === 'online';
      if (statusFilter === 'FAULT') return plant.status === 'fault';
      if (statusFilter === 'WARNING') return plant.status === 'warning';
      if (statusFilter === 'OFFLINE') return plant.status === 'offline';
      return true;
    });
  }, [plantList, searchQuery, statusFilter]);

  const selectedPlant = plantList.find((plant) => plant.id === selectedId) || null;

  const handleMarkerSelect = useCallback((id, coords) => {
    setSelectedId(id);
    setFlyCoord(coords);
  }, []);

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
          filter: hue-rotate(95%) contrast(80%) brightness(82%);
        }
        .dashboard-map .leaflet-control-attribution {
          background: rgba(255, 249, 236, 0.9);
          color: #716B7A;
          font-size: 10px;
          padding: 2px 6px;
          border-radius: 6px 0 0 0;
        }
        .dashboard-map .leaflet-control-attribution a {
          color: #645094;
        }
        /* Soft blink for fault / warning pins: the pin only dims slightly
           (opacity 1 -> 0.6) so its red / amber colour stays visible.
           Fault blinks a little faster than warning. */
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
        <div className="pointer-events-auto flex flex-col items-end gap-2 w-full md:w-auto">
          {/* Search Input Box */}
          <div className="bg-[#FFF9EC]/95 backdrop-blur-md border border-[#D5DDCB] shadow-xl rounded-2xl px-4 py-2.5 flex items-center gap-3 w-full">
            <LuSearch className="w-4 h-4 text-[#716B7A]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search plant, PLC or location..."
              className="w-full bg-transparent text-sm text-[#494354] placeholder-[#716B7A] focus:outline-none font-medium"
            />
          </div>

          {/* 5. Filter Chips / Pills */}
          <div className="bg-[#FFF9EC]/90 backdrop-blur-md border border-[#D5DDCB] shadow-md rounded-xl p-1 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-[#7560AD] text-white shadow-sm'
                  : 'text-[#494354] hover:bg-black/5'
              }`}
            >
              All ({counts.total})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ONLINE')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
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
              onClick={() => setStatusFilter('FAULT')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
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
              onClick={() => setStatusFilter('WARNING')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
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
              onClick={() => setStatusFilter('OFFLINE')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                statusFilter === 'OFFLINE'
                  ? 'bg-slate-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Offline ({counts.offline})
            </button>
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
        <MapFlyController targetCoord={flyCoord} />
        <AttributionControl position="bottomright" prefix={false} />
        <ZoomControl position="bottomright" />

        {/* 100% Free OpenStreetMap with CSS Industrial Muted Gray theme (No API key, No watermarks) */}
        <TileLayer
          className="industrial-muted-tiles"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={18}
          
        />

        <ClusteredPlantMarkers plants={filteredPlants} onSelect={handleMarkerSelect} />
      </MapContainer>

      {/* 2. Right-Side Slide-Over Plant Drawer */}
      {selectedPlant && (
        <DetailCard
          key={selectedPlant.id}
          plant={selectedPlant}
          onClose={() => setSelectedId(null)}
          onViewDiagnostics={(p) => {
            if (onViewDiagnostics) {
              onViewDiagnostics(p);
            } else {
              alert(`Navigating to Full Diagnostics for ${p.name} (${p.code || 'PLC-S7-1500'}). Telemetry logs and cycle step records will open.`);
            }
          }}
        />
      )}
    </div>
  );
};

export default Dashboard;
