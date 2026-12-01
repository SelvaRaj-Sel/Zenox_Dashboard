import React, { useMemo, useState } from 'react';
import {
  LuTerminal,
  LuX,
  LuPause,
  LuPlay,
  LuTrash2,
  LuSearch,
  LuWifi,
  LuWifiOff,
  LuRadio,
} from 'react-icons/lu';

function formatTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('en-IN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const MqttStreamDrawer = ({
  isOpen,
  onClose,
  messages,
  brokerStatus,
  socketConnected,
  paused,
  setPaused,
  clearMessages,
}) => {
  const [topicFilter, setTopicFilter] = useState('');

  const filteredMessages = useMemo(() => {
    const q = topicFilter.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (msg) =>
        msg.topic?.toLowerCase().includes(q) ||
        msg.raw?.toLowerCase().includes(q)
    );
  }, [messages, topicFilter]);

  if (!isOpen) return null;

  const isBrokerConnected = brokerStatus?.state === 'connected';
  const isError = brokerStatus?.state === 'error' || brokerStatus?.state === 'offline';

  return (
    <section
      aria-label="Live MQTT Broker Stream"
      className="pointer-events-auto fixed bottom-16 left-6 md:left-24 z-[1250] w-[600px] max-w-[calc(100vw-3rem)] h-[380px] max-h-[calc(100dvh-10rem)] flex flex-col rounded-2xl border border-[#D5DDCB] bg-[#FFF9EC]/95 backdrop-blur-xl text-[#494354] shadow-[0_20px_50px_rgba(73,67,84,0.25)] overflow-hidden"
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#D5DDCB] bg-white/60">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-[#7560AD]/10 text-[#7560AD] shrink-0">
            <LuTerminal className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold tracking-tight text-[#494354]">
                Live MQTT Broker Stream
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                  isBrokerConnected
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : isError
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {isBrokerConnected ? (
                  <LuWifi className="w-3 h-3" />
                ) : (
                  <LuWifiOff className="w-3 h-3" />
                )}
                {brokerStatus?.state || 'connecting'}
              </span>
            </div>
            <p className="text-[11px] text-[#716B7A] font-mono truncate">
              {brokerStatus?.brokerUrl || 'mqtts://mqtt.sfia.in:8883'} · topic:{' '}
              <span className="font-bold text-[#7560AD]">
                {brokerStatus?.topic || '#'}
              </span>
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPaused(!paused)}
            title={paused ? 'Resume stream' : 'Pause stream'}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              paused
                ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                : 'bg-white text-[#494354] border-[#D5DDCB] hover:bg-black/5'
            }`}
          >
            {paused ? <LuPlay className="w-3.5 h-3.5" /> : <LuPause className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={clearMessages}
            title="Clear messages"
            className="flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-[#D5DDCB] text-[#716B7A] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <LuTrash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close MQTT stream"
            className="flex items-center justify-center w-8 h-8 rounded-lg bg-black/5 hover:bg-black/10 text-[#494354] transition-colors cursor-pointer"
          >
            <LuX className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="px-4 py-2 border-b border-[#D5DDCB]/70 bg-white/40 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 bg-white/80 border border-[#D5DDCB] rounded-xl px-3 py-1.5">
          <LuSearch className="w-3.5 h-3.5 text-[#716B7A]" />
          <input
            type="text"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            placeholder="Filter by topic or payload value..."
            className="w-full bg-transparent text-xs text-[#494354] placeholder-[#716B7A] focus:outline-none font-medium"
          />
        </div>
        <span className="text-[11px] font-bold text-[#716B7A] whitespace-nowrap">
          {filteredMessages.length} msg{filteredMessages.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-[#161922] text-[#E6E9F0] font-mono text-xs">
        {!socketConnected && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-300 text-[11px]">
            Socket.IO disconnected from backend ({import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000'}). Start backend server (`node src/server.js`) to receive live broker data.
          </div>
        )}

        {brokerStatus?.error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-300 text-[11px]">
            Broker Error: {brokerStatus.error}
          </div>
        )}

        {filteredMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-[#929BB1] px-4 py-8">
            <LuRadio className="w-7 h-7 mb-2 text-[#7560AD] animate-pulse" />
            <p className="font-semibold text-[#D5D9E4]">
              {isBrokerConnected
                ? 'Listening for incoming MQTT messages...'
                : 'Connecting to MQTT broker...'}
            </p>
            <p className="text-[11px] mt-1 text-[#929BB1]">
              Any raw data published to <span className="text-emerald-400">{brokerStatus?.topic || '#'}</span> will appear here in real time.
            </p>
          </div>
        ) : (
          filteredMessages.map((msg) => (
            <div
              key={msg.id}
              className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 hover:border-[#7560AD]/60 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#7560AD]/25 text-[#C9B8F5] font-bold text-[11px] break-all">
                  {msg.topic}
                </span>
                <span className="text-[10px] text-[#929BB1] shrink-0">
                  {formatTime(msg.receivedAt)}
                </span>
              </div>

              {msg.parsed && typeof msg.parsed === 'object' ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(msg.parsed).map(([key, val]) => (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] border border-white/10 px-2 py-0.5 text-[11px]"
                      >
                        <span className="text-[#929BB1]">{key}:</span>
                        <span className="text-emerald-300 font-semibold">
                          {typeof val === 'object' ? JSON.stringify(val) : String(val)}
                        </span>
                      </span>
                    ))}
                  </div>
                  <div className="text-[10px] text-[#929BB1] break-all opacity-80">
                    {msg.raw}
                  </div>
                </div>
              ) : (
                <div className="text-emerald-300 font-semibold break-all text-xs">
                  {msg.raw}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
};

export default MqttStreamDrawer;
