import fs from 'node:fs/promises';
import { CameraStatus } from '@koma/shared';
import { CameraAdapter } from './types.js';

/**
 * Windows universal DSLR adapter powered by digiCamControl's local web server (default http://localhost:5513).
 * Supports Canon, Nikon, and Sony cameras over USB with live view and full-resolution capture.
 */
export class DigiCamControlAdapter implements CameraAdapter {
  readonly id = 'digicamcontrol' as const;
  private baseUrl: string;

  constructor(baseUrl = 'http://localhost:5513') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async getStatus(): Promise<CameraStatus> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1800);
      const res = await fetch(`${this.baseUrl}/?CMD=Get_Property&param1=camera.name`, {
        signal: controller.signal
      });
      clearTimeout(timeout);
      if (!res.ok) {
        return { connected: false, adapter: 'digicamcontrol', error: `HTTP ${res.status}` };
      }
      const text = (await res.text()).trim();
      return {
        connected: true,
        adapter: 'digicamcontrol',
        model: text || 'DSLR via digiCamControl'
      };
    } catch {
      return {
        connected: false,
        adapter: 'digicamcontrol',
        error: `digiCamControl not reachable at ${this.baseUrl}`
      };
    }
  }

  async getLiveViewFrame(): Promise<Buffer> {
    const res = await fetch(`${this.baseUrl}/liveview.jpg`);
    if (!res.ok) {
      throw new Error(`digiCamControl live view failed: HTTP ${res.status}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async capturePhoto(outputPath: string): Promise<string> {
    // Trigger capture and fetch last captured image
    const capRes = await fetch(`${this.baseUrl}/?CMD=Capture`);
    if (!capRes.ok) {
      throw new Error(`digiCamControl capture failed: HTTP ${capRes.status}`);
    }
    // Wait briefly for camera transfer, then download latest photo
    await new Promise((r) => setTimeout(r, 900));
    const imgRes = await fetch(`${this.baseUrl}/image/last.jpg`);
    if (!imgRes.ok) {
      throw new Error(`Failed to fetch captured photo from digiCamControl: HTTP ${imgRes.status}`);
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    await fs.writeFile(outputPath, buf);
    return outputPath;
  }
}
