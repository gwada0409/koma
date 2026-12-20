import { CameraAdapterId, CameraStatus } from '@koma/shared';
import { getSettings } from '../db.js';
import { DigiCamControlAdapter } from './digiCamControlAdapter.js';
import { MockCameraAdapter } from './mockAdapter.js';
import { CameraAdapter } from './types.js';
import { UvcCaptureAdapter } from './uvcAdapter.js';

class CameraManager {
  private adapter: CameraAdapter = new MockCameraAdapter();
  private mockFallback = new MockCameraAdapter();

  configureFromSettings(): void {
    const settings = getSettings();
    this.setAdapter(settings.cameraAdapter, settings.digiCamControlUrl, settings.uvcDeviceName);
  }

  setAdapter(id: CameraAdapterId, digiUrl?: string, uvcDevice?: string): void {
    if (id === 'digicamcontrol') {
      this.adapter = new DigiCamControlAdapter(digiUrl);
    } else if (id === 'uvc') {
      this.adapter = new UvcCaptureAdapter(uvcDevice);
    } else {
      this.adapter = new MockCameraAdapter();
    }
  }

  async getStatus(): Promise<CameraStatus> {
    return this.adapter.getStatus();
  }

  async getLiveViewFrame(): Promise<Buffer> {
    try {
      return await this.adapter.getLiveViewFrame();
    } catch {
      return this.mockFallback.getLiveViewFrame();
    }
  }

  async capturePhoto(outputPath: string): Promise<string> {
    try {
      return await this.adapter.capturePhoto(outputPath);
    } catch (err) {
      if (this.adapter.id === 'mock') throw err;
      // Graceful fallback to mock camera if hardware is unplugged during testing
      return this.mockFallback.capturePhoto(outputPath);
    }
  }
}

export const cameraManager = new CameraManager();
