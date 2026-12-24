import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
async function start(dir) {
  const child = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe'] });
  const address = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Server did not start')); }, 20000);
    child.stdout.on('data', chunk => { output += chunk; const match = output.match(/listening on port (\d+)/); if (match) { clearTimeout(timer); resolve('http://127.0.0.1:' + match[1]); } });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('exit', code => { clearTimeout(timer); if (!output.match(/listening/)) reject(new Error('Server exited: ' + code)); });
  });
  return { child, address };
}
async function stop(child) {
  if (child.exitCode !== null) return;
  const exited = once(child, 'exit'); child.kill(); await exited;
}
test('HTTP: three independent sessions complete a round; storage survives restart; private files are not served', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'imposter-http-'));
  let running;
  try {
    running = await start(dir);
    let address = running.address;
    async function call(path, data, token) {
      const response = await fetch(address + path, { method: data === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) });
      const json = await response.json();
      return { status: response.status, json, headers: response.headers };
    }
    const home = await fetch(address);
    assert.equal(home.status, 200); assert.ok((await home.text()).includes('مين المحتال'));
    assert.ok(home.headers.get('content-security-policy').includes("connect-src 'self'"));
    for (const path of ['/runtime/rooms.json', '/data/words.json', '/game.mjs', '/.env', '/public/../runtime/rooms.json']) assert.equal((await fetch(address + path)).status, 404);
    const crossOrigin = await fetch(address + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://unrelated.example' }, body: JSON.stringify({ name: 'غريب', avatar: 'fox' }) });
    assert.equal(crossOrigin.status, 403);
    const first = (await call('/api/rooms', { name: 'نور', avatar: 'fox' })).json;
    const path = `/api/rooms/${first.code}`;
    const sessions = [first, (await call(path + '/join', { name: 'سارة', avatar: 'cat' })).json, (await call(path + '/join', { name: 'كريم', avatar: 'bear' })).json];
    assert.equal((await call(path)).status, 401);
    const action = (i, action, extra = {}) => call(path + '/action', { action, ...extra }, sessions[i].token);
    assert.equal((await action(1, 'start')).status, 403);
    assert.equal((await action(0, 'start')).status, 200);
    const roles = [];
    for (let i = 0; i < 3; i++) roles.push((await action(i, 'role')).json);
    assert.equal(roles.filter(r => r.role === 'imposter').length, 1);
    const beforeRestart = (await call(path, undefined, sessions[0].token)).json;
    assert.equal(beforeRestart.word, undefined); assert.equal(beforeRestart.imposterId, undefined);
    await stop(running.child);
    running = await start(dir); address = running.address;
    const afterRestart = (await call(path, undefined, sessions[0].token)).json;
    assert.equal(afterRestart.phase, 'reveal'); assert.equal(afterRestart.me.id, beforeRestart.me.id);
    assert.deepEqual((await action(1, 'role')).json, roles[1]);
    for (let i = 0; i < 3; i++) assert.equal((await action(i, 'ready')).status, 200);
    for (let turn = 0; turn < 3; turn++) {
      const state = (await call(path, undefined, sessions[0].token)).json;
      const index = state.players.findIndex(p => p.id === state.currentPlayerId);
      assert.equal((await action(index, 'clue', { text: 'تلميح عبر الشبكة ' + turn })).status, 200);
    }
    assert.equal((await action(0, 'open-vote')).status, 200);
    const state = (await call(path, undefined, sessions[0].token)).json;
    const imposterIndex = roles.findIndex(r => r.role === 'imposter');
    const imposterId = state.players[imposterIndex].id;
    for (let i = 0; i < 3; i++) {
      const target = i === imposterIndex ? state.players.find(p => p.id !== imposterId).id : imposterId;
      assert.equal((await action(i, 'vote', { target })).status, 200);
    }
    const result = (await call(path, undefined, sessions[0].token)).json;
    assert.equal(result.phase, 'results'); assert.equal(result.result.caught, true);
    assert.equal(result.result.imposterId, imposterId); assert.equal(result.result.word.length, 2);
  } finally { if (running) await stop(running.child); await rm(dir, { recursive: true, force: true }); }
});
