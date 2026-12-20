import { Readable } from 'node:stream';
import { CameraAdapterId, CameraStatus } from '@koma/shared';

export interface CameraAdapter {
  readonly id: CameraAdapterId;
  getStatus(): Promise<CameraStatus>;
  getLiveViewFrame(): Promise<Buffer>;
  getLiveViewStream?(): Readable;
  capturePhoto(outputPath: string): Promise<string>;
  dispose?(): Promise<void>;
}
