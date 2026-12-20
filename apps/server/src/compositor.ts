import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { FilterId, ShotRecord, TemplateRecord, TextLayer } from '@koma/shared';
import { DATA_DIR } from './paths.js';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function applyFilter(imgBuffer: Buffer, filterId: FilterId): Promise<Buffer> {
  const s = sharp(imgBuffer);
  switch (filterId) {
    case 'noir':
      return s.grayscale().linear(1.16, -12).toBuffer();
    case 'warm':
      return s.modulate({ brightness: 1.03, saturation: 1.15 }).tint({ r: 255, g: 242, b: 228 }).toBuffer();
    case 'cool':
      return s.modulate({ brightness: 1.02, saturation: 0.88 }).tint({ r: 235, g: 244, b: 255 }).toBuffer();
    case 'film':
      return s.modulate({ brightness: 1.04, saturation: 0.85 }).linear(0.95, 8).tint({ r: 252, g: 238, b: 222 }).toBuffer();
    case 'soft':
      return s.modulate({ brightness: 1.07, saturation: 1.04 }).linear(0.92, 10).toBuffer();
    case 'natural':
    default:
      return imgBuffer;
  }
}

async function prepareSlotImage(
  rawPath: string,
  width: number,
  height: number,
  borderRadius: number,
  filterId: FilterId
): Promise<Buffer> {
  const resized = await sharp(rawPath)
    .rotate()
    .resize(Math.round(width), Math.round(height), { fit: 'cover', position: 'centre' })
    .toBuffer();

  const filtered = await applyFilter(resized, filterId);

  if (borderRadius <= 0) {
    return filtered;
  }

  const w = Math.round(width);
  const h = Math.round(height);
  const r = Math.min(Math.round(borderRadius), Math.floor(Math.min(w, h) / 2));
  const maskSvg = Buffer.from(
    `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${w}" height="${h}" rx="${r}" ry="${r}" fill="#ffffff"/></svg>`
  );

  return sharp(filtered)
    .ensureAlpha()
    .composite([{ input: maskSvg, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

function buildTextOverlaySvg(width: number, height: number, texts: TextLayer[]): Buffer {
  const nodes = texts
    .map((t) => {
      const content = escapeXml(t.uppercase ? t.text.toUpperCase() : t.text);
      const fontFamily = t.fontFamily === 'serif' ? 'Georgia, Times New Roman, serif' : 'Helvetica, Arial, sans-serif';
      const anchor = t.align === 'left' ? 'start' : t.align === 'right' ? 'end' : 'middle';
      const textX =
        t.align === 'left' ? t.x : t.align === 'right' ? t.x + t.width : t.x + t.width / 2;
      const textY = t.y + t.fontSize;
      const letterSpacing = t.letterSpacing ? `letter-spacing="${t.letterSpacing}"` : '';
      return `<text x="${textX}" y="${textY}" text-anchor="${anchor}" font-family="${fontFamily}" font-size="${t.fontSize}" fill="${t.color}" ${letterSpacing}>${content}</text>`;
    })
    .join('\n');

  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${nodes}</svg>`
  );
}

export interface CompositeResult {
  finalImagePath: string;
  printImagePath: string;
}

export async function renderSessionComposite(options: {
  template: TemplateRecord;
  shots: ShotRecord[];
  filterId: FilterId;
  outputDir: string;
  sessionId: string;
  autoTile2x6: boolean;
}): Promise<CompositeResult> {
  const { template, shots, filterId, outputDir, sessionId, autoTile2x6 } = options;
  const { widthPx, heightPx, layout } = template;

  const shotByIndex = new Map<number, ShotRecord>();
  for (const s of shots) {
    shotByIndex.set(s.slotIndex, s);
  }

  const composites: sharp.OverlayOptions[] = [];

  // 1. Photo slots
  for (const slot of layout.slots) {
    const shot = shotByIndex.get(slot.slotIndex);
    if (!shot || !fs.existsSync(shot.rawImagePath)) continue;
    const slotBuf = await prepareSlotImage(
      shot.rawImagePath,
      slot.width,
      slot.height,
      slot.borderRadius ?? 0,
      filterId
    );
    composites.push({
      input: slotBuf,
      left: Math.round(slot.x),
      top: Math.round(slot.y)
    });
  }

  // 2. Optional PNG Frame Overlay (uploaded from Canva/Photoshop)
  if (layout.overlayPngPath) {
    const overlayAbs = layout.overlayPngPath.startsWith('/data/')
      ? path.join(DATA_DIR, layout.overlayPngPath.replace(/^\/data\//, ''))
      : layout.overlayPngPath;
    if (fs.existsSync(overlayAbs)) {
      const overlayBuf = await sharp(overlayAbs)
        .resize(widthPx, heightPx, { fit: 'fill' })
        .png()
        .toBuffer();
      composites.push({ input: overlayBuf, left: 0, top: 0 });
    }
  }

  // 3. Text layers
  if (layout.texts && layout.texts.length > 0) {
    composites.push({
      input: buildTextOverlaySvg(widthPx, heightPx, layout.texts),
      left: 0,
      top: 0
    });
  }

  const finalImagePath = path.join(outputDir, `session-${sessionId}-final.jpg`);
  const baseCanvas = sharp({
    create: {
      width: widthPx,
      height: heightPx,
      channels: 4,
      background: layout.backgroundColor || '#FFFFFF'
    }
  });

  const finalBuffer = await baseCanvas
    .composite(composites)
    .withMetadata({ density: 300 })
    .jpeg({ quality: 95 })
    .toBuffer();

  await fs.promises.writeFile(finalImagePath, finalBuffer);

  // 4. Print sheet: auto-tile 2x6 strips side-by-side onto 4R (1200x1800) for Epson L3256
  let printImagePath = finalImagePath;
  if (template.paperType === 'strip_2x6' && autoTile2x6) {
    printImagePath = path.join(outputDir, `session-${sessionId}-print-4r.jpg`);
    await sharp({
      create: {
        width: 1200,
        height: 1800,
        channels: 4,
        background: '#FFFFFF'
      }
    })
      .composite([
        { input: finalBuffer, left: 0, top: 0 },
        { input: finalBuffer, left: 600, top: 0 }
      ])
      .withMetadata({ density: 300 })
      .jpeg({ quality: 95 })
      .toFile(printImagePath);
  }

  return { finalImagePath, printImagePath };
}
