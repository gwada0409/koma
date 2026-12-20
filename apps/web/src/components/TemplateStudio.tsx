import React, { useEffect, useState } from 'react';
import { Group, Image as KonvaImage, Layer, Rect, Stage, Text } from 'react-konva';
import { PAPER_DIMENSIONS, PaperType, TemplateLayout, TemplateRecord } from '@koma/shared';
import { api } from '../api';

interface TemplateStudioProps {
  templates: TemplateRecord[];
  onChanged: () => void;
  onNotify: (msg: string) => void;
}

const BG_SWATCHES = [
  { bg: '#FFFFFF', ink: '#1C1917', label: 'White' },
  { bg: '#F7F3EC', ink: '#1C1917', label: 'Warm Ivory' },
  { bg: '#F3E7E4', ink: '#2C2220', label: 'Soft Blush' },
  { bg: '#E8ECE6', ink: '#1F2620', label: 'Muted Sage' },
  { bg: '#18181B', ink: '#F4F4F5', label: 'Obsidian' }
];

function buildPresetLayout(preset: 'strip' | 'grid4' | 'grid3' | 'single', title: string, subtitle: string): {
  paperType: PaperType;
  layout: TemplateLayout;
} {
  if (preset === 'strip') {
    return {
      paperType: 'strip_2x6',
      layout: {
        backgroundColor: '#FFFFFF',
        overlayPngPath: null,
        slots: [
          { id: 's1', slotIndex: 0, x: 45, y: 45, width: 510, height: 360, borderRadius: 4 },
          { id: 's2', slotIndex: 1, x: 45, y: 430, width: 510, height: 360, borderRadius: 4 },
          { id: 's3', slotIndex: 2, x: 45, y: 815, width: 510, height: 360, borderRadius: 4 },
          { id: 's4', slotIndex: 3, x: 45, y: 1200, width: 510, height: 360, borderRadius: 4 }
        ],
        texts: [
          { id: 't1', text: title, x: 45, y: 1615, width: 510, fontSize: 42, fontFamily: 'serif', color: '#1C1917', align: 'center' },
          { id: 't2', text: subtitle, x: 45, y: 1685, width: 510, fontSize: 22, fontFamily: 'sans', color: '#78716C', align: 'center', letterSpacing: 6, uppercase: true }
        ]
      }
    };
  }
  if (preset === 'grid3') {
    return {
      paperType: '4r_portrait',
      layout: {
        backgroundColor: '#F7F3EC',
        overlayPngPath: null,
        slots: [
          { id: 's1', slotIndex: 0, x: 60, y: 60, width: 1080, height: 780, borderRadius: 6 },
          { id: 's2', slotIndex: 1, x: 60, y: 880, width: 520, height: 600, borderRadius: 6 },
          { id: 's3', slotIndex: 2, x: 620, y: 880, width: 520, height: 600, borderRadius: 6 }
        ],
        texts: [
          { id: 't1', text: title, x: 60, y: 1555, width: 1080, fontSize: 58, fontFamily: 'serif', color: '#1C1917', align: 'center' },
          { id: 't2', text: subtitle, x: 60, y: 1645, width: 1080, fontSize: 24, fontFamily: 'sans', color: '#78716C', align: 'center', letterSpacing: 8, uppercase: true }
        ]
      }
    };
  }
  if (preset === 'single') {
    return {
      paperType: '4r_portrait',
      layout: {
        backgroundColor: '#FFFFFF',
        overlayPngPath: null,
        slots: [
          { id: 's1', slotIndex: 0, x: 70, y: 70, width: 1060, height: 1410, borderRadius: 6 }
        ],
        texts: [
          { id: 't1', text: title, x: 70, y: 1555, width: 1060, fontSize: 58, fontFamily: 'serif', color: '#1C1917', align: 'center' },
          { id: 't2', text: subtitle, x: 70, y: 1645, width: 1060, fontSize: 24, fontFamily: 'sans', color: '#78716C', align: 'center', letterSpacing: 8, uppercase: true }
        ]
      }
    };
  }
  return {
    paperType: '4r_portrait',
    layout: {
      backgroundColor: '#FFFFFF',
      overlayPngPath: null,
      slots: [
        { id: 's1', slotIndex: 0, x: 60, y: 60, width: 520, height: 690, borderRadius: 6 },
        { id: 's2', slotIndex: 1, x: 620, y: 60, width: 520, height: 690, borderRadius: 6 },
        { id: 's3', slotIndex: 2, x: 60, y: 790, width: 520, height: 690, borderRadius: 6 },
        { id: 's4', slotIndex: 3, x: 620, y: 790, width: 520, height: 690, borderRadius: 6 }
      ],
      texts: [
        { id: 't1', text: title, x: 60, y: 1555, width: 1080, fontSize: 58, fontFamily: 'serif', color: '#1C1917', align: 'center' },
        { id: 't2', text: subtitle, x: 60, y: 1645, width: 1080, fontSize: 24, fontFamily: 'sans', color: '#78716C', align: 'center', letterSpacing: 8, uppercase: true }
      ]
    }
  };
}

export const TemplateStudio: React.FC<TemplateStudioProps> = ({ templates, onChanged, onNotify }) => {
  const [selectedId, setSelectedId] = useState<string>(templates[0]?.id || '');
  const [draft, setDraft] = useState<TemplateRecord | null>(templates[0] || null);
  const [overlayImg, setOverlayImg] = useState<HTMLImageElement | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedId && templates[0]) {
      setSelectedId(templates[0].id);
      setDraft(structuredClone(templates[0]));
      return;
    }
    const found = templates.find((t) => t.id === selectedId);
    if (found && (!draft || draft.id !== found.id)) {
      setDraft(structuredClone(found));
    }
  }, [templates, selectedId]);

  useEffect(() => {
    const src = draft?.layout.overlayPngPath;
    if (!src) {
      setOverlayImg(null);
      return;
    }
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    img.onload = () => setOverlayImg(img);
  }, [draft?.layout.overlayPngPath]);

  if (!draft) {
    return <div className="text-xs text-[var(--op-muted)]">No templates found.</div>;
  }

  const maxStageHeight = 440;
  const scale = maxStageHeight / draft.heightPx;
  const stageWidth = Math.round(draft.widthPx * scale);
  const stageHeight = Math.round(draft.heightPx * scale);

  const primaryText = draft.layout.texts[0];
  const secondaryText = draft.layout.texts[1];
  const cornerRadius = draft.layout.slots[0]?.borderRadius ?? 4;

  const updateDraftLayout = (updater: (layout: TemplateLayout) => TemplateLayout) => {
    setDraft((prev) => (prev ? { ...prev, layout: updater(prev.layout) } : prev));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.updateTemplate(draft.id, {
        name: draft.name,
        paperType: draft.paperType,
        layout: draft.layout,
        enabled: draft.enabled
      });
      onChanged();
      onNotify(`Saved "${draft.name}" and synced to Kiosk`);
    } finally {
      setSaving(false);
    }
  };

  const handleNewTemplate = async () => {
    const preset = buildPresetLayout('grid4', 'Koma Studio', '2026');
    const created = await api.createTemplate({
      name: `Custom Template ${templates.length + 1}`,
      paperType: preset.paperType,
      layout: preset.layout,
      enabled: true
    });
    onChanged();
    setSelectedId(created.id);
    setDraft(structuredClone(created));
    onNotify(`Created "${created.name}"`);
  };

  const handleApplyPreset = (presetKey: 'strip' | 'grid4' | 'grid3' | 'single') => {
    const title = primaryText?.text || 'Koma Studio';
    const sub = secondaryText?.text || '12.20.26';
    const next = buildPresetLayout(presetKey, title, sub);
    const dims = PAPER_DIMENSIONS[next.paperType];
    setDraft({
      ...draft,
      paperType: next.paperType,
      widthPx: dims.widthPx,
      heightPx: dims.heightPx,
      layout: {
        ...next.layout,
        backgroundColor: draft.layout.backgroundColor,
        overlayPngPath: draft.layout.overlayPngPath
      }
    });
  };

  const handleUploadOverlay = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { url } = await api.uploadOverlay(file);
      updateDraftLayout((l) => ({ ...l, overlayPngPath: url }));
      onNotify('Uploaded PNG overlay frame');
    } catch {
      onNotify('Failed to upload PNG overlay');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--op-muted)]">Dual-Mode Designer</p>
          <h1 className="font-editorial text-2xl font-normal text-[var(--op-ink)]">Template Studio</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleNewTemplate}
            className="px-3.5 py-2 rounded-full border border-[var(--op-border)] bg-[var(--op-surface)] text-xs font-medium text-[var(--op-ink)] hover:bg-[var(--op-hover)] transition"
          >
            + New Template
          </button>
          <label className="px-3.5 py-2 rounded-full border border-[var(--op-border)] bg-[var(--op-surface)] text-xs font-medium text-[var(--op-ink)] hover:bg-[var(--op-hover)] transition cursor-pointer">
            ↑ Upload Canva PNG
            <input type="file" accept="image/png" onChange={handleUploadOverlay} className="hidden" />
          </label>
          <button
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2 rounded-full bg-[var(--op-accent)] text-[var(--op-accent-fg)] text-xs font-medium hover:opacity-90 transition disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save Template'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Template List + Grid Presets */}
        <div className="lg:col-span-3 bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-3.5 space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs uppercase tracking-wider text-[var(--op-muted)] px-1">Templates</div>
            <div className="space-y-1">
              {templates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    setSelectedId(t.id);
                    setDraft(structuredClone(t));
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium transition flex items-center justify-between ${
                    t.id === draft.id
                      ? 'bg-[var(--op-accent)] text-[var(--op-accent-fg)]'
                      : 'text-[var(--op-ink)] hover:bg-[var(--op-hover)]'
                  }`}
                >
                  <span className="truncate">{t.name}</span>
                  <span className="opacity-60">{t.layout.slots.length}p</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-[var(--op-border)]">
            <div className="text-xs uppercase tracking-wider text-[var(--op-muted)] px-1">Quick Grid Presets</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button onClick={() => handleApplyPreset('strip')} className="px-2.5 py-2 rounded-xl border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs text-[var(--op-ink)] hover:bg-[var(--op-hover)]">2×6 Strip</button>
              <button onClick={() => handleApplyPreset('grid4')} className="px-2.5 py-2 rounded-xl border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs text-[var(--op-ink)] hover:bg-[var(--op-hover)]">4-Grid 4R</button>
              <button onClick={() => handleApplyPreset('grid3')} className="px-2.5 py-2 rounded-xl border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs text-[var(--op-ink)] hover:bg-[var(--op-hover)]">3-Editorial</button>
              <button onClick={() => handleApplyPreset('single')} className="px-2.5 py-2 rounded-xl border border-[var(--op-border)] bg-[var(--op-surface-alt)] text-xs text-[var(--op-ink)] hover:bg-[var(--op-hover)]">1-Portrait</button>
            </div>
          </div>
        </div>

        {/* Center: Interactive Konva Canvas */}
        <div className="lg:col-span-5 bg-[var(--op-mat)] border border-[var(--op-border)] rounded-2xl p-6 flex flex-col items-center justify-center min-h-[490px] gap-3">
          <div className="shadow-lg rounded-[2px] overflow-hidden bg-white">
            <Stage width={stageWidth} height={stageHeight}>
              <Layer>
                {/* Background */}
                <Rect
                  x={0}
                  y={0}
                  width={stageWidth}
                  height={stageHeight}
                  fill={draft.layout.backgroundColor || '#FFFFFF'}
                />

                {/* Draggable Photo Slots */}
                {draft.layout.slots.map((slot) => (
                  <Group
                    key={slot.id}
                    x={slot.x * scale}
                    y={slot.y * scale}
                    draggable
                    onDragEnd={(e) => {
                      const newX = Math.max(0, Math.round(e.target.x() / scale));
                      const newY = Math.max(0, Math.round(e.target.y() / scale));
                      updateDraftLayout((l) => ({
                        ...l,
                        slots: l.slots.map((s) => (s.id === slot.id ? { ...s, x: newX, y: newY } : s))
                      }));
                    }}
                  >
                    <Rect
                      width={slot.width * scale}
                      height={slot.height * scale}
                      fill="#DCD6CC"
                      stroke="#78716C"
                      strokeWidth={1}
                      dash={[4, 4]}
                      cornerRadius={(slot.borderRadius ?? 0) * scale}
                    />
                    <Text
                      text={`#${slot.slotIndex + 1}`}
                      width={slot.width * scale}
                      height={slot.height * scale}
                      align="center"
                      verticalAlign="middle"
                      fontSize={13}
                      fill="#57534E"
                    />
                  </Group>
                ))}

                {/* Optional PNG Frame Overlay */}
                {overlayImg && (
                  <KonvaImage
                    image={overlayImg}
                    x={0}
                    y={0}
                    width={stageWidth}
                    height={stageHeight}
                    listening={false}
                  />
                )}

                {/* Text Layers */}
                {draft.layout.texts.map((t) => (
                  <Text
                    key={t.id}
                    x={t.x * scale}
                    y={t.y * scale}
                    width={t.width * scale}
                    text={t.uppercase ? t.text.toUpperCase() : t.text}
                    fontSize={Math.max(8, t.fontSize * scale)}
                    fontFamily={t.fontFamily === 'serif' ? 'Georgia, serif' : 'sans-serif'}
                    fill={t.color}
                    align={t.align}
                    letterSpacing={(t.letterSpacing || 0) * scale}
                    draggable
                    onDragEnd={(e) => {
                      const newX = Math.round(e.target.x() / scale);
                      const newY = Math.round(e.target.y() / scale);
                      updateDraftLayout((l) => ({
                        ...l,
                        texts: l.texts.map((tx) => (tx.id === t.id ? { ...tx, x: newX, y: newY } : tx))
                      }));
                    }}
                  />
                ))}
              </Layer>
            </Stage>
          </div>
          <span className="text-xs text-[var(--op-muted)] font-mono">
            {PAPER_DIMENSIONS[draft.paperType].label} • {draft.widthPx}×{draft.heightPx} px (Drag slots/text to reposition)
          </span>
        </div>

        {/* Right: Properties Inspector */}
        <div className="lg:col-span-4 bg-[var(--op-surface)] border border-[var(--op-border)] rounded-2xl p-4 space-y-4">
          <div className="text-xs uppercase tracking-wider text-[var(--op-muted)]">Design Properties</div>

          <div className="space-y-1.5">
            <label className="text-xs text-[var(--op-muted)] block">Template Name</label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)] text-xs text-[var(--op-ink)]"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs text-[var(--op-muted)] block">Frame Background</label>
            <div className="flex items-center gap-2">
              {BG_SWATCHES.map((sw) => (
                <button
                  key={sw.bg}
                  title={sw.label}
                  onClick={() =>
                    updateDraftLayout((l) => ({
                      ...l,
                      backgroundColor: sw.bg,
                      texts: l.texts.map((t, idx) => ({
                        ...t,
                        color: idx === 0 ? sw.ink : t.color
                      }))
                    }))
                  }
                  className="w-7 h-7 rounded-full border border-[var(--op-border)]"
                  style={{ backgroundColor: sw.bg }}
                />
              ))}
            </div>
          </div>

          {primaryText && (
            <div className="space-y-1.5">
              <label className="text-xs text-[var(--op-muted)] block">Event Title</label>
              <input
                type="text"
                value={primaryText.text}
                onChange={(e) =>
                  updateDraftLayout((l) => ({
                    ...l,
                    texts: l.texts.map((t, i) => (i === 0 ? { ...t, text: e.target.value } : t))
                  }))
                }
                className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)] text-xs text-[var(--op-ink)]"
              />
            </div>
          )}

          {secondaryText && (
            <div className="space-y-1.5">
              <label className="text-xs text-[var(--op-muted)] block">Subtitle / Date</label>
              <input
                type="text"
                value={secondaryText.text}
                onChange={(e) =>
                  updateDraftLayout((l) => ({
                    ...l,
                    texts: l.texts.map((t, i) => (i === 1 ? { ...t, text: e.target.value } : t))
                  }))
                }
                className="w-full px-3 py-2 rounded-xl bg-[var(--op-surface-alt)] border border-[var(--op-border)] text-xs text-[var(--op-ink)]"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-[var(--op-muted)]">
              <span>Slot Corner Softness</span>
              <span>{cornerRadius}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={36}
              value={cornerRadius}
              onChange={(e) => {
                const val = Number(e.target.value);
                updateDraftLayout((l) => ({
                  ...l,
                  slots: l.slots.map((s) => ({ ...s, borderRadius: val }))
                }));
              }}
              className="w-full accent-[var(--op-accent)]"
            />
          </div>

          {draft.layout.overlayPngPath && (
            <div className="flex items-center justify-between text-xs bg-[var(--op-surface-alt)] border border-[var(--op-border)] rounded-xl px-3 py-2">
              <span>PNG Overlay Active</span>
              <button
                onClick={() => updateDraftLayout((l) => ({ ...l, overlayPngPath: null }))}
                className="text-rose-500 hover:underline"
              >
                Remove
              </button>
            </div>
          )}

          <label className="flex items-center justify-between pt-2 border-t border-[var(--op-border)] text-xs cursor-pointer">
            <span>Show on Tablet Kiosk</span>
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
              className="accent-[var(--op-accent)] w-4 h-4"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
