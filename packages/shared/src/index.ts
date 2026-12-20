export type KioskMood = 'ivory' | 'obsidian' | 'sand' | 'blush' | 'sage';

export type OperatorTheme = 'ivory' | 'sand' | 'obsidian' | 'slate';

export type KioskFontStyle = 'editorial' | 'modern' | 'minimal';

export type PaperType = '4r_portrait' | '4r_landscape' | 'strip_2x6';

export type CameraAdapterId = 'digicamcontrol' | 'uvc' | 'webcam' | 'mock';

export type FilterId = 'natural' | 'noir' | 'warm' | 'cool' | 'film' | 'soft';

export type KioskStep = 'welcome' | 'templates' | 'capture' | 'review' | 'print' | 'paused';

export interface FilterDefinition {
  id: FilterId;
  name: string;
  cssFilter: string;
}

export const FILTERS: FilterDefinition[] = [
  { id: 'natural', name: 'Natural', cssFilter: 'none' },
  { id: 'noir', name: 'Noir B&W', cssFilter: 'grayscale(100%) contrast(1.16) brightness(0.98)' },
  { id: 'warm', name: 'Warm', cssFilter: 'sepia(20%) saturate(1.18) brightness(1.03)' },
  { id: 'cool', name: 'Cool', cssFilter: 'hue-rotate(10deg) saturate(0.86) contrast(1.06) brightness(1.02)' },
  { id: 'film', name: 'Film', cssFilter: 'sepia(30%) contrast(0.94) brightness(1.04) saturate(0.88)' },
  { id: 'soft', name: 'Soft', cssFilter: 'brightness(1.07) contrast(0.91) saturate(1.04)' }
];

export const PAPER_DIMENSIONS: Record<PaperType, { widthPx: number; heightPx: number; label: string }> = {
  '4r_portrait': { widthPx: 1200, heightPx: 1800, label: '4R Portrait (4×6")' },
  '4r_landscape': { widthPx: 1800, heightPx: 1200, label: '4R Landscape (6×4")' },
  'strip_2x6': { widthPx: 600, heightPx: 1800, label: '2×6" Strip (Auto-2x on 4R)' }
};

export interface PhotoSlot {
  id: string;
  slotIndex: number; // 0-based
  x: number;         // in template px
  y: number;
  width: number;
  height: number;
  borderRadius: number;
  rotation?: number;
}

export interface TextLayer {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  fontFamily: 'serif' | 'sans';
  color: string;
  align: 'left' | 'center' | 'right';
  letterSpacing?: number;
  uppercase?: boolean;
}

export interface TemplateLayout {
  backgroundColor: string;
  overlayPngPath?: string | null;
  slots: PhotoSlot[];
  texts: TextLayer[];
}

export interface TemplateRecord {
  id: string;
  name: string;
  paperType: PaperType;
  widthPx: number;
  heightPx: number;
  layout: TemplateLayout;
  enabled: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface EventRecord {
  id: string;
  name: string;
  slug: string;
  mood: KioskMood;
  welcomeTitle: string;
  welcomeSubtitle: string;
  eventDateLabel: string;
  welcomeBgPath?: string | null;
  accentColor: string;
  fontStyle: KioskFontStyle;
  startButtonText: string;
  footerText: string;
  showKomaLogo: boolean;
  showSampleCards: boolean;
  countdownSec: number;
  maxCopies: number;
  resetTimeoutSec: number;
  allowFiltersRetake: boolean;
  qrEnabled: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface ShotRecord {
  id: string;
  sessionId: string;
  slotIndex: number;
  rawImagePath: string;
  rawUrl: string;
  capturedAt: string;
}

export interface SessionRecord {
  id: string;
  eventId: string;
  templateId: string;
  templateName?: string;
  filterId: FilterId;
  finalImagePath?: string | null;
  finalUrl?: string | null;
  printImagePath?: string | null;
  qrUrl?: string | null;
  uploadStatus: 'pending' | 'uploaded' | 'failed' | 'disabled';
  copiesPrinted: number;
  shots: ShotRecord[];
  createdAt: string;
}

export interface CameraStatus {
  connected: boolean;
  adapter: CameraAdapterId;
  model?: string;
  error?: string;
}

export interface PrinterStatus {
  connected: boolean;
  printerName: string;
  autoTile2x6: boolean;
  paperUsed: number;
  paperLimit: number;
  availablePrinters: string[];
}

export interface BoothLiveState {
  paused: boolean;
  kioskConnected: boolean;
  kioskStep: KioskStep;
  activeEventId: string | null;
  camera: CameraStatus;
  printer: PrinterStatus;
  sessionsToday: number;
  kioskUrl: string;
  kioskHttpUrl?: string;
}

export interface AppSettings {
  cameraAdapter: CameraAdapterId;
  digiCamControlUrl: string;
  uvcDeviceName: string;
  printerName: string;
  autoTile2x6: boolean;
  paperUsed: number;
  paperLimit: number;
  publicBaseUrl: string;
  operatorTheme: OperatorTheme;
}
