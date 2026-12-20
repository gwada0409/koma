import React from 'react';
import { FILTERS, FilterId, ShotRecord, TemplateRecord } from '@koma/shared';

interface TemplatePreviewProps {
  template: TemplateRecord;
  shots?: ShotRecord[];
  filterId?: FilterId;
  maxWidthPx?: number;
  interactiveRetake?: boolean;
  onRetakeSlot?: (slotIndex: number) => void;
}

export const TemplatePreview: React.FC<TemplatePreviewProps> = ({
  template,
  shots = [],
  filterId = 'natural',
  maxWidthPx = 260,
  interactiveRetake = false,
  onRetakeSlot
}) => {
  const scale = maxWidthPx / template.widthPx;
  const displayWidth = Math.round(template.widthPx * scale);
  const displayHeight = Math.round(template.heightPx * scale);

  const filterDef = FILTERS.find((f) => f.id === filterId) || FILTERS[0];
  const shotMap = new Map<number, ShotRecord>();
  for (const s of shots) shotMap.set(s.slotIndex, s);

  return (
    <div
      className="relative shadow-lg rounded-[3px] overflow-hidden select-none"
      style={{
        width: `${displayWidth}px`,
        height: `${displayHeight}px`,
        backgroundColor: template.layout.backgroundColor || '#FFFFFF'
      }}
    >
      {/* 1. Photo Slots */}
      {template.layout.slots.map((slot) => {
        const shot = shotMap.get(slot.slotIndex);
        return (
          <div
            key={slot.id}
            onClick={() => interactiveRetake && onRetakeSlot?.(slot.slotIndex)}
            className={`group absolute overflow-hidden bg-stone-200/80 ${
              interactiveRetake ? 'cursor-pointer' : ''
            }`}
            style={{
              left: `${slot.x * scale}px`,
              top: `${slot.y * scale}px`,
              width: `${slot.width * scale}px`,
              height: `${slot.height * scale}px`,
              borderRadius: `${(slot.borderRadius ?? 0) * scale}px`
            }}
          >
            {shot ? (
              <img
                src={`${shot.rawUrl}?t=${encodeURIComponent(shot.capturedAt)}`}
                alt={`Frame ${slot.slotIndex + 1}`}
                className="w-full h-full object-cover"
                style={{ filter: filterDef.cssFilter }}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[11px] font-mono text-stone-500">
                #{slot.slotIndex + 1}
              </div>
            )}

            {interactiveRetake && (
              <div className="absolute inset-0 bg-stone-950/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                <span className="px-2.5 py-1 rounded-full bg-white text-stone-900 text-xs font-medium shadow">
                  ↺ Retake
                </span>
              </div>
            )}
          </div>
        );
      })}

      {/* 2. Optional PNG Frame Overlay */}
      {template.layout.overlayPngPath && (
        <img
          src={template.layout.overlayPngPath}
          alt="Frame Overlay"
          className="pointer-events-none absolute inset-0 w-full h-full object-fill"
        />
      )}

      {/* 3. Text Layers */}
      {template.layout.texts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-none absolute leading-none"
          style={{
            left: `${t.x * scale}px`,
            top: `${t.y * scale}px`,
            width: `${t.width * scale}px`,
            fontSize: `${Math.max(8, t.fontSize * scale)}px`,
            fontFamily:
              t.fontFamily === 'serif'
                ? 'Georgia, "Iowan Old Style", "Times New Roman", serif'
                : 'system-ui, -apple-system, sans-serif',
            color: t.color,
            textAlign: t.align,
            letterSpacing: t.letterSpacing ? `${t.letterSpacing * scale}px` : undefined,
            textTransform: t.uppercase ? 'uppercase' : 'none'
          }}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
};
