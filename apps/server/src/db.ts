import { DatabaseSync } from 'node:sqlite';
import { v4 as uuid } from 'uuid';
import {
  AppSettings,
  EventRecord,
  FilterId,
  PAPER_DIMENSIONS,
  PaperType,
  SessionRecord,
  ShotRecord,
  TemplateLayout,
  TemplateRecord
} from '@koma/shared';
import { DB_PATH, ensureDataDirs, toRelativeDataUrl } from './paths.js';

ensureDataDirs();
export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      mood TEXT NOT NULL DEFAULT 'ivory',
      welcome_title TEXT NOT NULL,
      welcome_subtitle TEXT NOT NULL DEFAULT 'Step in, choose a frame, and take home a keepsake print.',
      event_date_label TEXT NOT NULL DEFAULT '',
      welcome_bg_path TEXT,
      accent_color TEXT NOT NULL DEFAULT '',
      font_style TEXT NOT NULL DEFAULT 'editorial',
      start_button_text TEXT NOT NULL DEFAULT 'Tap to Begin',
      footer_text TEXT NOT NULL DEFAULT 'Koma Self-Photobooth',
      show_koma_logo INTEGER NOT NULL DEFAULT 1,
      show_sample_cards INTEGER NOT NULL DEFAULT 1,
      countdown_sec INTEGER NOT NULL DEFAULT 3,
      max_copies INTEGER NOT NULL DEFAULT 2,
      reset_timeout_sec INTEGER NOT NULL DEFAULT 20,
      allow_filters_retake INTEGER NOT NULL DEFAULT 1,
      qr_enabled INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      paper_type TEXT NOT NULL,
      width_px INTEGER NOT NULL,
      height_px INTEGER NOT NULL,
      layout_json TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
      filter_id TEXT NOT NULL DEFAULT 'natural',
      final_image_path TEXT,
      print_image_path TEXT,
      qr_url TEXT,
      upload_status TEXT NOT NULL DEFAULT 'pending',
      copies_printed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shots (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      slot_index INTEGER NOT NULL,
      raw_image_path TEXT NOT NULL,
      captured_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS print_jobs (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      copies INTEGER NOT NULL DEFAULT 1,
      printer_name TEXT NOT NULL,
      status TEXT NOT NULL,
      error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Safe migrations for existing Windows koma.db databases
  ensureColumn('events', 'accent_color', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('events', 'font_style', "TEXT NOT NULL DEFAULT 'editorial'");
  ensureColumn('events', 'start_button_text', "TEXT NOT NULL DEFAULT 'Tap to Begin'");
  ensureColumn('events', 'footer_text', "TEXT NOT NULL DEFAULT 'Koma Self-Photobooth'");
  ensureColumn('events', 'show_koma_logo', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('events', 'show_sample_cards', 'INTEGER NOT NULL DEFAULT 1');

  seedDefaults();
}

function seedDefaults(): void {
  const defaultSettings: Record<string, string> = {
    cameraAdapter: 'mock',
    digiCamControlUrl: 'http://localhost:5513',
    uvcDeviceName: 'Integrated Webcam',
    printerName: 'EPSON L3256 Series',
    autoTile2x6: 'true',
    paperUsed: '0',
    paperLimit: '50',
    publicBaseUrl: '',
    operatorTheme: 'ivory'
  };
  const upsertSetting = db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaultSettings)) {
    upsertSetting.run(k, v);
  }

  const eventCount = Number((db.prepare('SELECT COUNT(*) as c FROM events').get() as any)?.c ?? 0);
  if (eventCount === 0) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO events (
        id, name, slug, mood, welcome_title, welcome_subtitle, event_date_label,
        countdown_sec, max_copies, reset_timeout_sec, allow_filters_retake, qr_enabled, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuid(),
      "Sofia's 18th Birthday",
      'sofia-18th',
      'ivory',
      'Sofia, Eighteen',
      'Step in, choose a frame, and take home a keepsake print.',
      'DECEMBER 20, 2026',
      3,
      2,
      20,
      1,
      1,
      1,
      now
    );
  }

  const templateCount = Number((db.prepare('SELECT COUNT(*) as c FROM templates').get() as any)?.c ?? 0);
  if (templateCount === 0) {
    const now = new Date().toISOString();
    const starterTemplates: Array<{
      name: string;
      paperType: PaperType;
      sortOrder: number;
      layout: TemplateLayout;
    }> = [
      {
        name: 'Classic Strip',
        paperType: 'strip_2x6',
        sortOrder: 0,
        layout: {
          backgroundColor: '#FFFFFF',
          overlayPngPath: null,
          slots: [
            { id: 's1', slotIndex: 0, x: 45, y: 45, width: 510, height: 360, borderRadius: 4 },
            { id: 's2', slotIndex: 1, x: 45, y: 430, width: 510, height: 360, borderRadius: 4 },
            { id: 's3', slotIndex: 2, x: 45, y: 815, width: 510, height: 360, borderRadius: 4 },
            { id: 's4', slotIndex: 3, x: 45, y: 1200, width: 510, height: 360, borderRadius: 4 }
          ],
          texts: [
            { id: 't1', text: 'Sofia, Eighteen', x: 45, y: 1615, width: 510, fontSize: 42, fontFamily: 'serif', color: '#1C1917', align: 'center' },
            { id: 't2', text: '12.20.26', x: 45, y: 1685, width: 510, fontSize: 22, fontFamily: 'sans', color: '#78716C', align: 'center', letterSpacing: 6, uppercase: true }
          ]
        }
      },
      {
        name: 'Four Frame',
        paperType: '4r_portrait',
        sortOrder: 1,
        layout: {
          backgroundColor: '#FFFFFF',
          overlayPngPath: null,
          slots: [
            { id: 's1', slotIndex: 0, x: 60, y: 60, width: 520, height: 690, borderRadius: 6 },
            { id: 's2', slotIndex: 1, x: 620, y: 60, width: 520, height: 690, borderRadius: 6 },
            { id: 's3', slotIndex: 2, x: 60, y: 790, width: 520, height: 690, borderRadius: 6 },
            { id: 's4', slotIndex: 3, x: 620, y: 790, width: 520, height: 690, borderRadius: 6 }
          ],
          texts: [
            { id: 't1', text: 'Sofia, Eighteen', x: 60, y: 1555, width: 1080, fontSize: 58, fontFamily: 'serif', color: '#1C1917', align: 'center' },
            { id: 't2', text: 'DECEMBER 20, 2026', x: 60, y: 1645, width: 1080, fontSize: 24, fontFamily: 'sans', color: '#78716C', align: 'center', letterSpacing: 8, uppercase: true }
          ]
        }
      },
      {
        name: 'Editorial Trio',
        paperType: '4r_portrait',
        sortOrder: 2,
        layout: {
          backgroundColor: '#F7F3EC',
          overlayPngPath: null,
          slots: [
            { id: 's1', slotIndex: 0, x: 60, y: 60, width: 1080, height: 780, borderRadius: 6 },
            { id: 's2', slotIndex: 1, x: 60, y: 880, width: 520, height: 600, borderRadius: 6 },
            { id: 's3', slotIndex: 2, x: 620, y: 880, width: 520, height: 600, borderRadius: 6 }
          ],
          texts: [
            { id: 't1', text: 'Sofia, Eighteen', x: 60, y: 1555, width: 1080, fontSize: 58, fontFamily: 'serif', color: '#1C1917', align: 'center' },
            { id: 't2', text: 'KOMA STUDIO EDITION', x: 60, y: 1645, width: 1080, fontSize: 22, fontFamily: 'sans', color: '#78716C', align: 'center', letterSpacing: 8, uppercase: true }
          ]
        }
      },
      {
        name: 'Full Portrait',
        paperType: '4r_portrait',
        sortOrder: 3,
        layout: {
          backgroundColor: '#FFFFFF',
          overlayPngPath: null,
          slots: [
            { id: 's1', slotIndex: 0, x: 70, y: 70, width: 1060, height: 1410, borderRadius: 6 }
          ],
          texts: [
            { id: 't1', text: 'Sofia, Eighteen', x: 70, y: 1555, width: 1060, fontSize: 58, fontFamily: 'serif', color: '#1C1917', align: 'center' },
            { id: 't2', text: '12.20.26', x: 70, y: 1645, width: 1060, fontSize: 24, fontFamily: 'sans', color: '#78716C', align: 'center', letterSpacing: 8, uppercase: true }
          ]
        }
      }
    ];

    const insertTpl = db.prepare(`
      INSERT INTO templates (id, name, paper_type, width_px, height_px, layout_json, enabled, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    for (const tpl of starterTemplates) {
      const dims = PAPER_DIMENSIONS[tpl.paperType];
      insertTpl.run(uuid(), tpl.name, tpl.paperType, dims.widthPx, dims.heightPx, JSON.stringify(tpl.layout), tpl.sortOrder, now);
    }
  }
}

// --- Settings ---
export function getSettings(): AppSettings {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as unknown as Array<{ key: string; value: string }>;
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    cameraAdapter: (map.cameraAdapter as AppSettings['cameraAdapter']) || 'mock',
    digiCamControlUrl: map.digiCamControlUrl || 'http://localhost:5513',
    uvcDeviceName: map.uvcDeviceName || 'Integrated Webcam',
    printerName: map.printerName || 'EPSON L3256 Series',
    autoTile2x6: map.autoTile2x6 !== 'false',
    paperUsed: Number(map.paperUsed || 0),
    paperLimit: Number(map.paperLimit || 50),
    publicBaseUrl: map.publicBaseUrl || '',
    operatorTheme: (map.operatorTheme as AppSettings['operatorTheme']) || 'ivory'
  };
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const upsert = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) {
      upsert.run(k, String(v));
    }
  }
  return getSettings();
}

// --- Events ---
function mapEvent(row: any): EventRecord {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    mood: row.mood,
    welcomeTitle: row.welcome_title,
    welcomeSubtitle: row.welcome_subtitle,
    eventDateLabel: row.event_date_label,
    welcomeBgPath: row.welcome_bg_path ?? null,
    accentColor: row.accent_color ?? '',
    fontStyle: (row.font_style as EventRecord['fontStyle']) || 'editorial',
    startButtonText: row.start_button_text || 'Tap to Begin',
    footerText: row.footer_text || 'Koma Self-Photobooth',
    showKomaLogo: row.show_koma_logo === undefined ? true : Boolean(row.show_koma_logo),
    showSampleCards: row.show_sample_cards === undefined ? true : Boolean(row.show_sample_cards),
    countdownSec: row.countdown_sec,
    maxCopies: row.max_copies,
    resetTimeoutSec: row.reset_timeout_sec,
    allowFiltersRetake: Boolean(row.allow_filters_retake),
    qrEnabled: Boolean(row.qr_enabled),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at
  };
}

export function listEvents(): EventRecord[] {
  return (db.prepare('SELECT * FROM events ORDER BY is_active DESC, created_at DESC').all() as any[]).map(mapEvent);
}

export function getActiveEvent(): EventRecord | null {
  const row = db.prepare('SELECT * FROM events WHERE is_active = 1 LIMIT 1').get() as any;
  if (row) return mapEvent(row);
  const first = db.prepare('SELECT * FROM events ORDER BY created_at DESC LIMIT 1').get() as any;
  return first ? mapEvent(first) : null;
}

export function getEventById(id: string): EventRecord | null {
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as any;
  return row ? mapEvent(row) : null;
}

export function createEvent(input: Partial<EventRecord> & { name: string }): EventRecord {
  const id = uuid();
  const baseSlug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'event';
  const slug = `${baseSlug}-${id.slice(0, 6)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO events (
      id, name, slug, mood, welcome_title, welcome_subtitle, event_date_label, welcome_bg_path,
      accent_color, font_style, start_button_text, footer_text, show_koma_logo, show_sample_cards,
      countdown_sec, max_copies, reset_timeout_sec, allow_filters_retake, qr_enabled, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    input.name,
    slug,
    input.mood || 'ivory',
    input.welcomeTitle || input.name,
    input.welcomeSubtitle || 'Step in, choose a frame, and take home a keepsake print.',
    input.eventDateLabel || new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase(),
    input.welcomeBgPath ?? null,
    input.accentColor ?? '',
    input.fontStyle || 'editorial',
    input.startButtonText || 'Tap to Begin',
    input.footerText || 'Koma Self-Photobooth',
    input.showKomaLogo === false ? 0 : 1,
    input.showSampleCards === false ? 0 : 1,
    input.countdownSec ?? 3,
    input.maxCopies ?? 2,
    input.resetTimeoutSec ?? 20,
    input.allowFiltersRetake === false ? 0 : 1,
    input.qrEnabled === false ? 0 : 1,
    now
  );
  return getEventById(id)!;
}

export function updateEvent(id: string, patch: Partial<EventRecord>): EventRecord | null {
  const existing = getEventById(id);
  if (!existing) return null;
  const merged = { ...existing, ...patch };
  db.prepare(`
    UPDATE events SET
      name = ?, mood = ?, welcome_title = ?, welcome_subtitle = ?, event_date_label = ?, welcome_bg_path = ?,
      accent_color = ?, font_style = ?, start_button_text = ?, footer_text = ?, show_koma_logo = ?, show_sample_cards = ?,
      countdown_sec = ?, max_copies = ?, reset_timeout_sec = ?, allow_filters_retake = ?, qr_enabled = ?
    WHERE id = ?
  `).run(
    merged.name,
    merged.mood,
    merged.welcomeTitle,
    merged.welcomeSubtitle,
    merged.eventDateLabel,
    merged.welcomeBgPath ?? null,
    merged.accentColor ?? '',
    merged.fontStyle || 'editorial',
    merged.startButtonText || 'Tap to Begin',
    merged.footerText || 'Koma Self-Photobooth',
    merged.showKomaLogo ? 1 : 0,
    merged.showSampleCards ? 1 : 0,
    merged.countdownSec,
    merged.maxCopies,
    merged.resetTimeoutSec,
    merged.allowFiltersRetake ? 1 : 0,
    merged.qrEnabled ? 1 : 0,
    id
  );
  return getEventById(id);
}

export function setActiveEvent(id: string): EventRecord | null {
  const existing = getEventById(id);
  if (!existing) return null;
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE events SET is_active = 0').run();
    db.prepare('UPDATE events SET is_active = 1 WHERE id = ?').run(id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return getEventById(id);
}

// --- Templates ---
function mapTemplate(row: any): TemplateRecord {
  return {
    id: row.id,
    name: row.name,
    paperType: row.paper_type,
    widthPx: row.width_px,
    heightPx: row.height_px,
    layout: JSON.parse(row.layout_json),
    enabled: Boolean(row.enabled),
    sortOrder: row.sort_order,
    createdAt: row.created_at
  };
}

export function listTemplates(onlyEnabled = false): TemplateRecord[] {
  const sql = onlyEnabled
    ? 'SELECT * FROM templates WHERE enabled = 1 ORDER BY sort_order ASC, created_at ASC'
    : 'SELECT * FROM templates ORDER BY sort_order ASC, created_at ASC';
  return (db.prepare(sql).all() as any[]).map(mapTemplate);
}

export function getTemplateById(id: string): TemplateRecord | null {
  const row = db.prepare('SELECT * FROM templates WHERE id = ?').get(id) as any;
  return row ? mapTemplate(row) : null;
}

export function createTemplate(input: { name: string; paperType: PaperType; layout: TemplateLayout; enabled?: boolean }): TemplateRecord {
  const id = uuid();
  const dims = PAPER_DIMENSIONS[input.paperType];
  const now = new Date().toISOString();
  const maxOrder = Number((db.prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM templates').get() as any)?.m ?? -1);
  db.prepare(`
    INSERT INTO templates (id, name, paper_type, width_px, height_px, layout_json, enabled, sort_order, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.name, input.paperType, dims.widthPx, dims.heightPx, JSON.stringify(input.layout), input.enabled === false ? 0 : 1, maxOrder + 1, now);
  return getTemplateById(id)!;
}

export function updateTemplate(id: string, patch: Partial<TemplateRecord>): TemplateRecord | null {
  const existing = getTemplateById(id);
  if (!existing) return null;
  const paperType = patch.paperType || existing.paperType;
  const dims = PAPER_DIMENSIONS[paperType];
  db.prepare(`
    UPDATE templates SET name = ?, paper_type = ?, width_px = ?, height_px = ?, layout_json = ?, enabled = ?
    WHERE id = ?
  `).run(
    patch.name ?? existing.name,
    paperType,
    dims.widthPx,
    dims.heightPx,
    JSON.stringify(patch.layout ?? existing.layout),
    (patch.enabled ?? existing.enabled) ? 1 : 0,
    id
  );
  return getTemplateById(id);
}

export function deleteTemplate(id: string): boolean {
  const res = db.prepare('DELETE FROM templates WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

// --- Sessions & Shots ---
function getShotsForSession(sessionId: string): ShotRecord[] {
  const rows = db.prepare('SELECT * FROM shots WHERE session_id = ? ORDER BY slot_index ASC').all(sessionId) as any[];
  return rows.map((r) => ({
    id: r.id,
    sessionId: r.session_id,
    slotIndex: r.slot_index,
    rawImagePath: r.raw_image_path,
    rawUrl: toRelativeDataUrl(r.raw_image_path),
    capturedAt: r.captured_at
  }));
}

function mapSession(row: any): SessionRecord {
  return {
    id: row.id,
    eventId: row.event_id,
    templateId: row.template_id,
    templateName: row.template_name,
    filterId: row.filter_id as FilterId,
    finalImagePath: row.final_image_path,
    finalUrl: row.final_image_path ? toRelativeDataUrl(row.final_image_path) : null,
    printImagePath: row.print_image_path,
    qrUrl: row.qr_url,
    uploadStatus: row.upload_status,
    copiesPrinted: row.copies_printed,
    shots: getShotsForSession(row.id),
    createdAt: row.created_at
  };
}

export function createSession(eventId: string, templateId: string): SessionRecord {
  const id = uuid();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO sessions (id, event_id, template_id, filter_id, upload_status, copies_printed, created_at)
    VALUES (?, ?, ?, 'natural', 'pending', 0, ?)
  `).run(id, eventId, templateId, now);
  return getSessionById(id)!;
}

export function getSessionById(id: string): SessionRecord | null {
  const row = db.prepare(`
    SELECT s.*, t.name as template_name
    FROM sessions s LEFT JOIN templates t ON t.id = s.template_id
    WHERE s.id = ?
  `).get(id) as any;
  return row ? mapSession(row) : null;
}

export function listSessions(eventId?: string): SessionRecord[] {
  const sql = eventId
    ? `SELECT s.*, t.name as template_name FROM sessions s LEFT JOIN templates t ON t.id = s.template_id WHERE s.event_id = ? ORDER BY s.created_at DESC LIMIT 100`
    : `SELECT s.*, t.name as template_name FROM sessions s LEFT JOIN templates t ON t.id = s.template_id ORDER BY s.created_at DESC LIMIT 100`;
  const rows = (eventId ? db.prepare(sql).all(eventId) : db.prepare(sql).all()) as any[];
  return rows.map(mapSession);
}

export function upsertShot(sessionId: string, slotIndex: number, rawImagePath: string): ShotRecord {
  const existing = db.prepare('SELECT id FROM shots WHERE session_id = ? AND slot_index = ?').get(sessionId, slotIndex) as unknown as { id: string } | undefined;
  const now = new Date().toISOString();
  if (existing) {
    db.prepare('UPDATE shots SET raw_image_path = ?, captured_at = ? WHERE id = ?').run(rawImagePath, now, existing.id);
    return { id: existing.id, sessionId, slotIndex, rawImagePath, rawUrl: toRelativeDataUrl(rawImagePath), capturedAt: now };
  }
  const id = uuid();
  db.prepare('INSERT INTO shots (id, session_id, slot_index, raw_image_path, captured_at) VALUES (?, ?, ?, ?, ?)').run(
    id,
    sessionId,
    slotIndex,
    rawImagePath,
    now
  );
  return { id, sessionId, slotIndex, rawImagePath, rawUrl: toRelativeDataUrl(rawImagePath), capturedAt: now };
}

export function updateSessionRender(
  id: string,
  data: {
    filterId?: FilterId;
    finalImagePath?: string;
    printImagePath?: string;
    qrUrl?: string | null;
    uploadStatus?: SessionRecord['uploadStatus'];
    copiesPrinted?: number;
  }
): SessionRecord | null {
  const existing = getSessionById(id);
  if (!existing) return null;
  db.prepare(`
    UPDATE sessions SET
      filter_id = ?, final_image_path = ?, print_image_path = ?, qr_url = ?, upload_status = ?, copies_printed = ?
    WHERE id = ?
  `).run(
    data.filterId ?? existing.filterId,
    data.finalImagePath ?? existing.finalImagePath ?? null,
    data.printImagePath ?? existing.printImagePath ?? null,
    data.qrUrl !== undefined ? data.qrUrl : existing.qrUrl ?? null,
    data.uploadStatus ?? existing.uploadStatus,
    data.copiesPrinted ?? existing.copiesPrinted,
    id
  );
  return getSessionById(id);
}

export function recordPrintJob(sessionId: string, copies: number, printerName: string, status: string, error?: string): void {
  db.prepare('INSERT INTO print_jobs (id, session_id, copies, printer_name, status, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    uuid(),
    sessionId,
    copies,
    printerName,
    status,
    error ?? null,
    new Date().toISOString()
  );
}

export function countSessionsToday(): number {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  return Number((db.prepare('SELECT COUNT(*) as c FROM sessions WHERE created_at LIKE ?').get(`${todayPrefix}%`) as any)?.c ?? 0);
}
