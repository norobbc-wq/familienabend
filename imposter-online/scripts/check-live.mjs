import assert from 'node:assert/strict';
const origin = process.argv[2] || process.env.GAME_BASE_URL;
if (!origin?.startsWith('https://')) throw new Error('Provide the deployed HTTPS origin.');
const sessions = [];
let roomPath;
async function call(path, body, token) {
  const response = await fetch(origin.replace(/\/$/, '') + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(25000),
  });
  const value = await response.json();
  return { status: response.status, value };
}
const action = (i, action, extra = {}) => call(roomPath + '/action', { action, ...extra }, sessions[i].token);
try {
  assert.equal((await call('/healthz')).status, 200);
  const created = await call('/api/rooms', { name: 'فحص نور', avatar: 'family-2' });
  assert.equal(created.status, 201, JSON.stringify(created.value));
  sessions.push(created.value); roomPath = '/api/rooms/' + created.value.code;
  const joined = await Promise.all([
    call(roomPath + '/join', { name: 'فحص سارة', avatar: 'family-1' }),
    call(roomPath + '/join', { name: 'فحص كريم', avatar: 'extra-11' }),
  ]);
  for (const result of joined) { assert.equal(result.status, 200, JSON.stringify(result.value)); sessions.push(result.value); }
  assert.equal((await call(roomPath)).status, 401);
  const states = await Promise.all(sessions.map(s => call(roomPath, undefined, s.token)));
  const ids = states.map(s => { assert.equal(s.status, 200); assert.equal(s.value.players.length, 3); return s.value.me.id; });
  assert.equal((await action(1, 'start')).status, 403);
  assert.equal((await action(0, 'start')).status, 200);
  const roles = await Promise.all(sessions.map((_, i) => action(i, 'role')));
  for (const r of roles) assert.equal(r.status, 200, JSON.stringify(r.value));
  const imposter = roles.findIndex(r => r.value.role === 'imposter');
  assert.ok(imposter >= 0); assert.equal(roles.filter(r => r.value.role === 'imposter').length, 1);
  assert.equal(roles[imposter].value.word, null);
  const words = roles.filter(r => r.value.role === 'civilian').map(r => r.value.word);
  assert.deepEqual(words[0], words[1]);
  const ready = await Promise.all(sessions.map((_, i) => action(i, 'ready')));
  for (const r of ready) assert.equal(r.status, 200, JSON.stringify(r.value));
  for (let turn = 0; turn < 3; turn++) {
    const state = (await call(roomPath, undefined, sessions[0].token)).value;
    assert.equal(state.phase, 'clues'); assert.equal(state.word, undefined); assert.equal(state.imposterId, undefined);
    const player = ids.indexOf(state.currentPlayerId); assert.ok(player >= 0);
    assert.equal((await action(player, 'clue', { text: 'تلميح فحص ' + (turn + 1) })).status, 200);
  }
  assert.equal((await action(0, 'open-vote')).status, 200);
  const first = (imposter + 1) % 3;
  assert.equal((await action(first, 'vote', { target: ids[imposter] })).status, 200);
  assert.equal((await action(first, 'vote', { target: ids[imposter] })).status, 409);
  const privateState = (await call(roomPath, undefined, sessions[imposter].token)).value;
  assert.equal(privateState.me.vote, null); assert.equal(privateState.voteCount, 1); assert.equal(privateState.result, undefined);
  const votes = await Promise.all(sessions.map((_, i) => i === first ? null : action(i, 'vote', { target: ids[i === imposter ? first : imposter] })));
  for (const r of votes.filter(Boolean)) assert.equal(r.status, 200, JSON.stringify(r.value));
  const result = (await call(roomPath, undefined, sessions[0].token)).value;
  assert.equal(result.phase, 'results'); assert.equal(result.result.caught, true); assert.equal(result.result.imposterId, ids[imposter]);
  assert.equal((await action(0, 'start')).status, 200);
  const next = (await call(roomPath, undefined, sessions[1].token)).value;
  assert.equal(next.phase, 'reveal'); assert.equal(next.readyCount, 0); assert.equal(next.voteCount, 0);
  console.log('PASS deployed API: health, concurrent joins, secret roles, simultaneous readiness, clue order, private simultaneous votes, result and next round.');
} finally {
  for (let i = 0; i < sessions.length; i++) await action(i, 'leave').catch(() => {});
}
if (roomPath) assert.equal((await call(roomPath, undefined, sessions[0].token)).status, 404);
console.log('PASS test room removed.');
