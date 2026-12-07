import React, { useEffect, useState } from 'react';
import { LuX, LuTriangleAlert, LuClock, LuMapPin, LuWifiOff, LuChevronLeft, LuMonitor } from 'react-icons/lu';
import { extractPlcTags } from '../hooks/useLiveTelemetry';
import { useThrottledValue } from '../hooks/useThrottledValue';
import {
  ALARM_SHUTDOWN_TAG,
  ALARM_WARNING_TAG,
  FAULT_BIT_TAGS,
  WARNING_BIT_TAGS,
  decodeWarningBits,
} from '../utils/alarmWarningBits';

// Live tag values in this card refresh at most once every UI_REFRESH_MS.
const UI_REFRESH_MS = 2 * 1000;

const STATUS_THEME = {
  online: { label: 'Online', strip: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500 animate-pulse', ring: '#10b981' },
  warning: { label: 'Warning', strip: 'bg-amber-500', pill: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500', ring: '#f59e0b' },
  fault: { label: 'Fault', strip: 'bg-rose-500', pill: 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse', dot: 'bg-rose-500', ring: '#f43f5e' },
  offline: { label: 'Offline', strip: 'bg-slate-400', pill: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400', ring: '#94a3b8' },
};

const normalizeTag = (name) => String(name ?? '').toLowerCase().replace(/[\s_-]+/g, '');
const WARNING_KEY = normalizeTag(ALARM_WARNING_TAG);
const SHUTDOWN_KEY = normalizeTag(ALARM_SHUTDOWN_TAG);

function rawTagValue(tagInfo) {
  return tagInfo && typeof tagInfo === 'object'
    ? tagInfo.raw !== undefined
      ? tagInfo.raw
      : tagInfo.display
    : tagInfo;
}

function formatTagValue(tagInfo, decimals) {
  const value = rawTagValue(tagInfo);
  if (value === null || value === undefined || value === '') return null;

  const formatOne = (item) => {
    const num = typeof item === 'number' ? item : Number(String(item).trim());
    if (!Number.isFinite(num)) return String(item);
    // One decimal place, including ".0": 99 -> "99.0", 1.65 -> "1.7"
    return decimals === null ? String(num) : num.toFixed(decimals);
  };

  // Multi-register arrays arrive joined as "a, b, c"
  return typeof value === 'string' && value.includes(',')
    ? value.split(',').map(formatOne).join(', ')
    : formatOne(value);
}

// Dial (speedometer) gauge for purity. Scale GAUGE_MIN..GAUGE_MAX % so small changes are visible.
const GAUGE_MIN = 80;
const GAUGE_MAX = 100;

function DialGauge({ value, color }) {
  const num = Number(value);
  const fraction = Math.max(0, Math.min(1, (num - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN)));
  const cx = 100;
  const cy = 100;
  const r = 80;
  const pointAt = (f, radius) => {
    const angle = Math.PI * (1 - f);
    return [cx + radius * Math.cos(angle), cy - radius * Math.sin(angle)];
  };
  const arc = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const ticks = Array.from({ length: 21 }, (_, i) => i / 20);

  return (
    <svg viewBox="0 0 200 112" className="w-full max-w-55" role="img" aria-label={`Purity ${value}%`}>
      {/* Track + filled arc */}
      <path d={arc} fill="none" stroke="#ECE6D6" strokeWidth="14" strokeLinecap="round" />
      <path
        d={arc}
        fill="none"
        stroke={color}
        strokeWidth="14"
        strokeLinecap="round"
        pathLength="100"
        strokeDasharray={`${fraction * 100} 100`}
        style={{ transition: 'stroke-dasharray 0.6s ease, stroke 0.3s' }}
      />

      {/* Tick marks: major every 5 %, minor every 1 % */}
      {ticks.map((f, i) => {
        const major = i % 5 === 0;
        const [x1, y1] = pointAt(f, r - 13);
        const [x2, y2] = pointAt(f, r - (major ? 24 : 18));
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={major ? '#716B7A' : '#C9C2B3'}
            strokeWidth={major ? 2 : 1}
            strokeLinecap="round"
          />
        );
      })}

      {/* Scale labels */}
      {[0, 0.25, 0.5, 0.75, 1].map((f) => {
        const [x, y] = pointAt(f, r - 34);
        return (
          <text key={f} x={x} y={y + 3} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#9A93A3">
            {GAUGE_MIN + f * (GAUGE_MAX - GAUGE_MIN)}
          </text>
        );
      })}

      {/* Needle (drawn pointing left, rotated to the value) */}
      <g style={{ transform: `rotate(${fraction * 180}deg)`, transformOrigin: `${cx}px ${cy}px`, transition: 'transform 0.6s cubic-bezier(.3,1.4,.5,1)' }}>
        <path d={`M ${cx} ${cy - 3.5} L ${cx - r + 30} ${cy} L ${cx} ${cy + 3.5} Z`} fill="#494354" />
      </g>
      <circle cx={cx} cy={cy} r="8" fill="#494354" />
      <circle cx={cx} cy={cy} r="3.5" fill={color} />
    </svg>
  );
}

const ALARM_TONES = {
  rose: {
    box: 'bg-rose-50 border-rose-300 hover:border-rose-500',
    lamp: 'bg-rose-500 shadow-[0_0_0_4px_rgba(244,63,94,0.18)] animate-pulse',
    text: 'text-rose-700',
    chip: 'bg-white border-rose-200 text-rose-700',
    strip: 'bg-rose-500',
  },
  amber: {
    box: 'bg-amber-50 border-amber-300 hover:border-amber-500',
    lamp: 'bg-amber-500 shadow-[0_0_0_4px_rgba(245,158,11,0.18)]',
    text: 'text-amber-700',
    chip: 'bg-white border-amber-200 text-amber-800',
    strip: 'bg-amber-500',
  },
};

// One alarm register shown as a lamp: green "Normal" when 0, coloured "Risk" when any bit is set.
// An active lamp is a button that opens the bit list in a side panel.
function AlarmLamp({ title, value, names, tone, selected, onOpen }) {
  const active = names.length > 0;
  const styles = ALARM_TONES[tone];

  const content = (
    <div className="flex items-center gap-2.5">
      <span className={`h-3 w-3 rounded-full shrink-0 ${active ? styles.lamp : 'bg-emerald-500 shadow-[0_0_0_4px_rgba(16,185,129,0.15)]'}`} />
      <div className="min-w-0 flex-1 text-left">
        <p className="text-[11.5px] font-extrabold uppercase tracking-wide text-[#3F3A4A] truncate">{title}</p>
        <p className={`text-sm font-extrabold ${active ? styles.text : 'text-emerald-700'}`}>
          {active ? 'Risk' : 'Normal'}
        </p>
      </div>
      {/* <span className="text-[11px] font-semibold tabular-nums text-[#716B7A]" title="Raw register value">
        {value ?? '-'}
      </span> */}
      {active && <LuChevronLeft className={`h-4 w-4 shrink-0 ${styles.text}`} />}
    </div>
  );

  if (!active) {
    return <div className="rounded-xl border p-3 bg-white/80 border-[#E4DFD0]">{content}</div>;
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={selected}
      title={`Show active ${title.toLowerCase()} bits`}
      className={`w-full rounded-xl border p-3 transition-colors cursor-pointer ${styles.box} ${selected ? 'ring-2 ring-offset-1 ring-[#7560AD]/40' : ''}`}
    >
      {content}
    </button>
  );
}

// Side panel, left of the detail card, listing the active bits of one alarm register.
function AlarmBitsPanel({ title, names, tone, top, onClose }) {
  const styles = ALARM_TONES[tone];
  return (
    <aside
      aria-label={`${title} active bits`}
      style={top ? { top, maxHeight: `calc(100vh - ${top}px - 1.5rem)` } : undefined}
      className="pointer-events-auto fixed top-28 right-[calc(1.5rem+445px+0.75rem)] z-[1200] w-[300px] max-h-[calc(95vh-6.5rem)] flex flex-col rounded-2xl border border-[#D5DDCB]/80 bg-[#FFF9EC]/95 backdrop-blur-xl text-[#494354] shadow-[0_20px_50px_rgba(73,67,84,0.22)] animate-in slide-in-from-right-4 duration-200 overflow-hidden"
    >
      <div className={`h-1.5 w-full shrink-0 ${styles.strip}`} />
      <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#E4DFD0]">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#7560AD]">{title}</p>
          <p className={`text-sm font-extrabold ${styles.text}`}>
            {names.length} active bit{names.length > 1 ? 's' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title} bits`}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black/5 hover:bg-black/10 text-[#494354] transition-colors cursor-pointer"
        >
          <LuX className="h-4 w-4" />
        </button>
      </header>
      <ul className="flex-1 overflow-y-auto p-3 space-y-1.5">
        {names.map((name, i) => (
          <li key={`${name}-${i}`} className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs font-bold leading-tight break-words ${styles.chip}`}>
            <LuTriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
            {name}
          </li>
        ))}
      </ul>
    </aside>
  );
}

const DetailCard = ({ plant, onClose, top }) => {
  // Which alarm's bit panel is open ('fault' | 'warning'), remembered per plant so it closes when another plant is selected.
  const [alarmPanel, setAlarmPanel] = useState({ plantId: null, kind: null });
  const openAlarm = alarmPanel.plantId === plant?.id ? alarmPanel.kind : null;
  const setOpenAlarm = (kind) => setAlarmPanel({ plantId: plant?.id, kind });

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const throttledTelemetry = useThrottledValue(
    plant?.telemetry,
    UI_REFRESH_MS,
    (t) => Boolean(t?.rawJson)
  );

  if (!plant) return null;

  // Status comes from the MQTT watchdog in hooks/useLivePlants.js
  const status = STATUS_THEME[plant.status] ? plant.status : 'offline';
  const theme = STATUS_THEME[status];
  const isOffline = status === 'offline';

  // Telemetry comes only from the clicked plant (computed per plant in useLivePlants),
  // so data from a previously selected site never leaks into this card.
  const telemetry = throttledTelemetry || {};
  const plcTags =
    telemetry.rawJson && typeof telemetry.rawJson === 'object'
      ? extractPlcTags(telemetry.rawJson)
      : {};

  
  let warningRaw = null;
  let shutdownRaw = null;
  const metrics = [];
  Object.entries(plcTags).forEach(([name, info], index) => {
    const key = normalizeTag(name);
    if (key === WARNING_KEY) warningRaw = rawTagValue(info);
    else if (key === SHUTDOWN_KEY) shutdownRaw = rawTagValue(info);
    else metrics.push({ name, value: formatTagValue(info, index < 4 ? 1 : null) });
  });

  const warningNames = decodeWarningBits(warningRaw, WARNING_BIT_TAGS);
  const faultNames = decodeWarningBits(shutdownRaw, FAULT_BIT_TAGS);
  const hasAlarmTags = warningRaw !== null || shutdownRaw !== null;
  const hasActiveAlarm = faultNames.length > 0 || warningNames.length > 0;
  const panelNames = openAlarm === 'fault' ? faultNames : openAlarm === 'warning' ? warningNames : [];
  const toggleAlarm = (kind) => setOpenAlarm(openAlarm === kind ? null : kind);

  
  const purity = metrics.find((m) => /purity/i.test(m.name) && Number.isFinite(Number(m.value)));
  const tiles = metrics.filter((m) => m !== purity);
  const sideTiles = purity ? tiles.slice(0, 2) : [];
  const gridTiles = purity ? tiles.slice(2) : tiles;
  const hasData = metrics.length > 0 || hasAlarmTags;

  return (
    <>
    {panelNames.length > 0 && (
      <AlarmBitsPanel
        title={openAlarm === 'fault' ? 'Shutdown' : 'Warning'}
        names={panelNames}
        tone={openAlarm === 'fault' ? 'rose' : 'amber'}
        top={top}
        onClose={() => setOpenAlarm(null)}
      />
    )}
    <aside
      aria-labelledby="plant-detail-title"
      
      style={top ? { top, height: `calc(100vh - ${top}px - 1.5rem)` } : undefined}
      className="pointer-events-auto fixed top-28 right-6 z-[1200] w-[445px] max-w-[calc(100vw-6rem)] h-[calc(95vh-6.5rem)] flex flex-col rounded-2xl border border-[#D5DDCB]/80 bg-[#FFF9EC]/95 backdrop-blur-xl text-[#494354] shadow-[0_20px_50px_rgba(73,67,84,0.22)] animate-in slide-in-from-right-8 duration-300 overflow-hidden"
    >
      {/* Status strip */}
      <div className={`h-1.5 w-full shrink-0 ${theme.strip}`} />

      {/* Header */}
      <header className="px-5 pt-4 pb-3.5 border-b border-[#E4DFD0]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="plant-detail-title" className="text-xl font-extrabold tracking-tight text-[#494354] truncate">
              {plant.name}
            </h2>
            {plant.location && (
              <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-[#716B7A] truncate">
                <LuMapPin className="h-3.5 w-3.5 shrink-0" />
                {plant.location}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plant details"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/5 hover:bg-black/10 text-[#494354] transition-colors cursor-pointer"
          >
            <LuX className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider ${theme.pill}`}>
            <span className={`h-2 w-2 rounded-full ${theme.dot}`} />
            {theme.label}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#716B7A]">
            <LuClock className="h-3.5 w-3.5" />
            {plant.lastSeenText || 'Waiting for data...'}
          </span>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {/* Communication lost */}
        {isOffline && plant.faultReason && (
          <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-100 p-3 text-xs text-slate-700">
            <LuWifiOff className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <div>
              <p className="font-bold">Communication Lost</p>
              <p className="mt-0.5 text-[11px]">{plant.faultReason}</p>
              {hasData && <p className="mt-0.5 text-[11px] opacity-80">Values below are the last received.</p>}
            </div>
          </div>
        )}

        {!hasData ? (
          <div className="rounded-xl border border-dashed border-[#D5DDCB] bg-white/60 p-6 text-center">
            <p className="text-xs font-bold text-[#494354]">
              {isOffline && plant.faultReason ? 'No Data Received' : 'Waiting for Live MQTT Data...'}
            </p>
          </div>
        ) : (
          <div className={`space-y-4 ${isOffline ? 'opacity-60 grayscale-[40%]' : ''}`}>
            {/* Alarm lamps */}
            {hasAlarmTags && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7560AD]">
                  <LuTriangleAlert className="h-3.5 w-3.5" />
                  Alarms
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <AlarmLamp
                    title="Fault"
                    value={shutdownRaw}
                    names={faultNames}
                    tone="rose"
                    selected={openAlarm === 'fault'}
                    onOpen={() => toggleAlarm('fault')}
                  />
                  <AlarmLamp
                    title="Warning"
                    value={warningRaw}
                    names={warningNames}
                    tone="amber"
                    selected={openAlarm === 'warning'}
                    onOpen={() => toggleAlarm('warning')}
                  />
                </div>
                {hasActiveAlarm && plant.vncIp && (
                  <p className="flex items-center gap-2 rounded-xl border border-[#D5DDCB] bg-white/85 px-3 py-2 text-xs font-bold text-[#494354]">
                    <LuMonitor className="h-4 w-4 shrink-0 text-[#7560AD]" />
                    Check your HMI on VNC IP is {plant.vncIp}
                  </p>
                )}
              </section>
            )}

            {/* Purity gauge + key values */}
            {purity && (
              <section className="overflow-hidden rounded-2xl border border-[#E4DFD0] bg-white/85 shadow-sm">
                <div className="flex flex-col items-center px-4 pt-4">
                  <p className="text-[13px] font-extrabold uppercase tracking-[0.14em] text-[#3F3A4A]">{purity.name}</p>
                  <DialGauge value={purity.value} color={theme.ring} />
                  <p className="-mt-1 pb-3 flex items-baseline gap-1">
                    <span className="text-4xl font-extrabold tabular-nums tracking-tight text-[#494354]">{purity.value}</span>
                    <span className="text-lg font-bold text-[#716B7A]">%</span>
                  </p>
                </div>

                {sideTiles.length > 0 && (
                  <div className="grid grid-cols-2 divide-x divide-[#E4DFD0] border-t border-[#E4DFD0] bg-[#FBF7EE]">
                    {sideTiles.map((m) => (
                      <div key={m.name} className="min-w-0 px-4 py-3 text-center">
                        <p className="text-[11.5px] font-extrabold uppercase tracking-wide text-[#3F3A4A] truncate" title={m.name}>
                          {m.name}
                        </p>
                        <p className="mt-0.5 text-xl font-extrabold tabular-nums text-[#494354] truncate">{m.value ?? '-'}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Other live values */}
            {gridTiles.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7560AD]">
                  <span className={`h-2 w-2 rounded-full ${theme.dot}`} />
                  Live Data
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {gridTiles.map((m) => (
                    <div key={m.name} className="min-w-0 rounded-xl border border-[#E4DFD0] bg-white/85 px-3 py-2.5 shadow-2xs">
                      <p className="text-[11.5px] font-extrabold uppercase tracking-wide text-[#3F3A4A] truncate" title={m.name}>
                        {m.name}
                      </p>
                      <p className="mt-0.5 text-lg font-extrabold tabular-nums text-[#494354] truncate">{m.value ?? '-'}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </aside>
    </>
  );
};

export default DetailCard;
