import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  AppSettings,
  BoothLiveState,
  CameraAdapterId,
  EventRecord,
  KioskMood,
  OperatorTheme,
  SessionRecord,
  TemplateRecord
} from '@koma/shared';
import { api } from '../api';
import { KioskCustomizer } from '../components/KioskCustomizer';
import { KomaLogo } from '../components/KomaLogo';
import { TemplateStudio } from '../components/TemplateStudio';

type OperatorTab = 'monitor' | 'kiosk' | 'studio' | 'events' | 'gallery' | 'hardware';

const OPERATOR_THEMES: Array<{ id: OperatorTheme; label: string; swatch: string; ring: string }> = [
  { id: 'ivory', label: 'Ivory (Light)', swatch: '#F8F6F2', ring: '#1C1917' },
  { id: 'sand', label: 'Warm Sand (Light)', swatch: '#E4DCD0', ring: '#231F1D' },
  { id: 'obsidian', label: 'Obsidian (Dark)', swatch: '#141414', ring: '#F5F2ED' },
  { id: 'slate', label: 'Slate (Dark)', swatch: '#1E293B', ring: '#F1F5F9' }
];

const MOOD_LABELS: Record<KioskMood, string> = {
  ivory: 'Ivory',
  sand: 'Warm Sand',
  blush: 'Soft Blush',
  sage: 'Muted Sage',
  obsidian: 'Obsidian'
};

function getInitialOperatorTheme(): OperatorTheme {
  const saved = window.localStorage.getItem('koma-operator-theme');
  if (saved === 'ivory' || saved === 'sand' || saved === 'obsidian' || saved === 'slate') {
    return saved;
  }
  return 'ivory';
}

export const OperatorPage: React.FC = () => {
  const [tab, setTab] = useState<OperatorTab>('monitor');
  const [operatorTheme, setOperatorTheme] = useState<OperatorTheme>(getInitialOperatorTheme);
  const [boothState, setBoothState] = useState<BoothLiveState | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [qrModalUrl, setQrModalUrl] = useState<string | null>(null);
  const [kioskLiveFrame, setKioskLiveFrame] = useState<string | null>(null);
  const [localCamActive, setLocalCamActive] = useState(false);
  const [localCamError, setLocalCamError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  const stopLocalCam = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
  }, []);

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

    if (setts.operatorTheme) {
      setOperatorTheme(setts.operatorTheme);
      window.localStorage.setItem('koma-operator-theme', setts.operatorTheme);
    }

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
    socket.on('operator:kiosk-frame', (frame: string | null) => {
      setKioskLiveFrame(frame);
      if (frame) {
        // Release local webcam automatically if Kiosk is streaming so Windows doesn't lock the camera
        setLocalCamActive(false);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [refreshAll]);

  useEffect(() => {
    if (!localCamActive || tab !== 'monitor') {
      stopLocalCam();
      setLocalCamError(null);
      return;
    }
    let cancelled = false;
    setLocalCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setLocalCamError('Browser camera unavailable on this origin.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setLocalCamError(err?.message || 'Camera in use by another tab or permission denied.');
      });
    return () => {
      cancelled = true;
      stopLocalCam();
    };
  }, [localCamActive, tab, stopLocalCam]);

  const activeEvent = events.find((e) => e.isActive) || events[0] || null;
  const selectedEvent = events.find((e) => e.id === selectedEventId) || activeEvent;

  const handleChangeOperatorTheme = async (theme: OperatorTheme) => {
    setOperatorTheme(theme);
    window.localStorage.setItem('koma-operator-theme', theme);
    try {
      const updated = await api.updateSettings({ operatorTheme: theme });
      setSettings(updated);
      const label = OPERATOR_THEMES.find((t) => t.id === theme)?.label || theme;
      notify(`Operator theme: ${label}`);
    } catch {
      notify('Could not save theme to server');
    }
  };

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
    { id: 'kiosk', label: 'Kiosk Style' },
    { id: 'studio', label: 'Template Studio' },
    { id: 'events', label: 'Events' },
    { id: 'gallery', label: 'Gallery' },
    { id: 'hardware', label: 'Hardware & Wi-Fi' }
  ];

  return (
    <div
      className={`op-${operatorTheme} min-h-screen bg-[var(--op-bg)] text-[var(--op-ink)] flex flex-col transition-colors duration-200`}
    >
      {/* Top Bar */}
      <header className="px-6 py-3.5 border-b border-[var(--op-border)] bg-[var(--op-surface)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <KomaLogo variant="badge" className="w-9 h-9 shrink-0 shadow-sm rounded-[9px]" />
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm tracking-tight">Koma</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--op-surface-alt)] border border-[var(--op-border)] text-[var(--op-muted)]">
              Operator Hub
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* 1-Click Operator Theme Changer */}
          <div
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
            role="group"
            aria-label="Operator Theme"
          >
            {OPERATOR_THEMES.map((t) => {
              const active = operatorTheme === t.id;
              return (
                <button
                  key={t.id}
                  title={`Theme: ${t.label}`}
                  onClick={() => handleChangeOperatorTheme(t.id)}
                  className="w-5 h-5 rounded-full border border-black/15 transition transform hover:scale-110"
                  style={{
                    backgroundColor: t.swatch,
                    boxShadow: active ? `0 0 0 2px var(--op-surface-alt), 0 0 0 3.5px ${t.ring}` : undefined
                  }}
                />
              );
            })}
          </div>

          <a
            href="/kiosk"
            target="_blank"
            rel="noreferrer"
            className="px-3.5 py-1.5 rounded-full border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs font-medium text-[var(--op-ink)] hover:bg-[var(--op-hover)] transition"
          >
            Open Kiosk ↗
          </a>
          <button
            onClick={() => setTab('events')}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--op-surface-alt)] border border-[var(--op-border)] text-xs hover:bg-[var(--op-hover)] transition"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span className="text-[var(--op-muted)]">Event:</span>
            <span className="font-medium text-[var(--op-ink)]">{activeEvent?.name || 'None'}</span>
          </button>
          <button
            onClick={handleTogglePause}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--op-border)] bg-[var(--op-surface)] text-xs font-medium hover:bg-[var(--op-hover)] transition"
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
        <aside className="md:w-56 border-b md:border-b-0 md:border-r border-[var(--op-border)] bg-[var(--op-surface)] p-3 shrink-0 flex flex-col justify-between">
          <nav className="flex md:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap text-left transition ${
                  tab === item.id
                    ? 'bg-[var(--op-accent)] text-[var(--op-accent-fg)]'
                    : 'text-[var(--op-muted)] hover:bg-[var(--op-hover)] hover:text-[var(--op-ink)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="hidden md:block pt-4 border-t border-[var(--op-border)] px-2 space-y-1 text-xs text-[var(--op-muted)]">
            <div className="uppercase tracking-widest text-[10px]">Tablet Kiosk URL</div>
            <div className="font-mono text-[11px] text-[var(--op-ink)] break-all">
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
                    <p className="text-xs uppercase tracking-[0.18em] text-[var(--op-muted)]">Overview</p>
                    <h1 className="font-editorial text-2xl font-normal">Live Booth Monitor</h1>
                  </div>
                  <span className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--op-surface)] border border-[var(--op-border)]">
                    Kiosk Step: <strong className="capitalize">{boothState?.kioskStep || 'welcome'}</strong>
                  </span>
                </div>

                {/* 3 Health Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--op-muted)] uppercase tracking-wider">Camera</span>
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          boothState?.camera.connected ? 'text-emerald-500' : 'text-amber-500'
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
                    <div className="text-xs text-[var(--op-muted)]">
                      {boothState?.camera.error || 'Live View Streaming Ready'}
                    </div>
                  </div>

                  <div className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--op-muted)] uppercase tracking-wider">Printer</span>
                      <span className="inline-flex items-center gap-1.5 text-emerald-500 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Ready
                      </span>
                    </div>
                    <div className="font-medium text-sm">
                      {boothState?.printer.printerName || 'EPSON L3256 Series'}
                    </div>
                    <div className="flex items-center justify-between text-xs text-[var(--op-muted)]">
                      <span>
                        Paper:{' '}
                        <strong className="text-[var(--op-ink)] tabular-nums">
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
                        className="underline hover:text-[var(--op-ink)]"
                      >
                        Refilled
                      </button>
                    </div>
                  </div>

                  <div className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--op-muted)] uppercase tracking-wider">Tablet Kiosk</span>
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          boothState?.kioskConnected ? 'text-emerald-500' : 'text-[var(--op-muted)]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            boothState?.kioskConnected ? 'bg-emerald-500' : 'bg-stone-400'
                          }`}
                        />
                        {boothState?.kioskConnected ? 'Online' : 'Waiting'}
                      </span>
                    </div>
                    <div className="font-medium text-sm">Wi-Fi Kiosk Client</div>
                    <div className="text-xs text-[var(--op-muted)]">
                      Sessions today:{' '}
                      <strong className="text-[var(--op-ink)] tabular-nums">
                        {boothState?.sessionsToday ?? 0}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Live Feed + Quick Controls */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-7 bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
                        Camera Live Monitor
                      </span>
                      <div className="flex items-center gap-2">
                        {boothState?.camera.adapter === 'webcam' && !kioskLiveFrame && (
                          <button
                            onClick={() => setLocalCamActive((v) => !v)}
                            className="px-2.5 py-1 rounded-full border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-[11px] font-medium hover:bg-[var(--op-hover)] transition"
                          >
                            {localCamActive ? 'Stop Local Preview' : 'Preview Local Webcam'}
                          </button>
                        )}
                        <span className="text-xs text-[var(--op-muted)]">300 DPI Output</span>
                      </div>
                    </div>
                    <div className="relative h-64 rounded-xl bg-[#181716] overflow-hidden flex items-center justify-center">
                      {kioskLiveFrame ? (
                        <>
                          <img
                            src={kioskLiveFrame}
                            alt="Kiosk Built-in Camera Live Feed"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 text-white text-[11px] uppercase tracking-wider">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            Live from Kiosk
                          </div>
                        </>
                      ) : localCamActive ? (
                        <>
                          <video
                            ref={localVideoRef}
                            autoPlay
                            playsInline
                            muted
                            className="w-full h-full object-cover -scale-x-100"
                          />
                          <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 text-white text-[11px] uppercase tracking-wider">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                            Local Webcam
                          </div>
                          {localCamError && (
                            <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center text-center px-5 gap-2 text-white">
                              <div className="text-sm font-medium">Webcam Unavailable</div>
                              <p className="text-xs text-white/70 max-w-xs">{localCamError}</p>
                            </div>
                          )}
                        </>
                      ) : boothState?.camera.adapter === 'webcam' ? (
                        <div className="text-center px-6 space-y-2.5 text-white/85">
                          <div className="font-editorial text-lg">Built-in Camera Standby</div>
                          <p className="text-xs text-white/65 max-w-xs mx-auto leading-relaxed">
                            Live preview streams here automatically whenever the Kiosk is on the Capture screen.
                          </p>
                          <button
                            onClick={() => setLocalCamActive(true)}
                            className="mt-1 px-4 py-2 rounded-full bg-white text-stone-900 text-xs font-medium hover:opacity-90 transition"
                          >
                            Preview Local Webcam
                          </button>
                        </div>
                      ) : (
                        <img
                          src="/api/camera/live"
                          alt="Operator Live Monitor"
                          className="w-full h-full object-cover"
                        />
                      )}
                      {boothState?.paused && (
                        <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center text-white text-center p-4 z-20">
                          <div className="font-editorial text-xl">Booth Paused</div>
                          <p className="text-xs text-white/70 mt-1">
                            Tablet is showing "We’ll Be Right Back"
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-5 bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <span className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
                        Quick Controls
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          onClick={handleTestShot}
                          className="px-3.5 py-3 rounded-xl border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs font-medium hover:bg-[var(--op-hover)] transition"
                        >
                          Test Shot
                        </button>
                        <button
                          onClick={handleTestPrint}
                          className="px-3.5 py-3 rounded-xl border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs font-medium hover:bg-[var(--op-hover)] transition"
                        >
                          Test Print (4R)
                        </button>
                        <button
                          disabled={sessions.length === 0}
                          onClick={() => sessions[0] && handleReprintSession(sessions[0])}
                          className="px-3.5 py-3 rounded-xl border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs font-medium hover:bg-[var(--op-hover)] transition disabled:opacity-40"
                        >
                          Reprint Last
                        </button>
                        <button
                          onClick={handleResetKiosk}
                          className="px-3.5 py-3 rounded-xl border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs font-medium hover:bg-[var(--op-hover)] transition"
                        >
                          Reset Kiosk
                        </button>
                      </div>
                    </div>

                    <button
                      onClick={handleTogglePause}
                      className="w-full py-3.5 rounded-full bg-[var(--op-accent)] text-[var(--op-accent-fg)] text-xs uppercase tracking-[0.14em] font-medium hover:opacity-90 transition"
                    >
                      {boothState?.paused ? 'Resume Booth' : 'Pause Booth (Refill Paper)'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: KIOSK STYLE & CUSTOMIZER */}
            {tab === 'kiosk' && activeEvent && (
              <KioskCustomizer
                key={activeEvent.id}
                event={activeEvent}
                onSaved={refreshAll}
                onNotify={notify}
              />
            )}

            {/* TAB 3: TEMPLATE STUDIO */}
            {tab === 'studio' && (
              <TemplateStudio templates={templates} onChanged={refreshAll} onNotify={notify} />
            )}

            {/* TAB 4: EVENTS MANAGER */}
            {tab === 'events' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-[var(--op-muted)]">Rental Profiles</p>
                    <h1 className="font-editorial text-2xl font-normal">Events Manager</h1>
                  </div>
                  <button
                    onClick={handleCreateEvent}
                    className="px-4 py-2 rounded-full bg-[var(--op-accent)] text-[var(--op-accent-fg)] text-xs font-medium hover:opacity-90 transition"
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
                            ? 'border-[var(--op-accent)] bg-[var(--op-surface)]'
                            : 'border-[var(--op-border)] bg-[var(--op-surface)]/70 hover:bg-[var(--op-surface)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-sm">{ev.name}</span>
                          {ev.isActive && (
                            <span className="px-2.5 py-0.5 rounded-full bg-[var(--op-accent)] text-[var(--op-accent-fg)] text-xs">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--op-muted)] mt-1">
                          {ev.eventDateLabel || ev.slug} • {MOOD_LABELS[ev.mood] || ev.mood} Mood
                        </div>
                      </button>
                    ))}
                  </div>

                  {selectedEvent && (
                    <div className="lg:col-span-7 bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-editorial text-xl font-normal">{selectedEvent.name}</h2>
                        {!selectedEvent.isActive && (
                          <button
                            onClick={handleActivateEvent}
                            className="px-4 py-1.5 rounded-full bg-[var(--op-accent)] text-[var(--op-accent-fg)] text-xs font-medium"
                          >
                            Set as Active
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                        <div className="space-y-1.5">
                          <label className="text-[var(--op-muted)]">Welcome Title</label>
                          <input
                            type="text"
                            value={selectedEvent.welcomeTitle}
                            onChange={(e) => handleUpdateSelectedEvent({ welcomeTitle: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[var(--op-muted)]">Date Label</label>
                          <input
                            type="text"
                            value={selectedEvent.eventDateLabel}
                            onChange={(e) => handleUpdateSelectedEvent({ eventDateLabel: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[var(--op-muted)]">Kiosk Mood</label>
                          <select
                            value={selectedEvent.mood}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ mood: e.target.value as KioskMood })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                          >
                            <option value="ivory">Ivory Studio (Light)</option>
                            <option value="sand">Warm Sand (Light)</option>
                            <option value="blush">Soft Blush (Light)</option>
                            <option value="sage">Muted Sage (Light)</option>
                            <option value="obsidian">Obsidian Studio (Dark)</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[var(--op-muted)]">Countdown Timer</label>
                          <select
                            value={selectedEvent.countdownSec}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ countdownSec: Number(e.target.value) })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                          >
                            <option value={3}>3 Seconds</option>
                            <option value={5}>5 Seconds</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[var(--op-muted)]">Max Print Copies</label>
                          <select
                            value={selectedEvent.maxCopies}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ maxCopies: Number(e.target.value) })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                          >
                            <option value={1}>1 Copy</option>
                            <option value={2}>2 Copies</option>
                            <option value={3}>3 Copies</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[var(--op-muted)]">Auto-Reset After Print</label>
                          <select
                            value={selectedEvent.resetTimeoutSec}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ resetTimeoutSec: Number(e.target.value) })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                          >
                            <option value={15}>15 Seconds</option>
                            <option value={20}>20 Seconds</option>
                            <option value={30}>30 Seconds</option>
                          </select>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[var(--op-border)] space-y-2.5 text-xs">
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>Allow Guest Filters &amp; Individual Retakes</span>
                          <input
                            type="checkbox"
                            checked={selectedEvent.allowFiltersRetake}
                            onChange={(e) =>
                              handleUpdateSelectedEvent({ allowFiltersRetake: e.target.checked })
                            }
                            className="accent-[var(--op-accent)] w-4 h-4"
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
                            className="accent-[var(--op-accent)] w-4 h-4"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: GALLERY */}
            {tab === 'gallery' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-[var(--op-muted)]">
                      {activeEvent?.name || 'Active Event'}
                    </p>
                    <h1 className="font-editorial text-2xl font-normal">Session Gallery</h1>
                  </div>
                  <button
                    onClick={async () => {
                      const res = await api.openEventFolder();
                      notify(`Event folder: ${res.path}`);
                    }}
                    className="px-4 py-2 rounded-full border border-[var(--op-border)] bg-[var(--op-surface)] text-xs font-medium hover:bg-[var(--op-hover)] transition"
                  >
                    Open Event Folder ↗
                  </button>
                </div>

                {sessions.length === 0 ? (
                  <div className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-10 text-center text-xs text-[var(--op-muted)]">
                    No completed sessions yet for this event. Open{' '}
                    <a href="/kiosk" target="_blank" rel="noreferrer" className="underline text-[var(--op-ink)]">
                      /kiosk
                    </a>{' '}
                    to capture your first photo!
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-3 flex flex-col gap-3"
                      >
                        <div className="bg-[var(--op-mat)] rounded-xl p-2 aspect-[2/3] flex items-center justify-center overflow-hidden">
                          {s.finalUrl ? (
                            <img
                              src={s.finalUrl}
                              alt="Session keepsake"
                              className="max-h-full max-w-full rounded-[2px] shadow-sm bg-white"
                            />
                          ) : (
                            <span className="text-xs text-[var(--op-muted)]">In progress</span>
                          )}
                        </div>
                        <div className="space-y-0.5 text-xs">
                          <div className="font-medium truncate">{s.templateName || 'Keepsake'}</div>
                          <div className="text-[var(--op-muted)]">
                            {new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} •{' '}
                            {s.filterId}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            onClick={() => handleReprintSession(s)}
                            className="py-1.5 rounded-lg border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs font-medium hover:bg-[var(--op-hover)]"
                          >
                            Reprint
                          </button>
                          <button
                            disabled={!s.qrUrl}
                            onClick={() => s.qrUrl && setQrModalUrl(s.qrUrl)}
                            className="py-1.5 rounded-lg border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs font-medium hover:bg-[var(--op-hover)] disabled:opacity-40"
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

            {/* TAB 6: HARDWARE & WI-FI */}
            {tab === 'hardware' && settings && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-[var(--op-muted)]">System Setup</p>
                  <h1 className="font-editorial text-2xl font-normal">Hardware &amp; Tablet Pairing</h1>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-7 bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-5 space-y-5">
                    <div className="space-y-2.5">
                      <div className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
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
                            desc: 'Universal plug-and-play for any camera with HDMI capture card or USB webcam via FFmpeg.'
                          },
                          {
                            id: 'webcam',
                            title: 'Built-in Device Camera (Browser Webcam)',
                            desc: 'Use the laptop or tablet built-in camera directly in the Kiosk — ideal for instant testing without extra drivers.'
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
                              ? 'border-[var(--op-accent)] bg-[var(--op-surface-alt)]'
                              : 'border-[var(--op-border)] hover:bg-[var(--op-hover)]/50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="cameraAdapter"
                            checked={settings.cameraAdapter === opt.id}
                            onChange={() => handleUpdateSettings({ cameraAdapter: opt.id })}
                            className="mt-0.5 accent-[var(--op-accent)]"
                          />
                          <div>
                            <div className="text-sm font-medium">{opt.title}</div>
                            <div className="text-xs text-[var(--op-muted)]">{opt.desc}</div>
                          </div>
                        </label>
                      ))}
                    </div>

                    <div className="pt-4 border-t border-[var(--op-border)] space-y-3 text-xs">
                      <div className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
                        Printer Configuration (Windows)
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>Target Printer</span>
                        <select
                          value={settings.printerName}
                          onChange={(e) => handleUpdateSettings({ printerName: e.target.value })}
                          className="px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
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
                          className="accent-[var(--op-accent)] w-4 h-4"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Tablet Pairing QR */}
                  <div className="lg:col-span-5 bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-6 flex flex-col items-center text-center justify-center gap-4">
                    <div className="space-y-1">
                      <div className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
                        Connect Tablet / iPad
                      </div>
                      <div className="font-editorial text-xl">Scan to Open Kiosk</div>
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-[11px] font-medium">
                        HTTPS • Built-in Camera Ready
                      </span>
                    </div>
                    <div className="bg-white p-3 rounded-2xl border border-stone-200">
                      <img
                        src={`/api/qr?text=${encodeURIComponent(
                          boothState?.kioskUrl || 'https://localhost:3443/kiosk'
                        )}`}
                        alt="Pair Kiosk QR"
                        className="w-32 h-32"
                      />
                    </div>
                    <div className="px-3.5 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)] font-mono text-xs break-all">
                      {boothState?.kioskUrl || 'https://localhost:3443/kiosk'}
                    </div>
                    <p className="text-xs text-[var(--op-muted)] leading-relaxed">
                      Connect your iPad/tablet to the same Wi-Fi or Windows Mobile Hotspot and scan the QR.
                      On first visit, tap <strong>Show Details → Visit this website</strong> (Safari) or{' '}
                      <strong>Advanced → Proceed</strong> (Chrome).
                    </p>
                    <a
                      href="/api/hardware/cert"
                      download="koma-local.crt"
                      className="text-xs text-[var(--op-muted)] underline hover:text-[var(--op-ink)]"
                    >
                      Download Local Certificate (.crt)
                    </a>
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
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-3xl p-6 max-w-xs w-full text-center space-y-4 shadow-xl"
          >
            <div className="font-editorial text-xl">Digital Copy QR</div>
            <div className="bg-white p-2 rounded-2xl inline-block border border-stone-200">
              <img
                src={`/api/qr?text=${encodeURIComponent(qrModalUrl)}`}
                alt="Session QR"
                className="w-44 h-44 mx-auto"
              />
            </div>
            <button
              onClick={() => setQrModalUrl(null)}
              className="w-full py-2.5 rounded-full bg-[var(--op-accent)] text-[var(--op-accent-fg)] text-xs uppercase tracking-wider"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-full bg-[var(--op-accent)] text-[var(--op-accent-fg)] text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
