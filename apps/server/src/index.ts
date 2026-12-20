import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import multer from 'multer';
import { Server as SocketIOServer } from 'socket.io';
import { v4 as uuid } from 'uuid';
import { BoothLiveState, FilterId, KioskStep } from '@koma/shared';
import { cameraManager } from './camera/cameraManager.js';
import { ensureLocalTlsCredentials } from './certs.js';
import { renderSessionComposite } from './compositor.js';
import {
  countSessionsToday,
  createEvent,
  createSession,
  createTemplate,
  deleteTemplate,
  getActiveEvent,
  getEventById,
  getSessionById,
  getSettings,
  getTemplateById,
  initDatabase,
  listEvents,
  listSessions,
  listTemplates,
  recordPrintJob,
  setActiveEvent,
  updateEvent,
  updateSessionRender,
  updateSettings,
  updateTemplate,
  upsertShot
} from './db.js';
import { BRANDING_DIR, DATA_DIR, ROOT_DIR, TEMPLATES_DIR, getEventDir, getLanIp, toRelativeDataUrl } from './paths.js';
import { getPrinterStatus, openFolderInExplorer, printImageSilently } from './printer.js';
import { buildSessionDownloadUrl, generateQrSvg } from './storage.js';

initDatabase();
cameraManager.configureFromSettings();

const PORT = Number(process.env.PORT || 3000);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);
const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: { origin: '*' }
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/data', express.static(DATA_DIR));

// Upload handler for PNG frame overlays
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, TEMPLATES_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || '.png';
      cb(null, `overlay-${uuid()}${ext}`);
    }
  }),
  limits: { fileSize: 15 * 1024 * 1024 }
});

// Upload handler for kiosk welcome background images
const brandingUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, BRANDING_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || '.jpg';
      cb(null, `welcome-bg-${uuid()}${ext}`);
    }
  }),
  limits: { fileSize: 15 * 1024 * 1024 }
});

// Live Booth Runtime State
let boothPaused = false;
let kioskStep: KioskStep = 'welcome';
const kioskSockets = new Set<string>();

async function buildBoothState(): Promise<BoothLiveState> {
  const [camera, printer] = await Promise.all([cameraManager.getStatus(), getPrinterStatus()]);
  const activeEvent = getActiveEvent();
  const lanIp = getLanIp();
  return {
    paused: boothPaused,
    kioskConnected: kioskSockets.size > 0,
    kioskStep: boothPaused ? 'paused' : kioskStep,
    activeEventId: activeEvent?.id ?? null,
    camera,
    printer,
    sessionsToday: countSessionsToday(),
    kioskUrl: `https://${lanIp}:${HTTPS_PORT}/kiosk`,
    kioskHttpUrl: `http://${lanIp}:${PORT}/kiosk`
  };
}

async function broadcastBoothState(): Promise<void> {
  const state = await buildBoothState();
  io.emit('booth:state', state);
}

io.on('connection', (socket) => {
  const role = socket.handshake.query.role;
  if (role === 'kiosk') {
    kioskSockets.add(socket.id);
    broadcastBoothState();
  }

  buildBoothState().then((s) => socket.emit('booth:state', s));

  socket.on('kiosk:step', (step: KioskStep) => {
    kioskStep = step;
    if (step !== 'capture') {
      io.emit('operator:kiosk-frame', null);
    }
    broadcastBoothState();
  });

  socket.on('kiosk:live-frame', (dataUrl: string | null) => {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/jpeg;base64,')) {
      socket.broadcast.emit('operator:kiosk-frame', dataUrl);
    } else if (dataUrl === null) {
      socket.broadcast.emit('operator:kiosk-frame', null);
    }
  });

  socket.on('operator:pause', (paused: boolean) => {
    boothPaused = Boolean(paused);
    broadcastBoothState();
  });

  socket.on('operator:reset-kiosk', () => {
    kioskStep = 'welcome';
    io.emit('operator:kiosk-frame', null);
    io.emit('kiosk:command', { type: 'reset' });
    broadcastBoothState();
  });

  socket.on('disconnect', () => {
    if (kioskSockets.delete(socket.id)) {
      if (kioskSockets.size === 0) {
        io.emit('operator:kiosk-frame', null);
      }
      broadcastBoothState();
    }
  });
});

// --- Health & State ---
app.get('/api/state', async (_req, res) => {
  res.json(await buildBoothState());
});

// --- Camera Endpoints ---
app.get('/api/camera/frame', async (_req, res) => {
  try {
    const frame = await cameraManager.getLiveViewFrame();
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(frame);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/camera/live', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'multipart/x-mixed-replace; boundary=komaframe',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
    Connection: 'keep-alive'
  });

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const pump = async () => {
    while (!closed) {
      try {
        const frame = await cameraManager.getLiveViewFrame();
        if (closed) break;
        res.write(`--komaframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`);
        res.write(frame);
        res.write('\r\n');
      } catch {
        // retry on next tick
      }
      await new Promise((r) => setTimeout(r, 140));
    }
  };
  pump();
});

// --- Events ---
app.get('/api/events', (_req, res) => {
  res.json(listEvents());
});

app.get('/api/events/active', (_req, res) => {
  res.json(getActiveEvent());
});

app.post('/api/events', (req, res) => {
  const { name } = req.body;
  if (!name || typeof name !== 'string') {
    return res.status(400).json({ error: 'Event name is required' });
  }
  const ev = createEvent(req.body);
  io.emit('events:updated');
  res.status(201).json(ev);
});

app.patch('/api/events/:id', (req, res) => {
  const updated = updateEvent(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Event not found' });
  io.emit('events:updated');
  res.json(updated);
});

app.post('/api/events/:id/activate', (req, res) => {
  const active = setActiveEvent(req.params.id);
  if (!active) return res.status(404).json({ error: 'Event not found' });
  io.emit('events:updated');
  broadcastBoothState();
  res.json(active);
});

app.post('/api/events/upload-bg', brandingUpload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({ url: toRelativeDataUrl(req.file.path) });
});

// --- Templates ---
app.get('/api/templates', (req, res) => {
  const onlyEnabled = req.query.enabled === 'true';
  res.json(listTemplates(onlyEnabled));
});

app.post('/api/templates', (req, res) => {
  const { name, paperType, layout, enabled } = req.body;
  if (!name || !paperType || !layout) {
    return res.status(400).json({ error: 'name, paperType, and layout are required' });
  }
  const tpl = createTemplate({ name, paperType, layout, enabled });
  io.emit('templates:updated');
  res.status(201).json(tpl);
});

app.patch('/api/templates/:id', (req, res) => {
  const updated = updateTemplate(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Template not found' });
  io.emit('templates:updated');
  res.json(updated);
});

app.delete('/api/templates/:id', (req, res) => {
  const ok = deleteTemplate(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Template not found' });
  io.emit('templates:updated');
  res.json({ ok: true });
});

app.post('/api/templates/upload-overlay', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({ url: toRelativeDataUrl(req.file.path) });
});

// --- Sessions, Capture, Render & Print ---
app.get('/api/sessions', (req, res) => {
  const eventId = typeof req.query.eventId === 'string' ? req.query.eventId : getActiveEvent()?.id;
  res.json(listSessions(eventId));
});

app.post('/api/sessions', (req, res) => {
  const activeEvent = getActiveEvent();
  if (!activeEvent) return res.status(400).json({ error: 'No active event configured' });
  const { templateId } = req.body;
  const tpl = getTemplateById(templateId);
  if (!tpl) return res.status(404).json({ error: 'Template not found' });

  const session = createSession(activeEvent.id, tpl.id);
  broadcastBoothState();
  res.status(201).json(session);
});

app.post('/api/sessions/:id/capture', async (req, res) => {
  try {
    const session = getSessionById(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    const event = getEventById(session.eventId);
    if (!event) return res.status(404).json({ error: 'Event not found' });

    const slotIndex = Number(req.body.slotIndex ?? 0);
    const eventDir = getEventDir(event.slug);
    const shotFile = path.join(eventDir, `session-${session.id}-slot-${slotIndex}-${Date.now()}.jpg`);

    if (typeof req.body.imageDataUrl === 'string' && req.body.imageDataUrl.startsWith('data:image/')) {
      const base64Part = req.body.imageDataUrl.split(',')[1];
      if (!base64Part) {
        return res.status(400).json({ error: 'Invalid imageDataUrl payload' });
      }
      const imgBuffer = Buffer.from(base64Part, 'base64');
      await fs.promises.writeFile(shotFile, imgBuffer);
    } else {
      await cameraManager.capturePhoto(shotFile);
    }
    const shot = upsertShot(session.id, slotIndex, shotFile);
    const updatedSession = getSessionById(session.id);
    res.json({ shot, session: updatedSession });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/render', async (req, res) => {
  try {
    const session = getSessionById(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    const event = getEventById(session.eventId);
    const template = getTemplateById(session.templateId);
    if (!event || !template) return res.status(404).json({ error: 'Event or template missing' });

    const filterId: FilterId = req.body.filterId || session.filterId || 'natural';
    const settings = getSettings();
    const eventDir = getEventDir(event.slug);

    const { finalImagePath, printImagePath } = await renderSessionComposite({
      template,
      shots: session.shots,
      filterId,
      outputDir: eventDir,
      sessionId: session.id,
      autoTile2x6: settings.autoTile2x6
    });

    const qrUrl = event.qrEnabled ? buildSessionDownloadUrl(session.id, PORT) : null;
    const updated = updateSessionRender(session.id, {
      filterId,
      finalImagePath,
      printImagePath,
      qrUrl,
      uploadStatus: event.qrEnabled ? 'uploaded' : 'disabled'
    });

    io.emit('sessions:updated');
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions/:id/print', async (req, res) => {
  try {
    let session = getSessionById(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    const event = getEventById(session.eventId);
    const template = getTemplateById(session.templateId);
    if (!event || !template) return res.status(404).json({ error: 'Event or template missing' });

    const filterId: FilterId = req.body.filterId || session.filterId || 'natural';
    const copies = Math.max(1, Math.min(event.maxCopies || 3, Number(req.body.copies || 1)));
    const settings = getSettings();

    // Always render fresh with selected filter before printing
    const eventDir = getEventDir(event.slug);
    const { finalImagePath, printImagePath } = await renderSessionComposite({
      template,
      shots: session.shots,
      filterId,
      outputDir: eventDir,
      sessionId: session.id,
      autoTile2x6: settings.autoTile2x6
    });

    const qrUrl = event.qrEnabled ? buildSessionDownloadUrl(session.id, PORT) : null;
    const printResult = await printImageSilently(printImagePath, copies);
    recordPrintJob(session.id, copies, settings.printerName, printResult.simulated ? 'simulated' : 'printed');

    session = updateSessionRender(session.id, {
      filterId,
      finalImagePath,
      printImagePath,
      qrUrl,
      uploadStatus: event.qrEnabled ? 'uploaded' : 'disabled',
      copiesPrinted: (session.copiesPrinted || 0) + copies
    })!;

    io.emit('sessions:updated');
    await broadcastBoothState();
    res.json({ session, simulated: printResult.simulated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- Hardware & Settings ---
app.get('/api/hardware/settings', (_req, res) => {
  res.json(getSettings());
});

app.patch('/api/hardware/settings', async (req, res) => {
  const updated = updateSettings(req.body);
  cameraManager.configureFromSettings();
  await broadcastBoothState();
  res.json(updated);
});

app.post('/api/hardware/reset-paper', async (_req, res) => {
  const updated = updateSettings({ paperUsed: 0 });
  await broadcastBoothState();
  res.json(updated);
});

app.post('/api/hardware/test-shot', async (_req, res) => {
  try {
    const activeEvent = getActiveEvent();
    const dir = getEventDir(activeEvent?.slug || 'test');
    const out = path.join(dir, `test-shot-${Date.now()}.jpg`);
    await cameraManager.capturePhoto(out);
    res.json({ ok: true, url: toRelativeDataUrl(out) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/hardware/test-print', async (_req, res) => {
  try {
    const sessions = listSessions(getActiveEvent()?.id);
    const latestWithPrint = sessions.find((s) => s.printImagePath && fs.existsSync(s.printImagePath));
    if (latestWithPrint?.printImagePath) {
      const result = await printImageSilently(latestWithPrint.printImagePath, 1);
      await broadcastBoothState();
      return res.json({ ok: true, simulated: result.simulated });
    }
    // Otherwise create a quick test shot and print it
    const dir = getEventDir(getActiveEvent()?.slug || 'test');
    const out = path.join(dir, `test-print-${Date.now()}.jpg`);
    await cameraManager.capturePhoto(out);
    const result = await printImageSilently(out, 1);
    await broadcastBoothState();
    res.json({ ok: true, simulated: result.simulated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/hardware/open-folder', async (_req, res) => {
  const activeEvent = getActiveEvent();
  const dir = getEventDir(activeEvent?.slug || 'default');
  try {
    await openFolderInExplorer(dir);
    res.json({ ok: true, path: dir });
  } catch (err: any) {
    res.json({ ok: false, path: dir, error: err.message });
  }
});

// --- QR Helper & Guest Digital Download Page ---
app.get('/api/qr', async (req, res) => {
  const text = typeof req.query.text === 'string' ? req.query.text : `http://${getLanIp()}:${PORT}/kiosk`;
  try {
    const svg = await generateQrSvg(text);
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(svg);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/download/:sessionId', (req, res) => {
  const session = getSessionById(req.params.sessionId);
  if (!session || !session.finalUrl) {
    return res.status(404).send('Photo not found.');
  }
  const event = getEventById(session.eventId);
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <title>Koma — Your Keepsake Photo</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: #F8F6F2; color: #1C1917; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 380px; width: 100%; text-align: center; }
    h1 { font-family: Georgia, serif; font-weight: 400; margin: 8px 0 4px; font-size: 26px; }
    p { color: #78716C; font-size: 13px; margin: 0 0 20px; }
    img { width: 100%; border-radius: 4px; box-shadow: 0 12px 30px rgba(0,0,0,0.12); background: #fff; }
    a.btn { display: inline-block; margin-top: 20px; padding: 14px 28px; border-radius: 999px; background: #1C1917; color: #FAF8F5; text-decoration: none; font-size: 13px; letter-spacing: 0.14em; text-transform: uppercase; }
  </style>
</head>
<body>
  <div class="card">
    <div style="font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#78716C;">Koma Studio</div>
    <h1>${event?.welcomeTitle || 'Your Keepsake'}</h1>
    <p>Tap below to save your full-resolution photo.</p>
    <img src="${session.finalUrl}" alt="Koma Photobooth Keepsake" />
    <a class="btn" href="${session.finalUrl}" download="koma-${session.id.slice(0, 8)}.jpg">Save Photo</a>
  </div>
</body>
</html>`);
});

let activeCertPath: string | null = null;

app.get('/api/hardware/cert', (_req, res) => {
  if (!activeCertPath || !fs.existsSync(activeCertPath)) {
    return res.status(404).json({ error: 'Local HTTPS certificate not ready yet' });
  }
  res.setHeader('Content-Type', 'application/x-x509-ca-cert');
  res.setHeader('Content-Disposition', 'attachment; filename="koma-local.crt"');
  res.sendFile(activeCertPath);
});

// Serve built web app in production
const webDistDir = path.join(ROOT_DIR, 'apps/web/dist');
if (fs.existsSync(webDistDir)) {
  app.use(express.static(webDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/data') || req.path.startsWith('/download')) {
      return next();
    }
    res.sendFile(path.join(webDistDir, 'index.html'));
  });
}

async function startServers() {
  const lanIp = getLanIp();

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  Koma Local Hub running!`);
    console.log(`  Operator Dashboard : http://localhost:${PORT}/operator`);
    console.log(`  Kiosk (HTTP LAN)   : http://${lanIp}:${PORT}/kiosk`);
  });

  try {
    const tls = await ensureLocalTlsCredentials();
    activeCertPath = tls.certPath;
    const httpsServer = https.createServer({ key: tls.key, cert: tls.cert }, app);
    io.attach(httpsServer);
    httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
      console.log(`  Kiosk (HTTPS LAN)  : https://${lanIp}:${HTTPS_PORT}/kiosk  (Built-in Camera Ready!)\n`);
    });
  } catch (err) {
    console.error('  Warning: Failed to start HTTPS server:', err);
  }
}

startServers();
