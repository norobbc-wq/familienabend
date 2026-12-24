import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError, AVATARS } from '../game.mjs';

function setup() {
  let now = 100000;
  const game = new Game(new Map(), () => now);
  const a = game.create({ name: 'نور', avatar: 'fox' });
  const b = game.join(a.code, { name: 'سارة', avatar: 'cat' });
  const c = game.join(a.code, { name: 'كريم', avatar: 'bear' });
  const room = game.get(a.code);
  const players = [a, b, c];
  const action = (index, action, extra = {}) => game.action(a.code, players[index].token, { action, ...extra });
  return { game, room, players, action, advance: ms => { now += ms; } };
}
function reachVote(s) {
  s.action(0, 'start');
  for (let i = 0; i < 3; i++) s.action(i, 'ready');
  assert.equal(s.room.phase, 'vote');
}
test('all 24 original portraits are available and legacy choices keep working without duplicate portraits', () => {
  assert.equal(AVATARS.length, 24);
  const s = setup();
  assert.equal(s.room.players[0].avatar, 'family-0');
  assert.throws(() => s.game.join(s.room.code, { name: 'جديد', avatar: 'family-0' }), GameError);
  s.game.join(s.room.code, { name: 'شخصية أخرى', avatar: 'extra-11' });
  assert.equal(s.room.players.at(-1).avatar, 'extra-11');
  const saved = JSON.parse(JSON.stringify([...s.game.rooms]));
  saved[0][1].players[0].avatar = 'fox';
  const restored = new Game(new Map(saved));
  assert.equal(restored.rooms.get(s.room.code).players[0].avatar, 'family-0');
});
test('all clients see only their own secret; public state never contains roles, tokens or word', () => {
  const s = setup(); s.action(0, 'start');
  const roles = s.players.map((_, i) => s.action(i, 'role'));
  assert.equal(roles.filter(r => r.role === 'imposter').length, 1);
  const civilian = roles.filter(r => r.role === 'civilian');
  assert.deepEqual(civilian[0].word, civilian[1].word);
  assert.equal(roles.find(r => r.role === 'imposter').word, null);
  for (const p of s.room.players) {
    const snapshot = s.game.snapshot(s.room, p);
    assert.equal(snapshot.word, undefined);
    assert.equal(snapshot.imposterId, undefined);
    assert.equal(snapshot.order, undefined);
    assert.equal(snapshot.votes, undefined);
    for (const player of s.room.players) assert.ok(!JSON.stringify(snapshot).includes(player.token));
  }
  assert.throws(() => s.game.auth(s.room.code, 'wrong'), e => e.status === 401);
});
test('host permissions, unique names/avatars and locked roster are enforced', () => {
  const s = setup();
  assert.throws(() => s.action(1, 'start'), e => e.status === 403);
  assert.throws(() => s.game.join(s.room.code, { name: 'نور', avatar: 'panda' }), GameError);
  assert.throws(() => s.game.join(s.room.code, { name: 'جديد', avatar: 'fox' }), GameError);
  assert.throws(() => s.game.create({ name: '', avatar: 'fox' }), GameError);
  assert.throws(() => s.game.create({ name: 'أحمد', avatar: 'bad' }), GameError);
  s.action(0, 'start');
  assert.throws(() => s.action(0, 'start'), GameError);
  assert.throws(() => s.game.join(s.room.code, { name: 'جديد', avatar: 'panda' }), e => e.status === 409);
  assert.throws(() => s.action(0, 'kick', { target: s.room.players[1].id }), GameError);
});
test('readiness opens voting directly; votes stay private and the next round starts automatically', () => {
  const s = setup(); s.action(0, 'start');
  s.action(0, 'ready'); s.action(0, 'ready');
  assert.equal(s.room.ready.length, 1);
  s.action(1, 'ready'); assert.equal(s.room.phase, 'reveal');
  s.action(2, 'ready'); assert.equal(s.room.phase, 'vote');
  assert.throws(() => s.action(0, 'clue', { text: 'unused' }), GameError);
  assert.equal(s.game.snapshot(s.room, s.room.players[0]).clues, undefined);
  const imposter = s.room.players.find(p => p.id === s.room.imposterId);
  const others = s.room.players.filter(p => p.id !== imposter.id);
  const first = s.room.players.indexOf(others[0]);
  assert.throws(() => s.action(first, 'vote', { target: others[0].id }), GameError);
  s.action(first, 'vote', { target: imposter.id });
  assert.throws(() => s.action(first, 'vote', { target: imposter.id }), GameError);
  const otherState = s.game.snapshot(s.room, others[1]);
  assert.equal(otherState.me.vote, null);
  assert.equal(otherState.voteCount, 1);
  assert.equal(otherState.result, undefined);
  for (let i = 0; i < 3; i++) {
    const p = s.room.players[i];
    if (p === others[0]) continue;
    s.action(i, 'vote', { target: p.id === imposter.id ? others[0].id : imposter.id });
  }
  assert.equal(s.room.phase, 'results');
  assert.equal(s.room.outcome.caught, true);
  assert.equal(s.game.snapshot(s.room, others[0]).result.imposterId, imposter.id);
  const lastWord = s.room.word;
  s.advance(7999); s.game.auth(s.room.code, s.players[0].token);
  assert.equal(s.room.phase, 'results');
  s.advance(1); s.game.auth(s.room.code, s.players[0].token);
  assert.equal(s.room.phase, 'reveal'); assert.equal(s.room.round, 2);
  assert.deepEqual(s.room.ready, []); assert.deepEqual(s.room.votes, {});
  assert.notDeepEqual(s.room.word, lastWord);
});
test('tie lets imposter win; host cannot end voting early', () => {
  const s = setup(); reachVote(s);
  assert.throws(() => s.action(0, 'finish-vote'), GameError);
  s.action(0, 'vote', { target: s.room.players[1].id });
  s.action(1, 'vote', { target: s.room.players[2].id });
  s.action(2, 'vote', { target: s.room.players[0].id });
  assert.equal(s.room.outcome.tie, true); assert.equal(s.room.outcome.caught, false);
});
test('host can finish after timeout with existing votes, never with no votes', () => {
  const s = setup(); reachVote(s); s.advance(60001);
  assert.throws(() => s.action(0, 'finish-vote'), GameError);
  s.action(0, 'vote', { target: s.room.players[1].id }); s.action(0, 'finish-vote');
  assert.equal(s.room.phase, 'results');
});
test('reconnection, persisted rounds, host succession, leave cancellation and room expiry', () => {
  const s = setup(); s.action(0, 'start');
  const restored = new Game(new Map(JSON.parse(JSON.stringify([...s.game.rooms]))), s.game.now);
  assert.deepEqual(restored.action(s.room.code, s.players[1].token, { action: 'role' }), s.action(1, 'role'));
  s.advance(91000);
  s.game.auth(s.room.code, s.players[1].token);
  assert.equal(s.room.hostId, s.room.players[1].id);
  s.action(1, 'leave');
  assert.equal(s.room.phase, 'lobby'); assert.equal(s.room.word, undefined);
  assert.equal(s.room.players.length, 2);
  s.advance(86400001); s.game.prune(); assert.equal(s.game.rooms.size, 0);
});

test('automatic rounds wait for disconnected players and stop when the host returns to the lobby', () => {
  const s = setup(); reachVote(s);
  for (let i = 0; i < 3; i++) s.action(i, 'vote', { target: s.room.players[(i + 1) % 3].id });
  s.advance(21000);
  s.game.auth(s.room.code, s.players[0].token); assert.equal(s.room.phase, 'results');
  s.game.auth(s.room.code, s.players[1].token); assert.equal(s.room.phase, 'results');
  s.game.auth(s.room.code, s.players[2].token); assert.equal(s.room.phase, 'reveal');
  for (let i = 0; i < 3; i++) s.action(i, 'ready');
  for (let i = 0; i < 3; i++) s.action(i, 'vote', { target: s.room.players[(i + 1) % 3].id });
  s.action(0, 'lobby'); s.advance(8001); s.game.auth(s.room.code, s.players[0].token);
  assert.equal(s.room.phase, 'lobby');
});
test('existing rooms in the removed clue phase recover into voting', () => {
  const s = setup(); s.action(0, 'start');
  s.room.phase = 'clues'; s.room.clues = []; s.room.order = s.room.players.map(p => p.id);
  s.game.auth(s.room.code, s.players[0].token);
  assert.equal(s.room.phase, 'vote'); assert.equal(s.room.order, undefined);
});
