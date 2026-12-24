import { randomInt, randomUUID, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const WORDS = JSON.parse(readFileSync(new URL('./data/words.json', import.meta.url)));
export const AVATARS = [...Array.from({ length: 12 }, (_, i) => `family-${i}`), ...Array.from({ length: 12 }, (_, i) => `extra-${i}`)];
const LEGACY_AVATARS = Object.fromEntries(['fox', 'cat', 'bear', 'rabbit', 'panda', 'frog', 'owl', 'tiger', 'koala', 'penguin', 'lion', 'wolf'].map((id, i) => [id, `family-${i}`]));
const ACTIVE = ['reveal', 'clues', 'discussion', 'vote'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export class GameError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
function insist(condition, message, status = 400) { if (!condition) throw new GameError(message, status); }
function profile(input) {
  insist(typeof input.name === 'string', 'اكتب اسمك أولاً.');
  const name = input.name.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
  insist(name.length >= 1 && name.length <= 24, 'استخدم اسماً بين حرف و24 حرفاً.');
  const avatar = LEGACY_AVATARS[input.avatar] || input.avatar;
  insist(AVATARS.includes(avatar), 'اختر إحدى الشخصيات.');
  return { name, avatar };
}
function player(input, now) {
  return { ...profile(input), id: randomUUID(), token: randomBytes(32).toString('hex'), lastSeen: now };
}
function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) { const j = randomInt(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
export class Game {
  constructor(rooms = new Map(), now = () => Date.now()) {
    this.rooms = rooms; this.now = now;
    for (const room of rooms.values()) for (const p of room.players) p.avatar = LEGACY_AVATARS[p.avatar] || p.avatar;
  }
  prune() { for (const [code, room] of this.rooms) if (this.now() - room.updatedAt > 86400000) this.rooms.delete(code); }
  create(input) {
    this.prune();
    insist(this.rooms.size < 1000, 'الخادم ممتلئ مؤقتاً. حاول لاحقاً.', 503);
    const p = player(input, this.now());
    let code;
    do { code = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join(''); } while (this.rooms.has(code));
    const room = { code, players: [p], hostId: p.id, phase: 'lobby', round: 0, usedWords: [], updatedAt: this.now(), notice: '' };
    this.rooms.set(code, room);
    return { code, token: p.token };
  }
  get(code) {
    const room = this.rooms.get(String(code).toUpperCase());
    insist(room && this.now() - room.updatedAt <= 86400000, 'لم نجد الغرفة. تحقق من الرمز أو أنشئ غرفة جديدة.', 404);
    return room;
  }
  join(code, input) {
    const room = this.get(code);
    insist(room.phase === 'lobby' || room.phase === 'results', 'الجولة بدأت. اطلب من صاحب الغرفة العودة إلى الانتظار.', 409);
    insist(room.players.length < 12, 'الغرفة مكتملة (12 لاعباً).', 409);
    const p = player(input, this.now());
    insist(!room.players.some(x => x.name.toLocaleLowerCase() === p.name.toLocaleLowerCase()), 'هذا الاسم مستخدم في الغرفة. اختر اسماً آخر.', 409);
    insist(!room.players.some(x => x.avatar === p.avatar), 'هذه الشخصية محجوزة. اختر شخصية أخرى.', 409);
    room.players.push(p);
    room.updatedAt = this.now();
    return { code: room.code, token: p.token };
  }
  auth(code, token) {
    const room = this.get(code);
    const p = room.players.find(x => x.token === token);
    insist(p, 'انتهت جلستك في الغرفة. ادخل من جديد.', 401);
    p.lastSeen = this.now();
    // Let an online player take over when the host has lost their connection.
    const host = room.players.find(x => x.id === room.hostId);
    if (!host || this.now() - host.lastSeen > 90000) {
      room.hostId = room.players.find(x => this.now() - x.lastSeen < 20000)?.id ?? p.id;
      room.notice = 'انتقلت إدارة الغرفة إلى لاعب متصل بعد انقطاع صاحب الغرفة.';
    }
    return { room, p };
  }
  clearRound(room) {
    for (const key of ['word', 'imposterId', 'order', 'clues', 'ready', 'votes', 'deadline', 'outcome']) delete room[key];
  }
  action(code, token, input) {
    const { room, p } = this.auth(code, token);
    const host = () => insist(room.hostId === p.id, 'هذا الإجراء لصاحب الغرفة فقط.', 403);
    switch (input.action) {
      case 'start': {
        host();
        insist(['lobby', 'results'].includes(room.phase), 'الجولة بدأت بالفعل.', 409);
        insist(room.players.length >= 3, 'نحتاج إلى ثلاثة لاعبين على الأقل.');
        insist(room.players.every(x => this.now() - x.lastSeen < 20000), 'انتظر اتصال جميع اللاعبين، أو أزل غير المتصل من غرفة الانتظار.');
        this.clearRound(room);
        let remaining = WORDS.map((_, i) => i).filter(i => !room.usedWords.includes(i));
        if (!remaining.length) { room.usedWords = []; remaining = WORDS.map((_, i) => i); }
        const index = remaining[randomInt(remaining.length)];
        room.usedWords.push(index);
        room.word = WORDS[index];
        room.imposterId = room.players[randomInt(room.players.length)].id;
        room.order = shuffle(room.players.map(x => x.id));
        room.ready = [];
        room.clues = [];
        room.votes = {};
        room.round++;
        room.phase = 'reveal';
        room.notice = '';
        break;
      }
      case 'role': {
        insist(ACTIVE.includes(room.phase), 'لا يوجد دور سري الآن.', 409);
        return { role: p.id === room.imposterId ? 'imposter' : 'civilian', word: p.id === room.imposterId ? null : room.word };
      }
      case 'ready':
        insist(room.phase === 'reveal', 'انتهت مرحلة كشف الأدوار.', 409);
        if (!room.ready.includes(p.id)) room.ready.push(p.id);
        if (room.ready.length === room.players.length) { room.phase = 'clues'; room.deadline = this.now() + 45000; }
        break;
      case 'clue': {
        insist(room.phase === 'clues', 'ليست مرحلة التلميحات.', 409);
        insist(room.order[room.clues.length] === p.id, 'انتظر دورك.', 409);
        const text = typeof input.text === 'string' ? input.text.replace(/[\p{Cc}\p{Cf}]/gu, '').trim() : '';
        insist(text.length > 0 && text.length <= 100, 'اكتب تلميحاً من حرف إلى 100 حرف.');
        room.clues.push({ playerId: p.id, text });
        this.nextClue(room);
        break;
      }
      case 'skip':
        host();
        insist(room.phase === 'clues' && this.now() >= room.deadline, 'يمكن تجاوز الدور بعد انتهاء 45 ثانية.', 409);
        room.clues.push({ playerId: room.order[room.clues.length], text: '— تم تجاوز الدور —' });
        this.nextClue(room);
        break;
      case 'open-vote':
        host();
        insist(room.phase === 'discussion', 'يبدأ التصويت بعد التلميحات.', 409);
        room.phase = 'vote';
        room.deadline = this.now() + 60000;
        break;
      case 'vote':
        insist(room.phase === 'vote', 'التصويت مغلق.', 409);
        insist(input.target !== p.id && room.players.some(x => x.id === input.target), 'اختر لاعباً آخر.');
        insist(!room.votes[p.id], 'تم تثبيت صوتك بالفعل.', 409);
        room.votes[p.id] = input.target;
        if (Object.keys(room.votes).length === room.players.length) this.finish(room);
        break;
      case 'finish-vote':
        host();
        insist(room.phase === 'vote' && this.now() >= room.deadline, 'انتظر انتهاء مهلة التصويت.', 409);
        insist(Object.keys(room.votes).length > 0, 'لم يصوّت أحد بعد. انتظر أو ألغِ الجولة.');
        this.finish(room);
        break;
      case 'lobby':
        host();
        room.phase = 'lobby';
        this.clearRound(room);
        room.notice = 'عادت الغرفة إلى الانتظار.';
        break;
      case 'kick':
        host();
        insist(['lobby', 'results'].includes(room.phase), 'عُد إلى الانتظار لإزالة لاعب.', 409);
        insist(input.target !== p.id, 'استخدم مغادرة الغرفة للخروج.');
        insist(room.players.some(x => x.id === input.target), 'لم نجد اللاعب.');
        room.players = room.players.filter(x => x.id !== input.target);
        break;
      case 'leave':
        room.players = room.players.filter(x => x.id !== p.id);
        if (!room.players.length) { this.rooms.delete(room.code); return { left: true }; }
        if (room.hostId === p.id) room.hostId = room.players.find(x => this.now() - x.lastSeen < 20000)?.id ?? room.players[0].id;
        if (ACTIVE.includes(room.phase)) {
          room.phase = 'lobby';
          this.clearRound(room);
          room.notice = 'أُلغيت الجولة بعد مغادرة أحد اللاعبين. يمكنكم البدء مجدداً.';
        }
        room.updatedAt = this.now();
        return { left: true };
      default: throw new GameError('إجراء غير معروف.');
    }
    room.updatedAt = this.now();
    return { ok: true };
  }
  nextClue(room) {
    if (room.clues.length === room.order.length) { room.phase = 'discussion'; delete room.deadline; }
    else room.deadline = this.now() + 45000;
  }
  finish(room) {
    const tally = Object.fromEntries(room.players.map(x => [x.id, 0]));
    for (const target of Object.values(room.votes)) tally[target]++;
    const highest = Math.max(...Object.values(tally));
    const leaders = Object.keys(tally).filter(id => tally[id] === highest);
    room.outcome = { tally, caught: leaders.length === 1 && leaders[0] === room.imposterId, tie: leaders.length > 1 };
    room.phase = 'results';
    delete room.deadline;
  }
  snapshot(room, p) {
    const state = {
      code: room.code, phase: room.phase, round: room.round, hostId: room.hostId,
      players: room.players.map(x => ({ id: x.id, name: x.name, avatar: x.avatar, online: this.now() - x.lastSeen < 20000 })),
      me: { id: p.id, ready: room.ready?.includes(p.id) ?? false, vote: room.votes?.[p.id] ?? null },
      readyCount: room.ready?.length ?? 0, voteCount: Object.keys(room.votes ?? {}).length,
      clues: room.clues ?? [], currentPlayerId: room.phase === 'clues' ? room.order[room.clues.length] : null,
      deadline: room.deadline ?? null, serverNow: this.now(), notice: room.notice,
    };
    if (room.phase === 'results') state.result = { ...room.outcome, word: room.word, imposterId: room.imposterId };
    return state;
  }
}
