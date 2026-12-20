import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  AppSettings,
  BoothLiveState,
  CameraAdapterId,
  EventRecord,
  SessionRecord,
  TemplateRecord
} from '@koma/shared';
import { api } from '../api';
import { TemplateStudio } from '../components/TemplateStudio';

type OperatorTab = 'monitor' | 'studio' | 'events' | 'gallery' | 'hardware';

export const OperatorPage: React.FC = () => {
  const [tab, setTab] = useState<OperatorTab>('monitor');
  const [boothState, setBoothState] = useState<BoothLiveState | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [qrModalUrl, setQrModalUrl] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2800);
  }, []);

  const refreshAll = useCallback(async () => {
    const [st, evs, tpls, setts] = await Promise.all([
      api.getState(),
      api.listEvents(),
      api.listTemplates(false),
      api.getSettings()
    ]);
    setBoothState(st);
    setEvents(evs);
    setTemplates(tpls);
    setSettings(setts);

    const active = evs.find((e) => e.isActive) || evs[0];
    if (active) {
      setSelectedEventId((prev) => prev || active.id);
      const sess = await api.listSessions(active.id);
      setSessions(sess);
    }
  }, []);

  useEffect(() => {
    refreshAll();
    const socket = io({ query: { role: 'operator' } });
    socketRef.current = socket;

    socket.on('booth:state', (st: BoothLiveState) => setBoothState(st));
    socket.on('events:updated', () => refreshAll());
    socket.on('templates:updated', () => refreshAll());
    socket.on('sessions:updated', () => refreshAll());

    return () => {
      socket.disconnect();
    };
  }, [refreshAll]);

  const activeEvent = events.find((e) => e.isActive) || events[0] || null;
  const selectedEvent = events.find((e) => e.id === selectedEventId) || activeEvent;

  const handleTogglePause = () => {
    const next = !boothState?.paused;
    socketRef.current?.emit('operator:pause', next);
    notify(next ? 'Booth paused — Kiosk showing standby screen' : 'Booth resumed');
  };

  const handleResetKiosk = () => {
    socketRef.current?.emit('operator:reset-kiosk');
    notify('Sent reset command to Kiosk');
  };

  const handleTestShot = async () => {
    await api.testShot();
    notify('Captured test shot successfully');
  };

  const handleTestPrint = async () => {
    const res = await api.testPrint();
    notify(res.simulated ? 'Simulated 4R test print (non-Windows host)' : 'Sent 4R test print to Epson L3256');
    refreshAll();
  };

  const handleReprintSession = async (s: SessionRecord) => {
    const res = await api.printSession(s.id, s.filterId, 1);
    notify(res.simulated ? 'Simulated reprint (non-Windows host)' : 'Reprint sent to Epson L3256');
    refreshAll();
  };

  const handleCreateEvent = async () => {
    const name = window.prompt('New rental event name (e.g., Mark & Joy Wedding):');
    if (!name?.trim()) return;
    const created = await api.createEvent({ name: name.trim() });
    setSelectedEventId(created.id);
    await refreshAll();
    notify(`Created event "${created.name}"`);
  };

  const handleUpdateSelectedEvent = async (patch: Partial<EventRecord>) => {
    if (!selectedEvent) return;
    await api.updateEvent(selectedEvent.id, patch);
    await refreshAll();
    notify('Event settings saved');
  };

  const handleActivateEvent = async () => {
    if (!selectedEvent) return;
    await api.activateEvent(selectedEvent.id);
    await refreshAll();
    notify(`Switched active event to "${selectedEvent.name}"`);
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const updated = await api.updateSettings(patch);
    setSettings(updated);
    await refreshAll();
    notify('Hardware settings updated');
  };

  const navItems: Array<{ id: OperatorTab; label: string }> = [
    { id: 'monitor', label: 'Live Monitor' },
    { id: 'studio', label: 'Template Studio' },
    { id: 'events', label: 'Events' },
    { id: 'gallery', label: 'Gallery' },
    { id: 'hardware', label: 'Hardware & Wi-Fi' }
  ];

  return (
    <div className="min-h-screen bg-[#F8F6F2] text-stone-900 flex flex-col">
      {/* Top Bar */}
      <header className="px-6 py-3.5 border-b border-stone-200 bg-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-stone-900 text-stone-50 flex items-center justify-center font-editorial text-sm">
            K
          </div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm tracking-tight">Koma</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-500">
              Operator Hub
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <a
            href="/kiosk"
            target="_blank"
            rel="noreferrer"
            className="px-3.5 py-1.5 rounded-full border border-stone-200 bg-stone-50 text-xs font-medium text-stone-700 hover:bg-stone-100 transition"
          >
            Open Kiosk ↗
          </a>
          <button
            onClick={() => setTab('events')}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-stone-50 border border-stone-200 text-xs hover:bg-stone-100 transition"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span className="text-stone-500">Event:</span>
            <span className="font-medium text-stone-900">{activeEvent?.name || 'None'}</span>
          </button>
          <button
            onClick={handleTogglePause}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-stone-200 bg-white text-xs font-medium hover:bg-stone-50 transition"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                boothState?.paused ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            {boothState?.paused ? 'Paused' : 'Booth Live'}
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Sidebar */}
        <aside className="md:w-56 border-b md:border-b-0 md:border-r border-stone-200 bg-white p-3 shrink-0 flex flex-col justify-between">
          <nav className="flex md:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap text-left transition ${
                  tab === item.id
                    ? 'bg-stone-900 text-stone-50'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="hidden md:block pt-4 border-t border-stone-200 px-2 space-y-1 text-xs text-stone-500">
            <div className="uppercase tracking-widest text-[10px]">Tablet Kiosk URL</div>
            <div className="font-mono text-[11px] text-stone-800 break-all">
              {boothState?.kioskUrl || 'http://localhost:3000/kiosk'}
            </div>
          </div>
        </aside>

        {/* Content */}
        <main className="flex-1 p-5 sm:p-7 overflow-y-auto">
          <div className="max-w-5xl mx-auto">
            {/* TAB 1: LIVE MONITOR */}
            {tab === 'monitor' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Overview</p>
                    <h1 className="font-editorial text-2xl font-normal">Live Booth Monitor</h1>
                  </div>
                  <span className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-white border border-stone-200">
                    Kiosk Step: <strong className="capitalize">{boothState?.kioskStep || 'welcome'}</strong>
                  </span>
                </div>

                {/* 3 Health Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white border border-stone-200 rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-stone-500 uppercase tracking-wider">Camera</span>
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          boothState?.camera.connected ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            boothState?.camera.connected ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                        />
                        {boothState?.camera.connected ? 'Connected' : 'Fallback'}
                      </span>
                    </div>
                    <div className="font-medium text-sm">
                      {boothState?.camera.model || boothState?.camera.adapter || 'Demo Camera'}
                    </div>
                    <div className="text-xs text-stone-500">
                      {boothState?.camera.error || 'Live View Streaming Ready'}
                    </div>
                  </div>

                  <div className="bg-white border border-stone-200 rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-stone-500 uppercase tracking-wider">Printer</span>
                      <span className="inline-flex items-center gap-1.5 text-emerald-600 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Ready
                      </span>
                    </div>
                    <div className="font-medium text-sm">
                      {boothState?.printer.printerName || 'EPSON L3256 Series'}
                    </div>
                    <div className="flex items-center justify-between text-xs text-stone-500">
                      <span>
                        Paper:{' '}
                        <strong className="text-stone-900 tabular-nums">
                          {boothState?.printer.paperUsed ?? 0}
                        </strong>{' '}
                        / {boothState?.printer.paperLimit ?? 50}
                      </span>
                      <button
                        onClick={async () => {
                          await api.resetPaper();
                          refreshAll();
                          notify('Paper counter reset to 0');
                        }}
                        className="underline hover:text-stone-900"
                      >
                        Refilled
                      </button>
                    </div>
                  </div>

                  <div className="bg-white border border-stone-200 rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-stone-500 uppercase tracking-wider">Tablet Kiosk</span>
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          boothState?.kioskConnected ? 'text-emerald-600' : 'text-stone-400'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            boothState?.kioskConnected ? 'bg-emerald-500' : 'bg-stone-300'
                          }`}
                        />
                        {boothState?.kioskConnected ? 'Online' : 'Waiting'}
                      </span>
                    </div>
                    <div className="font-medium text-sm">Wi-Fi Kiosk Client</div>
                    <div className="text-xs text-stone-500">
                      Sessions today:{' '}
                      <strong className="text-stone-900 tabular-nums">
                        {boothState?.sessionsToday ?? 0}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Live Feed + Quick Controls */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs uppercase tracking-wider text-stone-500">
                        Camera Live Monitor
                      </span>
                      <span className="text-xs text-stone-500">300 DPI Output</span>
                    </div>
                    <div className="relative h-64 rounded-xl bg-[#181716] overflow-hidden flex items-center justify-center">
                      <img
                        src="/api/camera/live"
                        alt="Operator Live Monitor"
                        className="w-full h-full object-cover"
                      />
                      {boothState?.paused && (
                        <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center text-white text-center p-4">
                          <div className="font-editorial text-xl">Booth Paused</div>
                          <p className="text-xs text-white/70 mt-1">
                            Tablet is showing "We’ll Be Right Back"
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-4 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <span className="text-xs uppercase tracking-wider text-stone-500">
                        Quick Controls
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          onClick={handleTestShot}
                          className="px-3.5 py-3 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium hover:bg-stone-100 transition"
                        >
                          Test Shot
                        </button>
                        <button
                          onClick={handleTestPrint}
                          className="px-3.5 py-3 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium hover:bg-stone-100 transition"
                        >
                          Test Print (4R)
                        </button>
                        <button
                          disabled={sessions.length === 0}
                          onClick={() => sessions[0] && handleReprintSession(sessions[0])}
                          className="px-3.5 py-3 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium hover:bg-stone-100 transition disabled:opacity-40"
                        >
                          Reprint Last
                        </button>
                        <button
                          onClick={handleResetKiosk}
                          className="px-3.5 py-3 rounded-xl border border-stone-200 bg-stone-50 text-xs font-medium hover:bg-stone-100 transition"
                        >
                          Reset Kiosk
                        </button>
                      </div>
                    </div>

                    <button
                      onClick={handleTogglePause}
                      className="w-full py-3.5 rounded-full bg-stone-900 text-stone-50 text-xs uppercase tracking-[0.14em] font-medium hover:opacity-90 transition"
                    >
                      {boothState?.paused ? 'Resume Booth' : 'Pause Booth (Refill Paper)'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: TEMPLATE STUDIO */}
            {tab === 'studio' && (
              <TemplateStudio templates={templates} onChanged={refreshAll} onNotify={notify} />
            )}

            {/* TAB 3: EVENTS MANAGER */}
            {tab === 'events' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Rental Profiles</p>
                    <h1 className="font-editorial text-2xl font-normal">Events Manager</h1>
                  </div>
                  <button
                    onClick={handleCreateEvent}
                    className="px-4 py-2 rounded-full bg-stone-900 text-stone-50 text-xs font-medium hover:opacity-90 transition"
                  >
                    + New Event
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-5 space-y-2.5">
                    {events.map((ev) => (
                      <button
                        key={ev.id}
                        onClick={() => setSelectedEventId(ev.id)}
                        className={`w-full text-left p-4 rounded-2xl border transition ${
                          selectedEvent?.id === ev.id
                            ? 'border-stone-900 bg-white'
                            : 'border-stone-200 bg-white/70 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-sm">{ev.name}</span>
                          {ev.isActive && (
                            <span className="px-2.5 py-0.5 rounded-full bg-stone-900 text-stone-50 text-xs">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-stone-500 mt-1">
                          {ev.eventDateLabel || ev.slug} • {ev.mood === 'obsidian' ? 'Obsidian' : 'Ivory'} Mood
                        </div>
                      </button>
                    ))}
                  </div>

                  {selectedEvent && (
                    <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-editorial text-xl font-normal">{selectedEvent.name}</h2>
                        {!selectedEvent.isActive && (
                          <button
                            onClick={handleActivateEvent}
                            className="px-4 py-1.5 rounded-full bg-stone-900 text-stone-50 text-xs font-medium"
                          >
                            Set as Active
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                        <div className="space-y-1.5">
                          <label className="text-stone-500">Welcome Title</label>
                          <input
                            type="text"
                            value={selectedEvent.welcomeTitle}
                            onChange={(e) => handleUpdateSelectedEvent({ welcomeTitle: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-stone-500">Date Label</label>
                          <input
                            type="text"
                            value={selectedEvent.eventDateLabel}
                            onChange={(e) => handleUpdateSelectedEvent({ eventDateLabel: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-stone-500">Kiosk Mood</label>
                          <select
                            value={selectedEvent.mood}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ mood: e.target.value as 'ivory' | 'obsidian' })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
                          >
                            <option value="ivory">Ivory Studio (Light)</option>
                            <option value="obsidian">Obsidian Studio (Dark)</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-stone-500">Countdown Timer</label>
                          <select
                            value={selectedEvent.countdownSec}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ countdownSec: Number(e.target.value) })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
                          >
                            <option value={3}>3 Seconds</option>
                            <option value={5}>5 Seconds</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-stone-500">Max Print Copies</label>
                          <select
                            value={selectedEvent.maxCopies}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ maxCopies: Number(e.target.value) })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
                          >
                            <option value={1}>1 Copy</option>
                            <option value={2}>2 Copies</option>
                            <option value={3}>3 Copies</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-stone-500">Auto-Reset After Print</label>
                          <select
                            value={selectedEvent.resetTimeoutSec}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ resetTimeoutSec: Number(e.target.value) })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
                          >
                            <option value={15}>15 Seconds</option>
                            <option value={20}>20 Seconds</option>
                            <option value={30}>30 Seconds</option>
                          </select>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-stone-200 space-y-2.5 text-xs">
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>Allow Guest Filters &amp; Individual Retakes</span>
                          <input
                            type="checkbox"
                            checked={selectedEvent.allowFiltersRetake}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ allowFiltersRetake: e.target.checked })
                            }
                            className="accent-stone-900 w-4 h-4"
                          />
                        </label>
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>Show QR Code for Digital Copies</span>
                          <input
                            type="checkbox"
                            checked={selectedEvent.qrEnabled}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ qrEnabled: e.target.checked })
                            }
                            className="accent-stone-900 w-4 h-4"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: GALLERY */}
            {tab === 'gallery' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">
                      {activeEvent?.name || 'Active Event'}
                    </p>
                    <h1 className="font-editorial text-2xl font-normal">Session Gallery</h1>
                  </div>
                  <button
                    onClick={async () => {
                      const res = await api.openEventFolder();
                      notify(`Event folder: ${res.path}`);
                    }}
                    className="px-4 py-2 rounded-full border border-stone-300 bg-white text-xs font-medium hover:bg-stone-50 transition"
                  >
                    Open Event Folder ↗
                  </button>
                </div>

                {sessions.length === 0 ? (
                  <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-xs text-stone-500">
                    No completed sessions yet for this event. Open <a href="/kiosk" target="_blank" rel="noreferrer" className="underline text-stone-900">/kiosk</a> to capture your first photo!
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="bg-white border border-stone-200 rounded-2xl p-3 flex flex-col gap-3"
                      >
                        <div className="bg-[#EFECE6] rounded-xl p-2 aspect-[2/3] flex items-center justify-center overflow-hidden">
                          {s.finalUrl ? (
                            <img
                              src={s.finalUrl}
                              alt="Session keepsake"
                              className="max-h-full max-w-full rounded-[2px] shadow-sm bg-white"
                            />
                          ) : (
                            <span className="text-xs text-stone-400">In progress</span>
                          )}
                        </div>
                        <div className="space-y-0.5 text-xs">
                          <div className="font-medium truncate">{s.templateName || 'Keepsake'}</div>
                          <div className="text-stone-500">
                            {new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {s.filterId}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            onClick={() => handleReprintSession(s)}
                            className="py-1.5 rounded-lg border border-stone-200 bg-stone-50 text-xs font-medium hover:bg-stone-100"
                          >
                            Reprint
                          </button>
                          <button
                            disabled={!s.qrUrl}
                            onClick={() => s.qrUrl && setQrModalUrl(s.qrUrl)}
                            className="py-1.5 rounded-lg border border-stone-200 bg-stone-50 text-xs font-medium hover:bg-stone-100 disabled:opacity-40"
                          >
                            QR
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: HARDWARE & WI-FI */}
            {tab === 'hardware' && settings && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">System Setup</p>
                  <h1 className="font-editorial text-2xl font-normal">Hardware &amp; Tablet Pairing</h1>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-5 space-y-5">
                    <div className="space-y-2.5">
                      <div className="text-xs uppercase tracking-wider text-stone-500">
                        Universal Camera Driver
                      </div>
                      {(
                        [
                          {
                            id: 'digicamcontrol',
                            title: 'DSLR USB (digiCamControl)',
                            desc: 'Canon, Nikon & Sony via USB for full-resolution photos + live view.'
                          },
                          {
                            id: 'uvc',
                            title: 'HDMI Capture Card / Webcam (UVC)',
                            desc: 'Universal plug-and-play for any camera with HDMI capture card or webcam.'
                          },
                          {
                            id: 'mock',
                            title: 'Demo Mode (No Camera Required)',
                            desc: 'Use studio sample shots for offline setup and template testing.'
                          }
                        ] as Array<{ id: CameraAdapterId; title: string; desc: string }>
                      ).map((opt) => (
                        <label
                          key={opt.id}
                          className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                            settings.cameraAdapter === opt.id
                              ? 'border-stone-900 bg-stone-50'
                              : 'border-stone-200 hover:bg-stone-50/50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="cameraAdapter"
                            checked={settings.cameraAdapter === opt.id}
                            onChange={() => handleUpdateSettings({ cameraAdapter: opt.id })}
                            className="mt-0.5 accent-stone-900"
                          />
                          <div>
                            <div className="text-sm font-medium">{opt.title}</div>
                            <div className="text-xs text-stone-500">{opt.desc}</div>
                          </div>
                        </label>
                      ))}
                    </div>

                    <div className="pt-4 border-t border-stone-200 space-y-3 text-xs">
                      <div className="text-xs uppercase tracking-wider text-stone-500">
                        Printer Configuration (Windows)
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>Target Printer</span>
                        <select
                          value={settings.printerName}
                          onChange={(e) => handleUpdateSettings({ printerName: e.target.value })}
                          className="px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
                        >
                          {(boothState?.printer.availablePrinters || ['EPSON L3256 Series']).map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Auto-tile two 2×6 strips onto one 4R sheet</span>
                        <input
                          type="checkbox"
                          checked={settings.autoTile2x6}
                          onChange={(e) => handleUpdateSettings({ autoTile2x6: e.target.checked })}
                          className="accent-stone-900 w-4 h-4"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Tablet Pairing QR */}
                  <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 flex flex-col items-center text-center justify-center gap-4">
                    <div className="space-y-1">
                      <div className="text-xs uppercase tracking-wider text-stone-500">
                        Connect Tablet / iPad
                      </div>
                      <div className="font-editorial text-xl">Scan to Open Kiosk</div>
                    </div>
                    <div className="bg-white p-3 rounded-2xl border border-stone-200">
                      <img
                        src={`/api/qr?text=${encodeURIComponent(
                          boothState?.kioskUrl || 'http://localhost:3000/kiosk'
                        )}`}
                        alt="Pair Kiosk QR"
                        className="w-32 h-32"
                      />
                    </div>
                    <div className="px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 font-mono text-xs break-all">
                      {boothState?.kioskUrl || 'http://localhost:3000/kiosk'}
                    </div>
                    <p className="text-xs text-stone-500">
                      Connect your iPad/tablet to the same Wi-Fi or Windows Mobile Hotspot, then scan this QR in Safari or Chrome.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* QR Modal */}
      {qrModalUrl && (
        <div
          onClick={() => setQrModalUrl(null)}
          className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl p-6 max-w-xs w-full text-center space-y-4 shadow-xl"
          >
            <div className="font-editorial text-xl">Digital Copy QR</div>
            <img
              src={`/api/qr?text=${encodeURIComponent(qrModalUrl)}`}
              alt="Session QR"
              className="w-44 h-44 mx-auto"
            />
            <button
              onClick={() => setQrModalUrl(null)}
              className="w-full py-2.5 rounded-full bg-stone-900 text-stone-50 text-xs uppercase tracking-wider"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-full bg-stone-900 text-stone-50 text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
