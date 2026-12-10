import { useEffect, useState } from 'react';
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

// Plant details card shown on the right of the Dashboard map when a pin is clicked.
// Colours like text-ink-body, border-line, bg-card are theme tokens from src/index.css.

// Live tag values in this card refresh at most once every UI_REFRESH_MS.
const UI_REFRESH_MS = 2 * 1000;

// Status chip colours: same style as the status chips in the navbar.
const STATUS_THEME = {
  online: { label: 'Online', strip: 'bg-emerald-500', chip: 'bg-emerald-50 border-emerald-200 text-emerald-700', dot: 'bg-emerald-500', pulse: true },
  warning: { label: 'Warning', strip: 'bg-amber-500', chip: 'bg-amber-50 border-amber-200 text-amber-700', dot: 'bg-amber-500' },
  fault: { label: 'Fault', strip: 'bg-rose-500', chip: 'bg-rose-50 border-rose-200 text-rose-700', dot: 'bg-rose-500', pulse: true },
  offline: { label: 'Offline', strip: 'bg-slate-400', chip: 'bg-slate-100 border-slate-200 text-slate-600', dot: 'bg-slate-400' },
};

// Colours for an alarm (fault = rose, warning = amber) when it has active bits.
const ALARM_TONES = {
  rose: { box: 'bg-rose-50 border-rose-200 hover:border-rose-400', dot: 'bg-rose-500', text: 'text-rose-700', strip: 'bg-rose-500', item: 'bg-rose-50 border-rose-200 text-rose-700' },
  amber: { box: 'bg-amber-50 border-amber-200 hover:border-amber-400', dot: 'bg-amber-500', text: 'text-amber-700', strip: 'bg-amber-500', item: 'bg-amber-50 border-amber-200 text-amber-800' },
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

// Small round status dot; `pulse` adds the blinking ring used in the navbar chips.
function StatusDot({ className, pulse }) {
  return (
    <span className="relative flex size-2">
      {pulse && <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-75 ${className}`} />}
      <span className={`relative inline-flex size-2 rounded-full ${className}`} />
    </span>
  );
}

function SectionTitle({ children }) {
  return <h3 className="text-xs font-bold uppercase tracking-wider text-ink-soft">{children}</h3>;
}

// Half-circle gauge for purity. The scale runs GAUGE_MIN..GAUGE_MAX % so small changes are visible.
const GAUGE_MIN = 80;
const GAUGE_MAX = 100;
const GAUGE_LABELS = [80, 85, 90, 95, 100];

function DialGauge({ value }) {
  const fraction = Math.max(0, Math.min(1, (Number(value) - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN)));
  // Geometry of the drawing (SVG units): centre point and radius of the arc.
  const cx = 100;
  const cy = 100;
  const r = 80;
  const pointAt = (f, radius) => {
    const angle = Math.PI * (1 - f);
    return [cx + radius * Math.cos(angle), cy - radius * Math.sin(angle)];
  };
  const arc = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const ticks = Array.from({ length: 21 }, (_, i) => i / 20); // one tick per 1 %

  return (
    <svg viewBox="0 0 200 112" className="w-full max-w-56" role="img" aria-label={`Purity ${value}%`}>
      {/* Grey track + coloured part up to the value */}
      <path d={arc} fill="none" strokeWidth="12" strokeLinecap="round" className="stroke-slate-200" />
      <path
        d={arc}
        fill="none"
        strokeWidth="12"
        strokeLinecap="round"
        pathLength="100"
        strokeDasharray={`${fraction * 100} 100`}
        className="stroke-brand-sky transition-all duration-500"
      />

      {/* Tick marks: long every 5 %, short every 1 % */}
      {ticks.map((f, i) => {
        const major = i % 5 === 0;
        const [x1, y1] = pointAt(f, r - 12);
        const [x2, y2] = pointAt(f, r - (major ? 22 : 17));
        return (
          <line
            key={f}
            x1={x1} y1={y1} x2={x2} y2={y2}
            strokeWidth={major ? 2 : 1}
            strokeLinecap="round"
            className={major ? 'stroke-ink-soft' : 'stroke-slate-300'}
          />
        );
      })}

      {GAUGE_LABELS.map((label) => {
        const [x, y] = pointAt((label - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN), r - 32);
        return (
          <text key={label} x={x} y={y + 3} textAnchor="middle" fontSize="9" fontWeight="700" className="fill-ink-muted">
            {label}
          </text>
        );
      })}

      {/* Needle: drawn pointing left, then rotated to the value */}
      <g
        className="transition-transform duration-500"
        style={{ transform: `rotate(${fraction * 180}deg)`, transformOrigin: `${cx}px ${cy}px` }}
      >
        <path d={`M ${cx} ${cy - 3} L ${cx - r + 30} ${cy} L ${cx} ${cy + 3} Z`} className="fill-ink-body" />
      </g>
      <circle cx={cx} cy={cy} r="7" className="fill-ink-body" />
      <circle cx={cx} cy={cy} r="3" className="fill-brand-sky" />
    </svg>
  );
}

// One alarm register as a row: green "Normal" when 0, coloured "Risk" when any bit is set.
// An active row is a button that opens the list of active bits beside the card.
function AlarmLamp({ title, names, tone, selected, onOpen }) {
  const active = names.length > 0;
  const styles = ALARM_TONES[tone];

  const content = (
    <span className="flex items-center gap-2.5">
      <StatusDot className={active ? styles.dot : 'bg-emerald-500'} pulse={active} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-xs font-bold uppercase tracking-wide text-ink-soft">{title}</span>
        <span className={`block text-sm font-bold ${active ? styles.text : 'text-emerald-700'}`}>
          {active ? `Risk · ${names.length} active` : 'Normal'}
        </span>
      </span>
      {active && <LuChevronLeft className={`size-4 shrink-0 ${styles.text}`} />}
    </span>
  );

  if (!active) {
    return <div className="rounded-xl border border-line bg-white px-3 py-2.5">{content}</div>;
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={selected}
      title={`Show active ${title.toLowerCase()} bits`}
      className={`w-full rounded-xl border px-3 py-2.5 transition-colors cursor-pointer ${styles.box} ${selected ? 'ring-2 ring-brand-purple/40' : ''}`}
    >
      {content}
    </button>
  );
}

// Panel to the left of the card, listing the active bits of one alarm register.
function AlarmBitsPanel({ title, names, tone, top, onClose }) {
  const styles = ALARM_TONES[tone];
  return (
    <aside
      data-detail-card
      aria-label={`${title} active bits`}
      style={top ? { top, maxHeight: `calc(100vh - ${top}px - 1.5rem)` } : undefined}
      className="pointer-events-auto fixed top-28 right-104 z-1200 flex max-h-[80vh] w-72 flex-col overflow-hidden rounded-2xl border border-line bg-card text-ink-body shadow-card animate-rise"
    >
      <div className={`h-1 w-full shrink-0 ${styles.strip}`} />
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">{title}</p>
          <p className={`text-sm font-bold ${styles.text}`}>
            {names.length} active bit{names.length > 1 ? 's' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title} bits`}
          className="flex size-7 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-black/5 cursor-pointer"
        >
          <LuX className="size-4" />
        </button>
      </header>
      <ul className="flex-1 space-y-1.5 overflow-y-auto p-3">
        {names.map((name, i) => (
          <li key={`${name}-${i}`} className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold leading-tight wrap-break-word ${styles.item}`}>
            <LuTriangleAlert className="mt-px size-3.5 shrink-0" />
            {name}
          </li>
        ))}
      </ul>
    </aside>
  );
}

// One live value (label on top, number below).
function MetricTile({ name, value, large = false }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <p className="truncate text-xs font-semibold uppercase tracking-wide text-ink-soft" title={name}>{name}</p>
      <p className={`mt-0.5 truncate font-bold tabular-nums text-ink-body ${large ? 'text-xl' : 'text-lg'}`}>{value ?? '–'}</p>
    </div>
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
    // Pressing anywhere outside the card (and its alarm-bits panel) closes it.
    // The map handles its own clicks (pins select, empty map closes, drags do nothing),
    // and areas marked data-keep-detail (search, filters, alert list) pick plants themselves.
    const handlePointerDown = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('[data-detail-card], .leaflet-container, [data-keep-detail]')) return;
      onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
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

  // Split the tags: the two alarm registers, and everything else as plain values.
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

  // Purity gets the gauge with the next two values under it; the rest go in the Live Data grid.
  const purity = metrics.find((m) => /purity/i.test(m.name) && Number.isFinite(Number(m.value)));
  const tiles = metrics.filter((m) => m !== purity);
  const sideTiles = purity ? tiles.slice(0, 2) : [];
  const gridTiles = purity ? tiles.slice(2) : tiles;
  const hasData = metrics.length > 0 || hasAlarmTags;

  return (
    <>
      {panelNames.length > 0 && (
        <AlarmBitsPanel
          title={openAlarm === 'fault' ? 'Fault' : 'Warning'}
          names={panelNames}
          tone={openAlarm === 'fault' ? 'rose' : 'amber'}
          top={top}
          onClose={() => setOpenAlarm(null)}
        />
      )}

      {/* Height follows the content, up to the bottom of the screen (then the body scrolls). */}
      <aside
        data-detail-card
        aria-labelledby="plant-detail-title"
        style={top ? { top, maxHeight: `calc(100vh - ${top}px - 1.5rem)` } : undefined}
        className="pointer-events-auto fixed top-28 right-6 z-1200 flex max-h-[80vh] w-96 max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-2xl border border-line bg-card text-ink-body shadow-card animate-rise"
      >
        {/* Status colour strip */}
        <div className={`h-1 w-full shrink-0 ${theme.strip}`} />

        {/* Header: name, location, status, last update */}
        <header className="border-b border-line px-5 pb-4 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="plant-detail-title" className="truncate text-xl font-bold tracking-tight">{plant.name}</h2>
              {plant.location && (
                <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-soft">
                  <LuMapPin className="size-3.5 shrink-0" />
                  {plant.location}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close plant details"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-black/5 cursor-pointer"
            >
              <LuX className="size-4" />
            </button>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <span className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold uppercase ${theme.chip}`}>
              <StatusDot className={theme.dot} pulse={theme.pulse} />
              {theme.label}
            </span>
            <span className="flex items-center gap-1 text-xs text-ink-soft">
              <LuClock className="size-3.5" />
              {plant.lastSeenText || 'Waiting for data…'}
            </span>
          </div>
        </header>

        {/* Body (scrolls when it is taller than the screen) */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {isOffline && plant.faultReason && (
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-100 p-3 text-xs text-slate-700">
              <LuWifiOff className="mt-0.5 size-4 shrink-0 text-slate-500" />
              <div>
                <p className="font-bold">Communication lost</p>
                <p className="mt-0.5">{plant.faultReason}</p>
                {hasData && <p className="mt-0.5 opacity-80">Values below are the last received.</p>}
              </div>
            </div>
          )}

          {!hasData ? (
            <div className="rounded-xl border border-dashed border-line bg-white p-6 text-center text-xs font-semibold text-ink-soft">
              {isOffline && plant.faultReason ? 'No data received' : 'Waiting for live data…'}
            </div>
          ) : (
            <div className={`space-y-5 ${isOffline ? 'opacity-60 grayscale' : ''}`}>
              {hasAlarmTags && (
                <section className="space-y-2">
                  <SectionTitle>Alarms</SectionTitle>
                  <div className="grid grid-cols-2 gap-2">
                    <AlarmLamp
                      title="Fault"
                      names={faultNames}
                      tone="rose"
                      selected={openAlarm === 'fault'}
                      onOpen={() => toggleAlarm('fault')}
                    />
                    <AlarmLamp
                      title="Warning"
                      names={warningNames}
                      tone="amber"
                      selected={openAlarm === 'warning'}
                      onOpen={() => toggleAlarm('warning')}
                    />
                  </div>
                  {hasActiveAlarm && plant.vncIp && (
                    <p className="flex items-center gap-2 rounded-xl border border-brand-sky/30 bg-brand-sky/10 px-3 py-2 text-xs text-brand-navy">
                      <LuMonitor className="size-4 shrink-0" />
                      <span>
                        Check your HMI on VNC IP <span className="font-bold tabular-nums">{plant.vncIp}</span>
                      </span>
                    </p>
                  )}
                </section>
              )}

              {purity && (
                <section className="overflow-hidden rounded-xl border border-line bg-white">
                  <div className="flex flex-col items-center px-4 pt-4">
                    <SectionTitle>{purity.name}</SectionTitle>
                    <DialGauge value={purity.value} />
                    <p className="-mt-1 flex items-baseline gap-1 pb-3">
                      <span className="text-4xl font-bold tabular-nums tracking-tight">{purity.value}</span>
                      <span className="text-lg font-semibold text-ink-soft">%</span>
                    </p>
                  </div>

                  {sideTiles.length > 0 && (
                    <div className="grid grid-cols-2 divide-x divide-line border-t border-line text-center">
                      {sideTiles.map((m) => (
                        <MetricTile key={m.name} name={m.name} value={m.value} large />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {gridTiles.length > 0 && (
                <section className="space-y-2">
                  <SectionTitle>Live data</SectionTitle>
                  <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-white">
                    {gridTiles.map((m, i) => (
                      <div
                        key={m.name}
                        className={`${i % 2 === 1 ? 'border-l border-line' : ''} ${i >= 2 ? 'border-t border-line' : ''}`}
                      >
                        <MetricTile name={m.name} value={m.value} />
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
