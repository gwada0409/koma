import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../../..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const EVENTS_DIR = path.join(DATA_DIR, 'events');
export const TEMPLATES_DIR = path.join(DATA_DIR, 'templates');
export const BRANDING_DIR = path.join(DATA_DIR, 'branding');
export const CERTS_DIR = path.join(DATA_DIR, 'certs');
export const DB_PATH = path.join(DATA_DIR, 'koma.db');

export function ensureDataDirs(): void {
  for (const dir of [DATA_DIR, EVENTS_DIR, TEMPLATES_DIR, BRANDING_DIR, CERTS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getEventDir(slug: string): string {
  const dir = path.join(EVENTS_DIR, slug);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getLanIp(): string {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    const entries = nets[name];
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

export function toRelativeDataUrl(absPath: string): string {
  const rel = path.relative(DATA_DIR, absPath).split(path.sep).join('/');
  return `/data/${rel}`;
}
