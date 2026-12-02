const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { transform } = require('./ai');
const QRCode = require('qrcode');

const PORT = process.env.PORT || 3000;
const PIN = process.env.OPERATOR_PIN || '1234';
const DATA = path.join(__dirname, 'data');
const DB = path.join(DATA, 'jobs.json');
fs.mkdirSync(DATA, { recursive: true });

// ---------- estado ----------
let jobs = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : [];
// En el evento: sin aprobación manual (prioridad velocidad). El operador puede descartar igual.
let settings = { autoApprove: process.env.AUTO_APPROVE !== 'false' };
// Estimación del tiempo de la IA (promedio de las últimas fotos) para calibrar el reloj de la pantalla
const recent = [];
const eta = () => recent.length ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length) : Number(process.env.ETA_SECONDS || 12);
// si el server se reinició a mitad de un proceso, lo marcamos como error
jobs.forEach(j => { if (j.status === 'processing') j.status = 'error'; });
const save = () => fs.writeFileSync(DB, JSON.stringify(jobs, null, 2));

// ---------- tiempo real (SSE) ----------
const clients = new Set();
function broadcast(type, payload) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) res.write(msg);
}
const publicJob = j => ({ ...j });

function update(job, patch) {
  Object.assign(job, patch, { updatedAt: Date.now() });
  save();
  broadcast('job', publicJob(job));
}

// ---------- procesamiento ----------
async function processJob(job) {
  update(job, { status: 'processing', error: null, eta: eta(), processingAt: Date.now() });
  const started = Date.now();
  try {
    const input = fs.readFileSync(path.join(DATA, job.original));
    let out;
    for (let attempt = 1; ; attempt++) {
      try { out = await transform(input); break; }
      catch (e) { if (attempt >= 2) throw e; console.warn(`[${job.id}] reintento:`, e.message); }
    }
    const ext = out.mime.includes('png') ? 'png' : 'jpg';
    const name = `${job.id}-bebe-${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(DATA, name), out.buffer);
    update(job, {
      result: name,
      status: settings.autoApprove ? 'approved' : 'ready',
      approvedAt: settings.autoApprove ? Date.now() : job.approvedAt,
      seconds: Math.round((Date.now() - started) / 1000),
    });
    recent.push(job.seconds); if (recent.length > 5) recent.shift();
    console.log(`[${job.id}] listo en ${job.seconds}s`);
  } catch (e) {
    console.error(`[${job.id}] error:`, e.message);
    update(job, { status: 'error', error: e.message });
  }
}

// ---------- app ----------
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/img', express.static(DATA, { maxAge: '1d' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

app.post('/api/upload', upload.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Sin foto' });
  const id = crypto.randomBytes(4).toString('hex');
  const original = `${id}-original.jpg`;
  fs.writeFileSync(path.join(DATA, original), req.file.buffer);
  const job = { id, original, result: null, status: 'queued', eta: eta(), createdAt: Date.now(), updatedAt: Date.now() };
  jobs.push(job);
  save();
  broadcast('job', publicJob(job));
  processJob(job);
  res.json({ id });
});

app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write(`event: init\ndata: ${JSON.stringify({ jobs: jobs.map(publicJob), settings })}\n\n`);
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});

// --- operador (protegido con PIN) ---
const auth = (req, res, next) => (req.get('x-pin') === PIN ? next() : res.status(401).json({ error: 'PIN incorrecto' }));
const find = (req, res) => { const j = jobs.find(x => x.id === req.params.id); if (!j) res.status(404).json({ error: 'No existe' }); return j; };

// QR "Agregar cámara": apunta a la página de captura (PUBLIC_URL = URL https del túnel)
app.get('/api/qr', async (req, res) => {
  const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  const url = `${base.replace(/\/$/, '')}/captura.html`;
  res.json({ url, svg: await QRCode.toString(url, { type: 'svg', margin: 1, width: 360 }) });
});

app.post('/api/check-pin', auth, (req, res) => res.json({ ok: true }));

app.post('/api/jobs/:id/approve', auth, (req, res) => {
  const j = find(req, res); if (!j) return;
  if (!j.result) return res.status(400).json({ error: 'Todavía no hay resultado' });
  update(j, { status: 'approved', approvedAt: Date.now() });
  res.json({ ok: true });
});
app.post('/api/jobs/:id/show-again', auth, (req, res) => {
  const j = find(req, res); if (!j) return;
  broadcast('show', publicJob(j));
  res.json({ ok: true });
});
app.post('/api/jobs/:id/regenerate', auth, (req, res) => {
  const j = find(req, res); if (!j) return;
  if (j.status === 'processing') return res.status(400).json({ error: 'Ya se está procesando' });
  processJob(j);
  res.json({ ok: true });
});
app.post('/api/jobs/:id/discard', auth, (req, res) => {
  const j = find(req, res); if (!j) return;
  update(j, { status: 'discarded' });
  res.json({ ok: true });
});
app.post('/api/settings', auth, (req, res) => {
  if (typeof req.body.autoApprove === 'boolean') settings.autoApprove = req.body.autoApprove;
  broadcast('settings', settings);
  res.json(settings);
});

app.listen(PORT, () => {
  console.log(`\n  Fiesta Bebés corriendo en http://localhost:${PORT}`);
  console.log(`  IA: ${process.env.AI_PROVIDER || 'openai'}   PIN operador: ${PIN}`);
  console.log(`  /captura.html  /operador.html  /pantalla.html\n`);
});
