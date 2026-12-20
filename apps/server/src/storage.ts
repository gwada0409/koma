import QRCode from 'qrcode';
import { getSettings } from './db.js';
import { getLanIp } from './paths.js';

export function buildSessionDownloadUrl(sessionId: string, port: number): string {
  const settings = getSettings();
  const base = settings.publicBaseUrl?.trim()
    ? settings.publicBaseUrl.trim().replace(/\/$/, '')
    : `http://${getLanIp()}:${port}`;
  return `${base}/download/${sessionId}`;
}

export async function generateQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: 'svg',
    margin: 1,
    color: {
      dark: '#1C1917',
      light: '#FFFFFF'
    }
  });
}
