import { createHash } from 'node:crypto';
import { Game, GameError } from '../game.mjs';

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
function json(status, data) { return new Response(JSON.stringify(data), { status, headers: HEADERS }); }
async function readBody(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new GameError('استخدم JSON.', 415);
  const reader = request.body?.getReader();
  if (!reader) throw new GameError('الطلب غير مكتمل.');
  const chunks = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 8192) { await reader.cancel(); throw new GameError('الطلب أكبر من المسموح.', 413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try {
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw 0;
    return data;
  } catch { throw new GameError('صيغة الطلب غير صالحة.'); }
}
export function createCloudHandler({ baseUrl, serviceKey, fetcher = fetch }) {
  async function db(path, method = 'GET', body, prefer = '') {
    const response = await fetcher(`${baseUrl}/rest/v1/${path}`, {
      method,
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const text = await response.text();
    const value = text ? JSON.parse(text) : null;
    if (!response.ok) {
      if (value?.code === '23505') return { conflict: true };
      console.error('Room storage failed', response.status, value?.code);
      throw new GameError('تعذر الاتصال بالغرفة مؤقتاً. حاول مجدداً.', 503);
    }
    return value;
  }
  async function rateLimit(request, kind, max) {
    const address = request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || 'shared-gateway';
    const key = createHash('sha256').update(kind + ':' + address).digest('hex');
    const allowed = await db('rpc/imposter_check_limit', 'POST', { p_key: key, p_bucket: Math.floor(Date.now() / 60000), p_max: max });
    if (!allowed) throw new GameError('طلبات كثيرة. انتظر دقيقة ثم حاول مجدداً.', 429);
  }
  return async function handle(request) {
    try {
      const url = new URL(request.url);
      // The gateway prefixes deployed requests with /functions/v1/rooms.
      const path = url.pathname.replace(/^\/functions\/v1\/rooms/, '').replace(/^\/rooms(?=\/api\/|\/healthz)/, '') || '/';
      if (path === '/healthz' && request.method === 'GET') {
        await db('imposter_rooms?select=code&limit=1');
        return json(200, { ok: true });
      }
      if (!['GET', 'POST'].includes(request.method)) return json(405, { error: 'طريقة الطلب غير مسموحة.' });
      let input;
      if (request.method === 'POST') { input = await readBody(request); await rateLimit(request, 'write', 600); }
      if (request.method === 'POST' && path === '/api/rooms') {
        await rateLimit(request, 'create', 30);
        // Expiration only removes rooms whose last game action is older than a day.
        await db('imposter_rooms?updated_at=lt.' + encodeURIComponent(new Date(Date.now() - 86400000).toISOString()), 'DELETE');
        for (let attempt = 0; attempt < 5; attempt++) {
          const game = new Game();
          const session = game.create(input);
          const room = game.get(session.code);
          const created = await db('imposter_rooms', 'POST', { code: room.code, state: room, version: 1, updated_at: new Date(room.updatedAt).toISOString() }, 'return=representation');
          if (!created?.conflict) return json(201, session);
        }
        throw new GameError('تعذر إنشاء رمز غرفة. حاول مجدداً.', 503);
      }
      const match = path.match(/^\/api\/rooms\/([A-Z2-9]{6})(?:\/(join|action))?$/i);
      if (!match) return json(404, { error: 'المسار غير موجود.' });
      const code = match[1].toUpperCase(), operation = match[2];
      if ((request.method === 'GET' && operation) || (request.method === 'POST' && !operation)) return json(405, { error: 'طريقة الطلب غير مسموحة.' });
      const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      // Optimistic version checks prevent simultaneous ready/vote/join writes from replacing one another.
      for (let attempt = 0; attempt < 8; attempt++) {
        const row = (await db(`imposter_rooms?code=eq.${code}&select=code,version,state`))?.[0];
        if (!row) throw new GameError('لم نجد الغرفة. تحقق من الرمز أو أنشئ غرفة جديدة.', 404);
        const game = new Game(new Map([[code, row.state]]));
        const room = game.get(code);
        const oldHost = room.hostId, oldPhase = room.phase, oldRound = room.round, oldDeadline = room.deadline;
        const presence = await db(`imposter_presence?room_code=eq.${code}&select=player_id,last_seen`);
        for (const p of room.players) {
          const seen = presence.find(x => x.player_id === p.id);
          if (seen) p.lastSeen = Math.max(p.lastSeen, Date.parse(seen.last_seen));
        }
        let result, current;
        if (operation === 'join') result = game.join(code, input);
        else {
          current = game.auth(code, token).p;
          if (request.method === 'POST') result = game.action(code, token, input);
        }
        const changes = request.method === 'POST' || room.hostId !== oldHost || room.phase !== oldPhase || room.round !== oldRound || room.deadline !== oldDeadline;
        let revision = row.version;
        if (changes) {
          const filter = `imposter_rooms?code=eq.${code}&version=eq.${row.version}`;
          const stored = game.rooms.has(code)
            ? await db(filter, 'PATCH', { state: room, version: row.version + 1, updated_at: new Date(room.updatedAt).toISOString() }, 'return=representation')
            : await db(filter, 'DELETE', undefined, 'return=representation');
          if (!stored?.length) continue;
          revision++;
        }
        if (current && game.rooms.has(code) && room.players.some(p => p.id === current.id)) {
          await db('imposter_presence?on_conflict=room_code,player_id', 'POST', { room_code: code, player_id: current.id, last_seen: new Date().toISOString() }, 'resolution=merge-duplicates');
        }
        if (operation === 'action' && ['leave', 'kick'].includes(input.action) && game.rooms.has(code)) {
          const removed = input.action === 'leave' ? current.id : input.target;
          await db(`imposter_presence?room_code=eq.${code}&player_id=eq.${removed}`, 'DELETE');
        }
        if (request.method === 'GET') return json(200, { ...game.snapshot(room, current), revision });
        return json(200, result);
      }
      throw new GameError('تغيّرت الغرفة أثناء الطلب. حاول مجدداً.', 409);
    } catch (error) {
      if (!(error instanceof GameError)) console.error('Game request failed', error?.name, error?.message);
      return json(error instanceof GameError ? error.status : 503, { error: error instanceof GameError ? error.message : 'الاتصال غير مستقر. حاول مجدداً.' });
    }
  };
}
