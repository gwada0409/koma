import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  BoothLiveState,
  EventRecord,
  FILTERS,
  FilterId,
  KioskStep,
  SessionRecord,
  TemplateRecord
} from '@koma/shared';
import { api } from '../api';
import { KomaLogo } from '../components/KomaLogo';
import { TemplatePreview } from '../components/TemplatePreview';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FAF8F5';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#1C1917' : '#FAF8F5';
}

export const KioskPage: React.FC = () => {
  const [event, setEvent] = useState<EventRecord | null>(null);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [boothState, setBoothState] = useState<BoothLiveState | null>(null);

  const [step, setStep] = useState<KioskStep>('welcome');
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateRecord | null>(null);
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [retakeSlotIndex, setRetakeSlotIndex] = useState<number | null>(null);

  const [countdown, setCountdown] = useState<number | null>(null);
  const [flashing, setFlashing] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const [filterId, setFilterId] = useState<FilterId>('natural');
  const [copies, setCopies] = useState(1);

  const [printProgress, setPrintProgress] = useState(0);
  const [printDone, setPrintDone] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [resetSeconds, setResetSeconds] = useState(20);

  // Built-in device camera (browser getUserMedia) state
  const [cameraModeOverride, setCameraModeOverride] = useState<'auto' | 'webcam' | 'server'>('auto');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [webcamReady, setWebcamReady] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const useBuiltInCam =
    cameraModeOverride === 'webcam' ||
    (cameraModeOverride === 'auto' && boothState?.camera.adapter === 'webcam');

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setWebcamReady(false);
  }, []);

  const loadData = useCallback(async () => {
    const [ev, tpls, st] = await Promise.all([
      api.getActiveEvent(),
      api.listTemplates(true),
      api.getState()
    ]);
    setEvent(ev);
    setTemplates(tpls);
    setBoothState(st);
  }, []);

  const resetToWelcome = useCallback(() => {
    stopWebcam();
    setStep('welcome');
    setSelectedTemplate(null);
    setSession(null);
    setRetakeSlotIndex(null);
    setCountdown(null);
    setCapturing(false);
    setFilterId('natural');
    setCopies(1);
    setPrintProgress(0);
    setPrintDone(false);
    setPrintError(null);
  }, [stopWebcam]);

  useEffect(() => {
    loadData();
    const socket = io({ query: { role: 'kiosk' } });
    socketRef.current = socket;

    socket.on('booth:state', (st: BoothLiveState) => setBoothState(st));
    socket.on('events:updated', () => loadData());
    socket.on('templates:updated', () => loadData());
    socket.on('kiosk:command', (cmd: { type: string }) => {
      if (cmd.type === 'reset') resetToWelcome();
    });

    return () => {
      socket.disconnect();
    };
  }, [loadData, resetToWelcome]);

  useEffect(() => {
    socketRef.current?.emit('kiosk:step', step);
  }, [step]);

  // Start/stop built-in device camera whenever on Capture screen in webcam mode
  useEffect(() => {
    if (step !== 'capture' || !useBuiltInCam || boothState?.paused) {
      stopWebcam();
      setWebcamError(null);
      return;
    }

    let cancelled = false;
    setWebcamError(null);
    setWebcamReady(false);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setWebcamError('Built-in camera requires localhost or HTTPS in this browser.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setWebcamReady(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setWebcamError(err?.message || 'Camera permission denied or no built-in camera found.');
      });

    return () => {
      cancelled = true;
      stopWebcam();
    };
  }, [step, useBuiltInCam, facingMode, boothState?.paused, stopWebcam]);

  // Relay lightweight live preview frames to Operator Live Monitor when using built-in camera
  useEffect(() => {
    if (step !== 'capture' || !useBuiltInCam || !webcamReady || boothState?.paused) {
      socketRef.current?.emit('kiosk:live-frame', null);
      return;
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const interval = setInterval(() => {
      const video = videoRef.current;
      if (!video || !ctx || video.videoWidth === 0 || video.videoHeight === 0) return;
      const targetW = 480;
      const targetH = Math.round((video.videoHeight / video.videoWidth) * targetW);
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.drawImage(video, 0, 0, targetW, targetH);
      const frameUrl = canvas.toDataURL('image/jpeg', 0.6);
      socketRef.current?.emit('kiosk:live-frame', frameUrl);
    }, 220);

    return () => {
      clearInterval(interval);
      socketRef.current?.emit('kiosk:live-frame', null);
    };
  }, [step, useBuiltInCam, webcamReady, boothState?.paused]);

  // Auto-reset timer on Print & QR screen
  useEffect(() => {
    if (step !== 'print' || !printDone) return;
    const initial = event?.resetTimeoutSec || 20;
    setResetSeconds(initial);
    const interval = setInterval(() => {
      setResetSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          resetToWelcome();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [step, printDone, event?.resetTimeoutSec, resetToWelcome]);

  const handleSelectTemplate = async (tpl: TemplateRecord) => {
    setSelectedTemplate(tpl);
    const created = await api.createSession(tpl.id);
    setSession(created);
    setRetakeSlotIndex(null);
    setFilterId('natural');
    setCopies(1);
    setStep('capture');
  };

  const captureFromWebcam = (): string | undefined => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return undefined;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    // Save un-mirrored frame (matching real DSLR behavior)
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.92);
  };

  const triggerCaptureSequence = async () => {
    if (!session || !selectedTemplate || capturing || countdown !== null) return;
    const totalSlots = selectedTemplate.layout.slots.length;
    const targetSlot =
      retakeSlotIndex !== null
        ? retakeSlotIndex
        : Math.min(session.shots.length, totalSlots - 1);

    const startCount = event?.countdownSec || 3;
    setCountdown(startCount);

    for (let c = startCount; c > 0; c--) {
      setCountdown(c);
      await new Promise((r) => setTimeout(r, 850));
    }

    setCountdown(null);
    setFlashing(true);
    setCapturing(true);
    setTimeout(() => setFlashing(false), 450);

    try {
      const webcamDataUrl = useBuiltInCam && webcamReady ? captureFromWebcam() : undefined;
      const res = await api.captureShot(session.id, targetSlot, webcamDataUrl);
      setSession(res.session);

      if (retakeSlotIndex !== null) {
        setRetakeSlotIndex(null);
        setTimeout(() => setStep('review'), 350);
      } else if (res.session.shots.length >= totalSlots) {
        setTimeout(() => setStep('review'), 450);
      }
    } finally {
      setCapturing(false);
    }
  };

  const handleRetakeSlot = (slotIndex: number) => {
    if (event && !event.allowFiltersRetake) return;
    setRetakeSlotIndex(slotIndex);
    setStep('capture');
  };

  const handleRetakeAll = async () => {
    if (!selectedTemplate) return;
    const fresh = await api.createSession(selectedTemplate.id);
    setSession(fresh);
    setRetakeSlotIndex(null);
    setStep('capture');
  };

  const handlePrint = async () => {
    if (!session) return;
    setStep('print');
    setPrintDone(false);
    setPrintError(null);
    setPrintProgress(20);

    const progressTimer = setInterval(() => {
      setPrintProgress((p) => (p < 85 ? p + 12 : p));
    }, 320);

    try {
      const res = await api.printSession(session.id, filterId, copies);
      clearInterval(progressTimer);
      setSession(res.session);
      setPrintProgress(100);
      setPrintDone(true);
    } catch (err: any) {
      clearInterval(progressTimer);
      setPrintError(err.message || 'Printing failed');
      setPrintDone(true);
    }
  };

  const moodClass = `kiosk-${event?.mood || 'ivory'}`;
  const isDarkMood = event?.mood === 'obsidian';
  const headingClass =
    event?.fontStyle === 'modern'
      ? 'font-sans font-semibold tracking-tight'
      : event?.fontStyle === 'minimal'
      ? 'font-sans font-light uppercase tracking-[0.18em]'
      : 'font-editorial font-normal tracking-tight';

  const rootStyle: React.CSSProperties = {
    backgroundColor: 'var(--k-bg)',
    color: 'var(--k-ink)',
    ...(event?.accentColor
      ? ({
          '--k-btn-bg': event.accentColor,
          '--k-btn-fg': getContrastText(event.accentColor)
        } as React.CSSProperties)
      : {})
  };

  const totalSlots = selectedTemplate?.layout.slots.length ?? 0;
  const activeSlotNum =
    retakeSlotIndex !== null
      ? retakeSlotIndex + 1
      : Math.min((session?.shots.length ?? 0) + 1, Math.max(1, totalSlots));

  return (
    <div
      className={`${moodClass} relative min-h-screen flex flex-col justify-between transition-colors duration-300 overflow-x-hidden`}
      style={rootStyle}
    >
      {/* Welcome Background Image (only on Welcome screen) */}
      {step === 'welcome' && !boothState?.paused && event?.welcomeBgPath && (
        <>
          <img
            src={event.welcomeBgPath}
            alt=""
            className="pointer-events-none fixed inset-0 w-full h-full object-cover z-0"
          />
          <div
            className="pointer-events-none fixed inset-0 z-0"
            style={{
              backgroundColor: isDarkMood
                ? 'rgba(18, 18, 18, 0.58)'
                : 'rgba(248, 246, 242, 0.68)'
            }}
          />
        </>
      )}

      {/* Subtle Top Header */}
      <header
        className="relative z-10 flex items-center justify-between px-6 sm:px-10 py-4 text-xs"
        style={{ color: 'var(--k-muted)' }}
      >
        <div className="flex items-center gap-2.5">
          <KomaLogo variant="mark" className="w-5 h-5" />
          <span className="tracking-[0.22em] uppercase font-medium" style={{ color: 'var(--k-ink)' }}>
            Koma
          </span>
          {event && (
            <>
              <span className="opacity-40">|</span>
              <span className="tracking-wide">{event.welcomeTitle}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                boothState?.paused ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            {boothState?.paused ? 'Paused' : 'Ready'}
          </span>
        </div>
      </header>

      {/* PAUSED STANDBY OVERLAY */}
      {boothState?.paused ? (
        <main className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-6 py-12 gap-4">
          <KomaLogo variant="full" className="w-36 h-auto opacity-85" />
          <h1 className={`${headingClass} text-4xl sm:text-5xl`}>We’ll Be Right Back</h1>
          <p className="text-sm max-w-sm" style={{ color: 'var(--k-muted)' }}>
            Our operator is refilling photo paper and will resume the booth in just a moment.
          </p>
        </main>
      ) : (
        <>
          {/* 1. WELCOME SCREEN */}
          {step === 'welcome' && (
            <main className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-6 py-8 gap-8">
              {event?.showKomaLogo !== false && (
                <KomaLogo variant="full" className="w-36 sm:w-44 h-auto opacity-90" />
              )}

              <div className="space-y-3 max-w-lg">
                <p className="text-xs uppercase tracking-[0.26em]" style={{ color: 'var(--k-muted)' }}>
                  {event?.eventDateLabel || 'KOMA STUDIO BOOTH'}
                </p>
                <h1 className={`${headingClass} text-5xl sm:text-6xl`}>
                  {event?.welcomeTitle || 'Welcome'}
                </h1>
                <p className="text-sm sm:text-base leading-relaxed" style={{ color: 'var(--k-muted)' }}>
                  {event?.welcomeSubtitle || 'Step in, choose a frame, and take home a keepsake print.'}
                </p>
              </div>

              {/* Minimalist Floating Keepsake Preview */}
              {event?.showSampleCards !== false && (
                <div className="float-slow flex items-center justify-center gap-4 py-1">
                  <div className="w-16 sm:w-20 bg-white p-1.5 rounded-sm shadow-md border border-stone-200/80 -rotate-6 flex flex-col gap-1">
                    <div className="h-10 rounded-[1px] bg-gradient-to-br from-stone-300 via-stone-200 to-amber-100" />
                    <div className="h-10 rounded-[1px] bg-gradient-to-br from-stone-400/70 via-stone-200 to-stone-100" />
                    <div className="h-10 rounded-[1px] bg-gradient-to-br from-amber-200/70 via-stone-200 to-stone-100" />
                    <div className="pt-1 text-center text-stone-400 font-editorial text-[10px]">KOMA</div>
                  </div>
                  <div className="w-28 sm:w-36 bg-white p-2 rounded-sm shadow-lg border border-stone-200/80 z-10 flex flex-col gap-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="h-16 rounded-[1px] bg-gradient-to-br from-amber-100 via-stone-200 to-stone-300" />
                      <div className="h-16 rounded-[1px] bg-gradient-to-br from-stone-300 via-neutral-200 to-stone-100" />
                      <div className="h-16 rounded-[1px] bg-gradient-to-br from-stone-200 via-amber-100/70 to-stone-300" />
                      <div className="h-16 rounded-[1px] bg-gradient-to-br from-neutral-300 via-stone-200 to-amber-50" />
                    </div>
                    <div className="pt-1 text-center font-editorial text-xs text-stone-800 truncate">
                      {event?.welcomeTitle || 'Koma'}
                    </div>
                  </div>
                  <div className="w-16 sm:w-20 bg-white p-1.5 rounded-sm shadow-md border border-stone-200/80 rotate-6 flex flex-col gap-1">
                    <div className="h-28 rounded-[1px] bg-gradient-to-b from-stone-200 via-amber-100/60 to-stone-300" />
                    <div className="pt-1 text-center text-stone-400 font-editorial text-[10px]">4R</div>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <button
                  onClick={() => setStep('templates')}
                  className="px-12 py-4 rounded-full text-sm tracking-[0.16em] uppercase font-medium shadow-sm hover:opacity-90 active:scale-[0.98] transition"
                  style={{ backgroundColor: 'var(--k-btn-bg)', color: 'var(--k-btn-fg)' }}
                >
                  {event?.startButtonText || 'Tap to Begin'}
                </button>
                <p className="text-xs tracking-wide" style={{ color: 'var(--k-muted)' }}>
                  Instant Print • Filters • QR Digital Copy
                </p>
              </div>
            </main>
          )}

          {/* 2. SELECT LAYOUT */}
          {step === 'templates' && (
            <main className="flex-1 flex flex-col max-w-6xl w-full mx-auto px-6 sm:px-10 py-6 gap-8">
              <div className="flex items-end justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs uppercase tracking-[0.2em]" style={{ color: 'var(--k-muted)' }}>
                    Step 01
                  </p>
                  <h2 className={`${headingClass} text-3xl sm:text-4xl`}>Select a Layout</h2>
                </div>
                <button
                  onClick={resetToWelcome}
                  className="px-5 py-2.5 rounded-full text-xs font-medium transition hover:opacity-80"
                  style={{ border: '1px solid var(--k-border)', color: 'var(--k-ink)' }}
                >
                  ← Back
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 flex-1 items-stretch">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    onClick={() => handleSelectTemplate(tpl)}
                    className="group text-center rounded-2xl p-5 flex flex-col justify-between items-center gap-4 transition hover:-translate-y-1 active:scale-[0.98]"
                    style={{
                      backgroundColor: 'var(--k-surface)',
                      border: '1px solid var(--k-border)'
                    }}
                  >
                    <div className="py-2 flex items-center justify-center flex-1">
                      <TemplatePreview
                        template={tpl}
                        maxWidthPx={tpl.paperType === 'strip_2x6' ? 76 : 124}
                      />
                    </div>
                    <div className="space-y-0.5">
                      <div className="font-editorial text-lg font-normal">{tpl.name}</div>
                      <div className="text-xs tracking-wide" style={{ color: 'var(--k-muted)' }}>
                        {tpl.layout.slots.length}{' '}
                        {tpl.layout.slots.length === 1 ? 'Photo' : 'Photos'} •{' '}
                        {tpl.paperType === 'strip_2x6' ? '2×6"' : '4×6"'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </main>
          )}

          {/* 3. LIVE VIEW & CAPTURE */}
          {step === 'capture' && selectedTemplate && session && (
            <main className="relative z-10 flex-1 flex flex-col max-w-5xl w-full mx-auto px-5 sm:px-8 pb-8 pt-2 gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="px-4 py-1.5 rounded-full text-xs font-medium tracking-wider uppercase"
                    style={{ backgroundColor: 'var(--k-btn-bg)', color: 'var(--k-btn-fg)' }}
                  >
                    {retakeSlotIndex !== null
                      ? `Retake ${pad2(activeSlotNum)} / ${pad2(totalSlots)}`
                      : `${pad2(activeSlotNum)} / ${pad2(totalSlots)}`}
                  </span>
                  <span className="text-xs hidden sm:inline" style={{ color: 'var(--k-muted)' }}>
                    Look up toward the camera lens
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCameraModeOverride(useBuiltInCam ? 'server' : 'webcam')}
                    className="px-3.5 py-2 rounded-full text-xs font-medium transition hover:opacity-80"
                    style={{
                      backgroundColor: useBuiltInCam ? 'var(--k-surface-soft)' : 'transparent',
                      border: '1px solid var(--k-border)',
                      color: 'var(--k-ink)'
                    }}
                    title="Switch between this device's built-in camera and the booth server camera"
                  >
                    {useBuiltInCam ? 'Built-in Cam ●' : 'Use Built-in Cam'}
                  </button>

                  {useBuiltInCam && (
                    <button
                      onClick={() => setFacingMode((f) => (f === 'user' ? 'environment' : 'user'))}
                      className="px-3 py-2 rounded-full text-xs font-medium transition hover:opacity-80"
                      style={{ border: '1px solid var(--k-border)', color: 'var(--k-ink)' }}
                      title="Switch front/back camera"
                    >
                      ⇄ Flip
                    </button>
                  )}

                  <button
                    onClick={() => {
                      if (retakeSlotIndex !== null) {
                        setRetakeSlotIndex(null);
                        setStep('review');
                      } else {
                        setStep('templates');
                      }
                    }}
                    className="px-4 py-2 rounded-full text-xs font-medium transition hover:opacity-80"
                    style={{ border: '1px solid var(--k-border)', color: 'var(--k-ink)' }}
                  >
                    {retakeSlotIndex !== null ? '← Back to Review' : 'Change Layout'}
                  </button>
                </div>
              </div>

              {/* Studio Viewfinder */}
              <div className="relative flex-1 min-h-[360px] rounded-3xl overflow-hidden bg-[#181716] flex items-center justify-center shadow-sm">
                {useBuiltInCam ? (
                  <>
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
                    />
                    {webcamError && (
                      <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center text-center px-6 gap-3 z-20 text-white">
                        <div className="font-editorial text-xl">Built-in Camera Unavailable</div>
                        <p className="text-xs text-white/75 max-w-sm">{webcamError}</p>
                        <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                          {window.location.protocol !== 'https:' && (
                            <a
                              href={`https://${window.location.hostname}:3443/kiosk`}
                              className="px-5 py-2.5 rounded-full bg-white text-stone-900 text-xs uppercase tracking-wider font-medium"
                            >
                              Open HTTPS Kiosk
                            </a>
                          )}
                          <button
                            onClick={() => setCameraModeOverride('server')}
                            className="px-5 py-2.5 rounded-full border border-white/40 text-white text-xs uppercase tracking-wider font-medium"
                          >
                            Switch to Booth Camera
                          </button>
                        </div>
                      </div>
                    )}
                    {!webcamReady && !webcamError && (
                      <div className="absolute inset-0 bg-black/60 flex items-center justify-center text-xs text-white/80 z-10">
                        Starting built-in camera…
                      </div>
                    )}
                  </>
                ) : (
                  <img
                    src="/api/camera/live"
                    alt="Mirrored Live View"
                    className="w-full h-full object-cover -scale-x-100"
                  />
                )}

                {/* Minimal Corner Brackets */}
                <div className="pointer-events-none absolute inset-6">
                  <div className="absolute top-0 left-0 w-6 h-6 border-t border-l border-white/50" />
                  <div className="absolute top-0 right-0 w-6 h-6 border-t border-r border-white/50" />
                  <div className="absolute bottom-0 left-0 w-6 h-6 border-b border-l border-white/50" />
                  <div className="absolute bottom-0 right-0 w-6 h-6 border-b border-r border-white/50" />
                </div>

                {/* Live Badge */}
                <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3.5 py-1 rounded-full bg-black/45 backdrop-blur-sm text-white/90 text-xs tracking-[0.16em] uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                  {useBuiltInCam ? 'Built-in Camera' : 'Live Preview'}
                </div>

                {/* Countdown Overlay */}
                {countdown !== null && (
                  <div className="absolute inset-0 bg-black/35 backdrop-blur-[1px] flex items-center justify-center z-20">
                    <span className="font-editorial text-9xl font-normal text-white drop-shadow-lg">
                      {countdown}
                    </span>
                  </div>
                )}

                {/* Flash */}
                {flashing && (
                  <div className="pointer-events-none absolute inset-0 bg-white flash-active z-30" />
                )}
              </div>

              {/* Bottom Shutter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  {selectedTemplate.layout.slots.map((slot) => {
                    const shot = session.shots.find((s) => s.slotIndex === slot.slotIndex);
                    const isCurrent = slot.slotIndex === activeSlotNum - 1;
                    return (
                      <div
                        key={slot.id}
                        className="w-12 h-12 rounded-xl overflow-hidden flex items-center justify-center text-xs font-medium"
                        style={{
                          backgroundColor: 'var(--k-surface)',
                          color: 'var(--k-muted)',
                          border: isCurrent
                            ? '1.5px solid var(--k-ink)'
                            : '1px solid var(--k-border)'
                        }}
                      >
                        {shot ? (
                          <img
                            src={`${shot.rawUrl}?t=${encodeURIComponent(shot.capturedAt)}`}
                            alt={`Shot ${slot.slotIndex + 1}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          pad2(slot.slotIndex + 1)
                        )}
                      </div>
                    );
                  })}
                </div>

                <button
                  disabled={capturing || countdown !== null}
                  onClick={triggerCaptureSequence}
                  className="ml-auto group flex items-center gap-3 pl-3 pr-7 py-3 rounded-full text-xs uppercase tracking-[0.16em] font-medium transition active:scale-95 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--k-btn-bg)', color: 'var(--k-btn-fg)' }}
                >
                  <span className="w-8 h-8 rounded-full border-2 border-current flex items-center justify-center">
                    <span className="w-4 h-4 rounded-full bg-current group-hover:scale-90 transition" />
                  </span>
                  {capturing
                    ? 'Capturing…'
                    : countdown !== null
                    ? `Hold Pose (${countdown})`
                    : `Capture (${event?.countdownSec || 3}s)`}
                </button>
              </div>
            </main>
          )}

          {/* 4. REVIEW, FILTERS & RETAKE */}
          {step === 'review' && selectedTemplate && session && (
            <main className="flex-1 flex flex-col max-w-5xl w-full mx-auto px-6 sm:px-10 pb-8 pt-2 gap-6">
              <div className="flex items-end justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs uppercase tracking-[0.2em]" style={{ color: 'var(--k-muted)' }}>
                    Step 02
                  </p>
                  <h2 className={`${headingClass} text-3xl sm:text-4xl`}>Review &amp; Style</h2>
                </div>
                {event?.allowFiltersRetake !== false && (
                  <button
                    onClick={handleRetakeAll}
                    className="px-4 py-2 rounded-full text-xs font-medium transition hover:opacity-80"
                    style={{ border: '1px solid var(--k-border)', color: 'var(--k-ink)' }}
                  >
                    ↺ Retake All
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 flex-1 items-center">
                {/* Tactile Photo Print on Studio Mat */}
                <div
                  className="md:col-span-6 rounded-3xl p-8 flex flex-col items-center justify-center gap-4"
                  style={{ backgroundColor: 'var(--k-mat)', border: '1px solid var(--k-border)' }}
                >
                  <TemplatePreview
                    template={selectedTemplate}
                    shots={session.shots}
                    filterId={filterId}
                    maxWidthPx={selectedTemplate.paperType === 'strip_2x6' ? 150 : 250}
                    interactiveRetake={event?.allowFiltersRetake !== false}
                    onRetakeSlot={handleRetakeSlot}
                  />
                  {event?.allowFiltersRetake !== false && (
                    <p className="text-xs tracking-wide" style={{ color: 'var(--k-muted)' }}>
                      Tap any photo inside the frame to retake it
                    </p>
                  )}
                </div>

                {/* Right Controls */}
                <div className="md:col-span-6 space-y-6">
                  {event?.allowFiltersRetake !== false && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs uppercase tracking-[0.18em]" style={{ color: 'var(--k-muted)' }}>
                          Tone &amp; Filter
                        </span>
                        <span className="text-xs font-medium">
                          {FILTERS.find((f) => f.id === filterId)?.name}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2.5">
                        {FILTERS.map((f) => {
                          const active = f.id === filterId;
                          return (
                            <button
                              key={f.id}
                              onClick={() => setFilterId(f.id)}
                              className="px-3 py-3 rounded-full text-xs font-medium transition"
                              style={
                                active
                                  ? {
                                      backgroundColor: 'var(--k-btn-bg)',
                                      color: 'var(--k-btn-fg)',
                                      border: '1px solid var(--k-btn-bg)'
                                    }
                                  : {
                                      backgroundColor: 'var(--k-surface)',
                                      color: 'var(--k-ink)',
                                      border: '1px solid var(--k-border)'
                                    }
                              }
                            >
                              {f.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Copy Stepper */}
                  <div
                    className="rounded-2xl px-5 py-4 flex items-center justify-between"
                    style={{ backgroundColor: 'var(--k-surface)', border: '1px solid var(--k-border)' }}
                  >
                    <div>
                      <div className="text-sm font-medium">Print Copies</div>
                      <div className="text-xs" style={{ color: 'var(--k-muted)' }}>
                        Up to {event?.maxCopies || 2} {(event?.maxCopies || 2) === 1 ? 'copy' : 'copies'} per session
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => setCopies((c) => Math.max(1, c - 1))}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-base transition hover:opacity-75"
                        style={{ border: '1px solid var(--k-border)' }}
                      >
                        −
                      </button>
                      <span className="w-6 text-center text-sm font-semibold tabular-nums">{copies}</span>
                      <button
                        onClick={() => setCopies((c) => Math.min(event?.maxCopies || 2, c + 1))}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-base transition hover:opacity-75"
                        style={{ border: '1px solid var(--k-border)' }}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Print CTA */}
                  <button
                    onClick={handlePrint}
                    className="w-full py-4 rounded-full text-xs uppercase tracking-[0.18em] font-semibold shadow-sm hover:opacity-90 active:scale-[0.99] transition"
                    style={{ backgroundColor: 'var(--k-btn-bg)', color: 'var(--k-btn-fg)' }}
                  >
                    Print Keepsake →
                  </button>
                </div>
              </div>
            </main>
          )}

          {/* 5. PRINT & QR CODE */}
          {step === 'print' && selectedTemplate && session && (
            <main className="flex-1 flex flex-col justify-center max-w-5xl w-full mx-auto px-6 sm:px-10 py-8">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                <div
                  className="md:col-span-5 rounded-3xl p-8 flex items-center justify-center"
                  style={{ backgroundColor: 'var(--k-mat)', border: '1px solid var(--k-border)' }}
                >
                  {session.finalUrl ? (
                    <img
                      src={`${session.finalUrl}?t=${Date.now()}`}
                      alt="Final Keepsake"
                      className="rounded-[3px] shadow-lg max-h-[380px] w-auto bg-white"
                    />
                  ) : (
                    <TemplatePreview
                      template={selectedTemplate}
                      shots={session.shots}
                      filterId={filterId}
                      maxWidthPx={selectedTemplate.paperType === 'strip_2x6' ? 140 : 220}
                    />
                  )}
                </div>

                <div className="md:col-span-7 space-y-6">
                  <div className="space-y-2">
                    <p className="text-xs uppercase tracking-[0.2em]" style={{ color: 'var(--k-muted)' }}>
                      {printDone ? 'Complete' : 'Finalizing'}
                    </p>
                    <h2 className={`${headingClass} text-3xl sm:text-4xl`}>
                      {printError
                        ? 'Print Issue'
                        : printDone
                        ? 'Ready to Collect'
                        : `Printing ${copies} ${copies > 1 ? 'Copies' : 'Copy'}…`}
                    </h2>
                    <p className="text-xs" style={{ color: 'var(--k-muted)' }}>
                      {printError
                        ? printError
                        : printDone
                        ? 'Collect your photo from the Epson L3256 tray or scan the QR code below.'
                        : 'Rendering 300 DPI borderless keepsake for Epson L3256…'}
                    </p>
                  </div>

                  {/* Hairline Progress */}
                  <div className="space-y-1.5">
                    <div
                      className="w-full h-1.5 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--k-surface-soft)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${printProgress}%`, backgroundColor: 'var(--k-btn-bg)' }}
                      />
                    </div>
                    <div className="flex justify-between text-xs tabular-nums" style={{ color: 'var(--k-muted)' }}>
                      <span>{boothState?.printer.printerName || 'EPSON L3256'} • 4R Glossy</span>
                      <span>{printProgress}%</span>
                    </div>
                  </div>

                  {/* QR Digital Copy Card */}
                  {event?.qrEnabled && session.qrUrl && (
                    <div
                      className="rounded-2xl p-4 flex items-center gap-4"
                      style={{ backgroundColor: 'var(--k-surface)', border: '1px solid var(--k-border)' }}
                    >
                      <div className="bg-white p-2 rounded-xl border border-stone-200 shrink-0">
                        <img
                          src={`/api/qr?text=${encodeURIComponent(session.qrUrl)}`}
                          alt="Download QR Code"
                          className="w-24 h-24"
                        />
                      </div>
                      <div className="space-y-1 min-w-0">
                        <div className="text-sm font-medium">Digital Copy</div>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--k-muted)' }}>
                          Scan with your phone camera to save your full-resolution keepsake photo.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 pt-2">
                    <span className="text-xs" style={{ color: 'var(--k-muted)' }}>
                      {printDone ? `Returning to start in ${resetSeconds}s` : 'Please wait…'}
                    </span>
                    <button
                      onClick={resetToWelcome}
                      className="px-8 py-3.5 rounded-full text-xs uppercase tracking-[0.16em] font-medium transition hover:opacity-90"
                      style={{ backgroundColor: 'var(--k-btn-bg)', color: 'var(--k-btn-fg)' }}
                    >
                      Done
                    </button>
                  </div>
                </div>
              </div>
            </main>
          )}
        </>
      )}

      {/* Subtle Bottom Footer */}
      <footer className="relative z-10 px-6 py-3 text-center text-[11px] tracking-[0.18em] uppercase opacity-40">
        {event?.footerText || 'Koma Self-Photobooth'}
      </footer>
    </div>
  );
};
