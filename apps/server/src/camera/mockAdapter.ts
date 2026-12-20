import fs from 'node:fs/promises';
import sharp from 'sharp';
import { CameraStatus } from '@koma/shared';
import { CameraAdapter } from './types.js';

const PALETTES = [
  { a: '#E7DDD0', b: '#C7B49E', accent: '#6B5B4B', label: 'STUDIO 01' },
  { a: '#DCD5CB', b: '#B5AAA0', accent: '#564E46', label: 'STUDIO 02' },
  { a: '#EADCD0', b: '#CDB5A0', accent: '#755B47', label: 'STUDIO 03' },
  { a: '#D5CFC7', b: '#ABA298', accent: '#4C4640', label: 'STUDIO 04' }
];

export class MockCameraAdapter implements CameraAdapter {
  readonly id = 'mock' as const;
  private shotCounter = 0;

  async getStatus(): Promise<CameraStatus> {
    return {
      connected: true,
      adapter: 'mock',
      model: 'Koma Studio Demo Camera'
    };
  }

  private buildStudioSvg(width: number, height: number, paletteIdx: number, subtitle: string): Buffer {
    const p = PALETTES[paletteIdx % PALETTES.length];
    const cx = Math.round(width / 2);
    const cy = Math.round(height * 0.42);
    const r = Math.round(Math.min(width, height) * 0.14);
    const svg = `
      <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${p.a}" />
            <stop offset="100%" stop-color="${p.b}" />
          </linearGradient>
        </defs>
        <rect width="100%" height="100%" fill="url(#bg)" />
        <circle cx="${cx}" cy="${cy - r * 0.2}" r="${r}" fill="none" stroke="${p.accent}" stroke-width="5" opacity="0.35" />
        <path d="M ${cx - r * 1.9} ${cy + r * 2.4} Q ${cx} ${cy + r * 0.5} ${cx + r * 1.9} ${cy + r * 2.4}" fill="none" stroke="${p.accent}" stroke-width="5" stroke-linecap="round" opacity="0.35" />
        <text x="${cx}" y="${Math.round(height * 0.86)}" text-anchor="middle" font-family="Georgia, serif" font-size="${Math.round(width * 0.036)}" fill="${p.accent}" opacity="0.7">${subtitle}</text>
      </svg>
    `;
    return Buffer.from(svg);
  }

  async getLiveViewFrame(): Promise<Buffer> {
    const sec = new Date().toLocaleTimeString('en-US', { hour12: false });
    const svg = this.buildStudioSvg(640, 480, 0, `LIVE PREVIEW • ${sec}`);
    return sharp(svg).jpeg({ quality: 75 }).toBuffer();
  }

  async capturePhoto(outputPath: string): Promise<string> {
    const idx = this.shotCounter++;
    const p = PALETTES[idx % PALETTES.length];
    const svg = this.buildStudioSvg(1600, 1200, idx, `${p.label} • TAKE ${idx + 1}`);
    const jpg = await sharp(svg).jpeg({ quality: 92 }).toBuffer();
    await fs.writeFile(outputPath, jpg);
    return outputPath;
  }
}
