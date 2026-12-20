import React, { useEffect, useState } from 'react';
import { EventRecord, KioskFontStyle, KioskMood } from '@koma/shared';
import { api } from '../api';
import { KomaLogo } from './KomaLogo';

interface KioskCustomizerProps {
  event: EventRecord;
  onSaved: () => void;
  onNotify: (msg: string) => void;
}

const MOOD_OPTIONS: Array<{ id: KioskMood; label: string; bg: string; surface: string; ink: string }> = [
  { id: 'ivory', label: 'Ivory', bg: '#F8F6F2', surface: '#FFFFFF', ink: '#1C1917' },
  { id: 'sand', label: 'Warm Sand', bg: '#EFE9E0', surface: '#FAF7F2', ink: '#231F1D' },
  { id: 'blush', label: 'Soft Blush', bg: '#F7EFEF', surface: '#FFFBFB', ink: '#2A1F21' },
  { id: 'sage', label: 'Muted Sage', bg: '#EDF0EC', surface: '#FAFCFA', ink: '#1D2620' },
  { id: 'obsidian', label: 'Obsidian', bg: '#121212', surface: '#1B1B1B', ink: '#F5F2ED' }
];

const ACCENT_PRESETS: Array<{ hex: string; label: string }> = [
  { hex: '', label: 'Default' },
  { hex: '#1C1917', label: 'Charcoal' },
  { hex: '#5C4033', label: 'Espresso' },
  { hex: '#9C5A44', label: 'Terracotta' },
  { hex: '#8F4F5A', label: 'Rose' },
  { hex: '#355243', label: 'Forest' },
  { hex: '#334155', label: 'Slate' },
  { hex: '#9A7B4F', label: 'Gold' }
];

const FONT_OPTIONS: Array<{ id: KioskFontStyle; label: string; sampleClass: string }> = [
  { id: 'editorial', label: 'Editorial Serif', sampleClass: 'font-editorial font-normal tracking-tight' },
  { id: 'modern', label: 'Modern Sans', sampleClass: 'font-sans font-semibold tracking-tight' },
  { id: 'minimal', label: 'Minimal Wide', sampleClass: 'font-sans font-light uppercase tracking-[0.18em]' }
];

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FAF8F5';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#1C1917' : '#FAF8F5';
}

export const KioskCustomizer: React.FC<KioskCustomizerProps> = ({ event, onSaved, onNotify }) => {
  const [draft, setDraft] = useState<EventRecord>(() => ({ ...event }));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setDraft({ ...event });
  }, [event.id]);

  const update = <K extends keyof EventRecord>(key: K, value: EventRecord[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.updateEvent(event.id, {
        mood: draft.mood,
        accentColor: draft.accentColor,
        fontStyle: draft.fontStyle,
        eventDateLabel: draft.eventDateLabel,
        welcomeTitle: draft.welcomeTitle,
        welcomeSubtitle: draft.welcomeSubtitle,
        startButtonText: draft.startButtonText,
        footerText: draft.footerText,
        welcomeBgPath: draft.welcomeBgPath ?? null,
        showKomaLogo: draft.showKomaLogo,
        showSampleCards: draft.showSampleCards
      });
      onSaved();
      onNotify('Kiosk style saved & synced to tablet');
    } catch (err: any) {
      onNotify(err.message || 'Failed to save kiosk style');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setDraft((prev) => ({
      ...prev,
      mood: 'ivory',
      accentColor: '',
      fontStyle: 'editorial',
      startButtonText: 'Tap to Begin',
      footerText: 'Koma Self-Photobooth',
      welcomeBgPath: null,
      showKomaLogo: true,
      showSampleCards: true
    }));
    onNotify('Reset style preview — click Save & Sync to apply');
  };

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await api.uploadWelcomeBg(file);
      update('welcomeBgPath', url);
      onNotify('Background uploaded — click Save & Sync to apply');
    } catch (err: any) {
      onNotify(err.message || 'Background upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const previewHeadingClass =
    draft.fontStyle === 'modern'
      ? 'font-sans font-semibold tracking-tight'
      : draft.fontStyle === 'minimal'
      ? 'font-sans font-light uppercase tracking-[0.18em]'
      : 'font-editorial font-normal tracking-tight';

  const previewStyle: React.CSSProperties = {
    backgroundColor: 'var(--k-bg)',
    color: 'var(--k-ink)',
    ...(draft.accentColor
      ? ({
          '--k-btn-bg': draft.accentColor,
          '--k-btn-fg': getContrastText(draft.accentColor)
        } as React.CSSProperties)
      : {})
  };

  const isDarkMood = draft.mood === 'obsidian';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--op-muted)]">
            {event.name}
          </p>
          <h1 className="font-editorial text-2xl font-normal">Kiosk Style &amp; Branding</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleResetDefaults}
            className="px-4 py-2 rounded-full border border-[var(--op-border)] bg-[var(--op-surface)] text-xs font-medium hover:bg-[var(--op-hover)] transition"
          >
            Reset Defaults
          </button>
          <button
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2 rounded-full bg-[var(--op-accent)] text-[var(--op-accent-fg)] text-xs font-medium hover:opacity-90 transition disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save & Sync to Kiosk'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Simple Controls */}
        <div className="lg:col-span-6 space-y-4">
          {/* 1. Theme Mood */}
          <section className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-3">
            <div className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
              1. Kiosk Mood
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {MOOD_OPTIONS.map((m) => {
                const active = draft.mood === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => update('mood', m.id)}
                    className={`rounded-xl p-2 text-left transition border ${
                      active
                        ? 'border-[var(--op-accent)] ring-1 ring-[var(--op-accent)]'
                        : 'border-[var(--op-border)] hover:opacity-90'
                    }`}
                    style={{ backgroundColor: m.bg, color: m.ink }}
                  >
                    <div
                      className="h-6 rounded-md mb-1.5 border border-black/10"
                      style={{ backgroundColor: m.surface }}
                    />
                    <div className="text-[11px] font-medium truncate">{m.label}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Button Accent Color */}
          <section className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
                2. Button Accent Color
              </span>
              {draft.accentColor && (
                <button
                  onClick={() => update('accentColor', '')}
                  className="text-xs text-[var(--op-muted)] underline hover:text-[var(--op-ink)]"
                >
                  Use theme default
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {ACCENT_PRESETS.map((p) => {
                const active = draft.accentColor === p.hex;
                return (
                  <button
                    key={p.label}
                    title={p.label}
                    onClick={() => update('accentColor', p.hex)}
                    className={`w-8 h-8 rounded-full border flex items-center justify-center text-[10px] transition ${
                      active
                        ? 'border-[var(--op-ink)] ring-2 ring-[var(--op-ink)] ring-offset-2 ring-offset-[var(--op-surface)]'
                        : 'border-[var(--op-border)]'
                    }`}
                    style={{
                      backgroundColor: p.hex || 'var(--op-surface-alt)',
                      color: p.hex ? '#FFFFFF' : 'var(--op-muted)'
                    }}
                  >
                    {!p.hex ? 'Auto' : ''}
                  </button>
                );
              })}
              <label
                title="Custom Color"
                className="w-8 h-8 rounded-full border border-[var(--op-border)] overflow-hidden cursor-pointer flex items-center justify-center bg-[var(--op-surface-alt)]"
              >
                <input
                  type="color"
                  value={draft.accentColor || '#1C1917'}
                  onChange={(e) => update('accentColor', e.target.value)}
                  className="w-10 h-10 cursor-pointer border-0 p-0 bg-transparent"
                />
              </label>
            </div>
          </section>

          {/* 3. Heading Font Style */}
          <section className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-3">
            <div className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
              3. Heading Font Style
            </div>
            <div className="grid grid-cols-3 gap-2">
              {FONT_OPTIONS.map((f) => {
                const active = draft.fontStyle === f.id;
                return (
                  <button
                    key={f.id}
                    onClick={() => update('fontStyle', f.id)}
                    className={`px-3 py-2.5 rounded-full text-xs font-medium border transition ${
                      active
                        ? 'bg-[var(--op-accent)] text-[var(--op-accent-fg)] border-[var(--op-accent)]'
                        : 'bg-[var(--op-surface-alt)] text-[var(--op-ink)] border-[var(--op-border)] hover:bg-[var(--op-hover)]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Welcome Screen Copy */}
          <section className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-3">
            <div className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
              4. Welcome Screen Text
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="text-[var(--op-muted)]">Date / Top Label</label>
                <input
                  type="text"
                  value={draft.eventDateLabel}
                  onChange={(e) => update('eventDateLabel', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[var(--op-muted)]">Welcome Title</label>
                <input
                  type="text"
                  value={draft.welcomeTitle}
                  onChange={(e) => update('welcomeTitle', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[var(--op-muted)]">Welcome Subtitle</label>
                <input
                  type="text"
                  value={draft.welcomeSubtitle}
                  onChange={(e) => update('welcomeSubtitle', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[var(--op-muted)]">Start Button Text</label>
                <input
                  type="text"
                  value={draft.startButtonText}
                  onChange={(e) => update('startButtonText', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[var(--op-muted)]">Footer Text</label>
                <input
                  type="text"
                  value={draft.footerText}
                  onChange={(e) => update('footerText', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)]"
                />
              </div>
            </div>
          </section>

          {/* 5. Welcome Background & Display Toggles */}
          <section className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-3 text-xs">
            <div className="text-xs uppercase tracking-wider text-[var(--op-muted)]">
              5. Background &amp; Display
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="px-4 py-2 rounded-full border border-[var(--op-border)] bg-[var(--op-surface-alt)] font-medium hover:bg-[var(--op-hover)] transition cursor-pointer">
                {uploading ? 'Uploading…' : '↑ Upload Welcome Background'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadBg}
                  className="hidden"
                />
              </label>
              {draft.welcomeBgPath && (
                <button
                  onClick={() => update('welcomeBgPath', null)}
                  className="px-3 py-2 rounded-full text-rose-500 hover:underline"
                >
                  Remove background
                </button>
              )}
            </div>
            <div className="pt-2 border-t border-[var(--op-border)] space-y-2.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span>Show Koma Logo on Welcome Screen</span>
                <input
                  type="checkbox"
                  checked={draft.showKomaLogo}
                  onChange={(e) => update('showKomaLogo', e.target.checked)}
                  className="accent-[var(--op-accent)] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Show Floating Sample Cards</span>
                <input
                  type="checkbox"
                  checked={draft.showSampleCards}
                  onChange={(e) => update('showSampleCards', e.target.checked)}
                  className="accent-[var(--op-accent)] w-4 h-4"
                />
              </label>
            </div>
          </section>
        </div>

        {/* Right: Sticky Live Mini-Kiosk Preview */}
        <div className="lg:col-span-6 lg:sticky lg:top-6 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-[var(--op-muted)] px-1">
            <span className="uppercase tracking-wider">Live Tablet Preview</span>
            <span className="capitalize">{draft.mood} • {draft.fontStyle}</span>
          </div>

          {/* Tablet Bezel */}
          <div className="bg-[var(--op-surface)] border border-[var(--op-border)] rounded-[28px] p-3 shadow-sm">
            <div
              className={`kiosk-${draft.mood} relative rounded-[20px] overflow-hidden min-h-[460px] flex flex-col justify-between transition-colors duration-300`}
              style={previewStyle}
            >
              {/* Uploaded Background */}
              {draft.welcomeBgPath && (
                <>
                  <img
                    src={draft.welcomeBgPath}
                    alt="Welcome Background"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      backgroundColor: isDarkMood
                        ? 'rgba(18, 18, 18, 0.58)'
                        : 'rgba(248, 246, 242, 0.68)'
                    }}
                  />
                </>
              )}

              {/* Preview Header */}
              <div
                className="relative z-10 flex items-center justify-between px-5 py-3 text-[11px]"
                style={{ color: 'var(--k-muted)' }}
              >
                <div className="flex items-center gap-2">
                  <KomaLogo variant="mark" className="w-4 h-4" />
                  <span className="tracking-[0.2em] uppercase font-medium" style={{ color: 'var(--k-ink)' }}>
                    Koma
                  </span>
                </div>
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Ready
                </span>
              </div>

              {/* Preview Center */}
              <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-6 py-6 gap-5">
                {draft.showKomaLogo && (
                  <KomaLogo variant="full" className="w-28 h-auto opacity-90" />
                )}

                <div className="space-y-1.5 max-w-sm">
                  <p className="text-[10px] uppercase tracking-[0.24em]" style={{ color: 'var(--k-muted)' }}>
                    {draft.eventDateLabel || 'KOMA STUDIO BOOTH'}
                  </p>
                  <h2 className={`${previewHeadingClass} text-3xl`}>
                    {draft.welcomeTitle || 'Welcome'}
                  </h2>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--k-muted)' }}>
                    {draft.welcomeSubtitle || 'Step in, choose a frame, and take home a keepsake print.'}
                  </p>
                </div>

                {draft.showSampleCards && (
                  <div className="flex items-center justify-center gap-2.5">
                    <div className="w-10 bg-white p-1 rounded-[2px] shadow border border-stone-200 -rotate-6 flex flex-col gap-0.5">
                      <div className="h-5 rounded-[1px] bg-stone-200" />
                      <div className="h-5 rounded-[1px] bg-stone-300" />
                      <div className="h-5 rounded-[1px] bg-amber-100" />
                    </div>
                    <div className="w-16 bg-white p-1.5 rounded-[2px] shadow-md border border-stone-200 z-10 flex flex-col gap-1">
                      <div className="grid grid-cols-2 gap-0.5">
                        <div className="h-7 rounded-[1px] bg-amber-100" />
                        <div className="h-7 rounded-[1px] bg-stone-300" />
                        <div className="h-7 rounded-[1px] bg-stone-200" />
                        <div className="h-7 rounded-[1px] bg-neutral-300" />
                      </div>
                    </div>
                    <div className="w-10 bg-white p-1 rounded-[2px] shadow border border-stone-200 rotate-6">
                      <div className="h-14 rounded-[1px] bg-stone-200" />
                    </div>
                  </div>
                )}

                <div
                  className="px-8 py-2.5 rounded-full text-[11px] uppercase tracking-[0.16em] font-medium shadow-sm"
                  style={{ backgroundColor: 'var(--k-btn-bg)', color: 'var(--k-btn-fg)' }}
                >
                  {draft.startButtonText || 'Tap to Begin'}
                </div>
              </div>

              {/* Preview Footer */}
              <div className="relative z-10 py-2.5 text-center text-[10px] tracking-[0.18em] uppercase opacity-45">
                {draft.footerText || 'Koma Self-Photobooth'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
