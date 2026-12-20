import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CameraStatus } from '@koma/shared';
import { CameraAdapter } from './types.js';

const execFileAsync = promisify(execFile);

/**
 * Universal HDMI Capture Card / USB Webcam (UVC) adapter using FFmpeg DirectShow on Windows.
 * Works with any camera connected via an HDMI-to-USB capture card or USB webcam.
 */
export class UvcCaptureAdapter implements CameraAdapter {
  readonly id = 'uvc' as const;
  private deviceName: string;

  constructor(deviceName = 'Integrated Webcam') {
    this.deviceName = deviceName;
  }

  async getStatus(): Promise<CameraStatus> {
    try {
      await execFileAsync('ffmpeg', ['-version'], { timeout: 2000 });
      return {
        connected: process.platform === 'win32',
        adapter: 'uvc',
        model: `UVC (${this.deviceName})`,
        error: process.platform === 'win32' ? undefined : 'DirectShow UVC requires Windows host'
      };
    } catch {
      return {
        connected: false,
        adapter: 'uvc',
        error: 'FFmpeg not found on PATH (required for UVC capture card mode)'
      };
    }
  }

  async getLiveViewFrame(): Promise<Buffer> {
    const { stdout } = await execFileAsync(
      'ffmpeg',
      [
        '-f', 'dshow',
        '-i', `video=${this.deviceName}`,
        '-frames:v', '1',
        '-f', 'image2pipe',
        '-vcodec', 'mjpeg',
        '-q:v', '5',
        'pipe:1'
      ],
      { encoding: 'buffer', maxBuffer: 10 * 1024 * 1024, timeout: 4000 }
    );
    return stdout as unknown as Buffer;
  }

  async capturePhoto(outputPath: string): Promise<string> {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f', 'dshow',
        '-i', `video=${this.deviceName}`,
        '-frames:v', '1',
        '-q:v', '2',
        outputPath
      ],
      { timeout: 6000 }
    );
    return outputPath;
  }
}
