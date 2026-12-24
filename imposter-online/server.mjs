import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Game, GameError } from './game.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(process.env.DATA_DIR || resolve(root, 'runtime'));
mkdirSync(dataDir, { recursive: true });
const storePath = resolve(dataDir, 'rooms.json');
let initial = [];
if (existsSync(storePath)) {
  // Fail visibly on damaged storage instead of silently discarding existing rooms.
  initial = JSON.parse(readFileSync(storePath, 'utf8'));
}
const game = new Game(new Map(initial));
game.prune();
function save() {
  writeFileSync(`${storePath}.tmp`, JSON.stringify([...game.rooms]), { mode: 0o600 });
  renameSync(`${storePath}.tmp`, storePath);
}
const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
  ...['family-art.svg', 'avatar-art.svg', 'game-art.svg'].map(name => [`/assets/${name}`, [`assets/${name}`, 'image/svg+xml']]),
  ...['Regular', 'Medium', 'Bold', 'ExtraBold'].map(weight => [`/fonts/Tajawal-${weight}.ttf`, [`fonts/Tajawal-${weight}.ttf`, 'font/ttf']]),
]);
const assets = new Map([...publicFiles].map(([url, [name, type]]) => {
  const body = readFileSync(resolve(root, 'public', name));
  return [url, { body, type, etag: `"${createHash('sha256').update(body).digest('hex')}"` }];
}));
const limits = new Map();
function rateLimit(req, kind, max) {
  // Enable only when the app port is private and a trusted proxy overwrites X-Forwarded-For.
  const forwarded = process.env.TRUST_PROXY === '1' ? req.headers['x-forwarded-for']?.split(',')[0].trim() : null;
  const address = forwarded || req.socket.remoteAddress || 'unknown';
  const key = `${kind}:${address}`;
  let bucket = limits.get(key);
  if (!bucket || Date.now() > bucket.reset) { bucket = { count: 0, reset: Date.now() + 60000 }; limits.set(key, bucket); }
  if (++bucket.count > max) throw new GameError('طلبات كثيرة. انتظر دقيقة ثم حاول مجدداً.', 429);
}
function json(res, status, value) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); }
async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (Buffer.byteLength(text) > 8192) throw new GameError('الطلب أكبر من المسموح.', 413);
  }
  try { const value = JSON.parse(text); if (!value || Array.isArray(value) || typeof value !== 'object') throw 0; return value; }
  catch { throw new GameError('صيغة الطلب غير صالحة.'); }
}
export const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/healthz') return json(res, 200, { ok: true });
    if (req.method === 'GET' && assets.has(url.pathname)) {
      const { body, type, etag } = assets.get(url.pathname);
      res.setHeader('ETag', etag);
      if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/')) res.setHeader('Cache-Control', 'public, max-age=86400');
      if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
      res.writeHead(200, { 'Content-Type': type }); return res.end(body);
    }
    if (!url.pathname.startsWith('/api/')) return json(res, 404, { error: 'الصفحة غير موجودة.' });
    rateLimit(req, 'all', 1600);
    if (req.method === 'POST') {
      rateLimit(req, 'write', 180);
      // Browser requests must originate from this exact host; do not enable CORS.
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new GameError('مصدر الطلب غير مسموح.', 403);
      if (!req.headers['content-type']?.startsWith('application/json')) throw new GameError('استخدم JSON.', 415);
    }
    if (req.method === 'POST' && url.pathname === '/api/rooms') {
      rateLimit(req, 'create', 15);
      const result = game.create(await body(req)); save(); return json(res, 201, result);
    }
    const match = url.pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})(?:\/(join|action))?$/i);
    if (!match) return json(res, 404, { error: 'المسار غير موجود.' });
    const [, code, operation] = match;
    if (req.method === 'POST' && operation === 'join') {
      const result = game.join(code, await body(req)); save(); return json(res, 200, result);
    }
    const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (req.method === 'GET' && !operation) {
      const { room, p } = game.auth(code, token);
      // Persist host succession as well as game actions.
      if (room.hostId !== room.persistedHostId || room.phase !== room.persistedPhase || room.round !== room.persistedRound || room.deadline !== room.persistedDeadline) {
        room.persistedHostId = room.hostId; room.persistedPhase = room.phase; room.persistedRound = room.round; room.persistedDeadline = room.deadline; save();
      }
      return json(res, 200, game.snapshot(room, p));
    }
    if (req.method === 'POST' && operation === 'action') {
      const result = game.action(code, token, await body(req)); save(); return json(res, 200, result);
    }
    return json(res, 405, { error: 'طريقة الطلب غير مسموحة.' });
  } catch (error) {
    if (!(error instanceof GameError)) console.error(error);
    if (!res.headersSent) json(res, error.status || 500, { error: error instanceof GameError ? error.message : 'تعذر تنفيذ الطلب. حاول مجدداً.' });
    else res.end();
  }
});
server.requestTimeout = 10000;
server.headersTimeout = 10000;
const cleanup = setInterval(() => {
  for (const [key, bucket] of limits) if (Date.now() > bucket.reset) limits.delete(key);
  const before = game.rooms.size; game.prune(); if (before !== game.rooms.size) save();
}, 60000);
cleanup.unref();
const port = Number(process.env.PORT || 3000);
server.listen(port, process.env.HOST || '0.0.0.0', () => console.log(`Imposter listening on port ${server.address().port}`));
function shutdown() { clearInterval(cleanup); save(); server.close(() => process.exit(0)); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
