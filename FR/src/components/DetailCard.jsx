import React, { useEffect } from 'react';
import {
  LuX,
  LuExternalLink,
  LuActivity,
  LuCpu,
  LuClock,
  LuTriangleAlert,
} from 'react-icons/lu';
import { extractPlcTags } from '../hooks/useLiveTelemetry';
import { useThrottledValue } from '../hooks/useThrottledValue';

// Live tag values in this card refresh at most once every 15 seconds.

const UI_REFRESH_MS = 15 * 1000;

// Returns the tag's raw numeric value as decimal text (never ASCII).
// `decimals` = 1 -> "452.98" becomes "453.0", "1.65" becomes "1.7"; null -> number shown as received.
function formatTagValue(tagInfo, decimals) {
  const value =
    tagInfo && typeof tagInfo === 'object'
      ? tagInfo.raw !== undefined
        ? tagInfo.raw
        : tagInfo.display
      : tagInfo;
  if (value === null || value === undefined || value === '') return null;

  const formatOne = (item) => {
    const num = typeof item === 'number' ? item : Number(String(item).trim());
    if (!Number.isFinite(num)) return String(item);
    // Always one decimal place, including ".0": 99 -> "99.0", 1.65 -> "1.7"
    return decimals === null ? String(num) : num.toFixed(decimals);
  };

  // Multi-register arrays arrive joined as "a, b, c"
  return typeof value === 'string' && value.includes(',')
    ? value.split(',').map(formatOne).join(', ')
    : formatOne(value);
}

const DetailCard = ({ plant, onClose, onViewDiagnostics }) => {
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

  // Derive status details from Dashboard's 122s MQTT watchdog
  const status = plant.status || 'offline';
  const isOnline = status === 'online';
  const isFault = status === 'fault';
  const isWarning = status === 'warning';

  // Telemetry comes only from the clicked plant (computed per plant in Dashboard),
  // so data from a previously selected site never leaks into this card.
  const telemetry = throttledTelemetry || {
    controller: `Siemens S7-1500 (Unit-${plant.id || 1})`,
    mqttStatus: 'Listening',
    mqttPing: 'Waiting for data',
  };

  const plcTags =
    telemetry.rawJson && typeof telemetry.rawJson === 'object'
      ? extractPlcTags(telemetry.rawJson)
      : {};
  const tagEntries = Object.entries(plcTags);

  return (
    <aside
      aria-labelledby="plant-detail-title"
      className="pointer-events-auto fixed top-28 right-6 z-[1200] w-[425px] max-w-[calc(100vw-6rem)] h-[calc(95vh-6.5rem)] flex flex-col rounded-2xl border border-[#D5DDCB]/80 bg-[#FFF9EC]/95 backdrop-blur-xl text-[#494354] shadow-[0_20px_50px_rgba(73,67,84,0.22)] animate-in slide-in-from-right-8 duration-300 overflow-hidden"
    >
      {/* Header */}
      <header className="relative border-b border-[#D5DDCB] px-5 py-4 bg-white/40">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider ${isOnline
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : isFault
                    ? 'bg-rose-50 text-rose-700 border border-rose-200 animate-pulse'
                    : isWarning
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-500' : isFault ? 'bg-rose-500' : isWarning ? 'bg-amber-500' : 'bg-slate-400'
                  }`}
              />
              {isOnline ? 'Online' : isFault ? 'Fault' : isWarning ? 'Warning' : 'Offline'}
            </span>

            {/* {plant.code && (
              <span className="text-[11px] font-semibold text-[#716B7A] bg-[#DDD3EE]/50 px-2 py-0.5 rounded-md border border-[#D5DDCB]">
                {plant.code}
              </span>
            )} */}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close plant details"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-black/5 hover:bg-black/10 text-[#494354] transition-colors cursor-pointer"
          >
            <LuX className="h-4 w-4" />
          </button>
        </div>

        <h2 id="plant-detail-title" className="text-xl font-bold tracking-tight text-[#494354] truncate">
          {plant.name}
        </h2>
        <p className="text-xs text-[#716B7A] flex items-center gap-1.5 mt-0.5 font-medium">
          <span>{plant.location}</span>
        </p>
      </header>

      {/* Scrollable Content Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
       
        {tagEntries.length > 0 ? (
          <div className="bg-white/85 rounded-xl p-3.5 border border-[#7560AD]/30 shadow-sm space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#7560AD] flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : isWarning ? 'bg-amber-500' : isFault ? 'bg-rose-500' : 'bg-slate-400'
                    }`}
                />
                Live Data
              </span>

            </div>

            <div className="grid gap-2">
              {tagEntries.map(([tagName, tagInfo], index) => {
                
                const finalValue = formatTagValue(tagInfo, index < 4 ? 1 : null);

                return (
                  <div
                    key={tagName}
                    className="px-3 py-2.5 rounded-xl shadow-2xs flex items-center justify-between gap-2"
                  >
                    <span className="text-[15px] font-bold uppercase tracking-wider text-[#716B7A] block truncate">
                      {tagName}<span>{""}</span><span className='ml-2'>:</span>
                    </span>
                    <div className="flex items-center gap-2 mt-0.5 min-w-0">

                      {/* Numeric Display Value */}
                      {finalValue !== null && (
                        <span className="text-lg font-extrabold text-[#494354] tabular-nums truncate">
                          {finalValue}
                        </span>
                      )}



                    </div>

                  </div>
                );
              })}
            </div>


          </div>
        ) : (
          <div className="bg-white/60 rounded-xl p-4 border border-dashed border-[#D5DDCB] text-center space-y-1">
            <p className="text-xs font-bold text-[#494354]">
              {plant.faultReason && status === 'offline' ? 'No Data Received' : 'Waiting for Live MQTT Data...'}
            </p>
            
          </div>
        )}

        {/* Status notice: fault (Alarm Shutdown), warning (Alarm warning), offline (no communication) */}
        {plant.faultReason && (
          <div
            className={`rounded-xl p-3 text-xs flex items-start gap-2.5 border ${
              isFault
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : isWarning
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <LuTriangleAlert
              className={`w-5 h-5 shrink-0 mt-0.5 ${isFault ? 'text-rose-600' : isWarning ? 'text-amber-600' : 'text-slate-500'}`}
            />
            <div>
              <p className="font-bold">
                {isFault ? 'Alarm Shutdown' : isWarning ? 'Alarm Warning' : 'Communication Lost'}
              </p>
              <p className="text-[11px] mt-0.5">{plant.faultReason}</p>
            </div>
          </div>
        )}
      </div>


    </aside>
  );
};

export default DetailCard;
