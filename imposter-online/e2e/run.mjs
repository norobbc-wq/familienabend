import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'artifacts', 'browser');
await mkdir(output, { recursive: true });
const storage = await mkdtemp(join(tmpdir(), 'imposter-browser-'));
const failures = [], consoleErrors = [], reports = [];
const child = process.env.GAME_BASE_URL ? null : spawn(process.execPath, ['server.mjs'], {
  cwd: root, env: { ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_DIR: storage }, stdio: ['ignore', 'pipe', 'pipe'],
});
let browser;
async function check(label, run) {
  try { await run(); reports.push({ label, status: 'passed' }); console.log('PASS', label); }
  catch (error) { reports.push({ label, status: 'failed', error: error.stack }); failures.push(error); console.error('FAIL', label, error); throw error; }
}
try {
  const origin = process.env.GAME_BASE_URL || await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Server startup timed out')), 20000);
    child.stdout.on('data', chunk => { output += chunk; const port = output.match(/listening on port (\d+)/)?.[1]; if (port) { clearTimeout(timer); resolve('http://127.0.0.1:' + port); } });
    child.on('error', reject);
    child.stderr.on('data', chunk => console.error(String(chunk)));
  });
  browser = await chromium.launch();
  const contexts = await Promise.all([390, 360, 430].map(width => browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true })));
  const pages = await Promise.all(contexts.map(c => c.newPage()));
  for (const p of pages) {
    p.on('pageerror', error => consoleErrors.push(error.message));
    p.setDefaultTimeout(15000);
  }
  async function noOverflow(page, label) {
    const dimensions = await page.evaluate(() => ({ inner: innerWidth, actual: document.documentElement.scrollWidth }));
    assert.ok(dimensions.actual <= dimensions.inner + 1, `${label}: horizontal overflow ${JSON.stringify(dimensions)}`);
  }
  await check('Arabic home fits narrow phones and desktop; screenshots captured', async () => {
    for (let i = 0; i < pages.length; i++) {
      await pages[i].goto(origin);
      await pages[i].getByRole('heading', { name: /الكل بيعرف الكلمة/ }).waitFor();
      await pages[i].evaluate(async () => { await document.fonts.ready; });
      assert.equal(await pages[i].evaluate(() => document.fonts.check('400 16px Tajawal', 'العائلة')), true);
      assert.ok((await pages[i].locator('body').evaluate(el => getComputedStyle(el).fontFamily)).includes('Tajawal'));
      await noOverflow(pages[i], 'home-' + i);
    }
    await pages[0].screenshot({ path: join(output, '01-home-mobile.png'), fullPage: true });
    assert.equal(await pages[0].locator('[data-avatar]').count(), 24);
    await pages[0].getByRole('button', { name: /شخصيات أخرى/ }).click();
    await pages[0].getByRole('button', { name: 'الجد بالشعر الفضي', exact: true }).waitFor();
    await pages[0].screenshot({ path: join(output, '01b-original-portraits.png'), fullPage: true });
    await pages[0].getByRole('button', { name: /العائلة/ }).click();
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await desktop.goto(origin);
    await desktop.getByRole('heading', { name: /الكل بيعرف الكلمة/ }).waitFor();
    await noOverflow(desktop, 'desktop');
    await desktop.screenshot({ path: join(output, '02-home-desktop.png'), fullPage: true });
    await desktop.close();
  });
  const names = ['نور', 'سارة', 'كريم'];
  let roomCode;
  await check('Three separate phone sessions create and join one room with unique avatars', async () => {
    await pages[0].getByLabel('شو اسمك؟').fill(names[0]);
    await pages[0].getByRole('button', { name: /إنشاء غرفة جديدة/ }).click();
    await pages[0].getByRole('heading', { name: /غرفة الانتظار/ }).waitFor();
    roomCode = (await pages[0].locator('.room-code').textContent()).trim();
    assert.match(roomCode, /^[A-Z2-9]{6}$/);
    for (let i = 1; i < pages.length; i++) {
      await pages[i].goto(origin + '/?room=' + roomCode);
      await pages[i].getByLabel('شو اسمك؟').fill(names[i]);
      await pages[i].getByRole('button', { name: i === 1 ? 'الجدة بالنظارة' : 'الجد', exact: true }).click();
      await pages[i].getByRole('button', { name: 'انضم للغرفة', exact: true }).click();
      await pages[i].getByRole('heading', { name: /غرفة الانتظار/ }).waitFor();
    }
    await pages[0].locator('.player-card').filter({ hasText: names[2] }).waitFor();
    await pages[0].screenshot({ path: join(output, '03-lobby-mobile.png'), fullPage: true });
    for (let i = 0; i < pages.length; i++) await noOverflow(pages[i], 'lobby-' + i);
    assert.equal(await pages[1].getByRole('button', { name: /يلا نبدأ الجولة/ }).count(), 0);
  });
  const roles = [];
  await check('Private roles reveal and hide; refresh restores identity and room', async () => {
    await pages[0].getByRole('button', { name: /يلا نبدأ الجولة/ }).click();
    for (let i = 0; i < pages.length; i++) {
      await pages[i].bringToFront();
      await pages[i].getByRole('button', { name: 'اكشف دوري', exact: true }).click();
      await pages[i].locator('.word-ar').waitFor();
      roles[i] = await pages[i].locator('.word-ar').textContent();
      await pages[i].getByRole('button', { name: 'إخفاء دوري', exact: true }).click();
      assert.equal(await pages[i].locator('.word-ar').count(), 0);
      await pages[i].getByRole('button', { name: /خبّيت دوري، أنا جاهز/ }).click();
    }
    assert.equal(roles.filter(r => r.includes('المحتال')).length, 1);
    const words = roles.filter(r => !r.includes('المحتال'));
    assert.equal(words[0], words[1]);
    await pages[1].reload();
    await pages[1].getByRole('heading', { name: /جولة التلميحات/ }).waitFor();
    assert.ok((await pages[1].locator('.side-player').filter({ hasText: '(أنت)' }).textContent()).includes(names[1]));
  });
  await check('All three players submit clues in order through the actual forms', async () => {
    for (let turn = 0; turn < 3; turn++) {
      await Promise.all(pages.map(p => p.getByRole('heading', { name: /جولة التلميحات/ }).waitFor()));
      let active = -1;
      for (let attempt = 0; attempt < 20 && active < 0; attempt++) {
        for (let i = 0; i < pages.length; i++) if (await pages[i].locator('#clue-input').count()) active = i;
        if (active < 0) await new Promise(r => setTimeout(r, 200));
      }
      assert.ok(active >= 0, 'One player must have the clue form');
      await pages[active].locator('#clue-input').fill('تلميح تجريبي ' + (turn + 1));
      await pages[active].getByRole('button', { name: /أرسل تلميحي/ }).click();
      for (const p of pages) await p.getByText('تلميح تجريبي ' + (turn + 1), { exact: true }).waitFor();
    }
    await pages[0].getByRole('heading', { name: /وقت النقاش/ }).waitFor();
    await pages[0].screenshot({ path: join(output, '04-discussion-mobile.png'), fullPage: true });
    await noOverflow(pages[0], 'discussion');
  });
  await check('Secret votes, confirmation dialog and final result work on separate phones', async () => {
    await pages[0].getByRole('button', { name: /جاهزين؟ افتح التصويت/ }).click();
    const imposter = roles.findIndex(r => r.includes('المحتال'));
    const other = (imposter + 1) % 3;
    for (let i = 0; i < pages.length; i++) {
      const target = i === imposter ? other : imposter;
      await pages[i].getByRole('button', { name: new RegExp(names[target]) }).filter({ has: pages[i].locator('.select-dot') }).click();
      await pages[i].getByRole('button', { name: /تأكيد تصويتي/ }).click();
      await pages[i].getByRole('dialog').waitFor();
      await pages[i].getByRole('button', { name: 'تأكيد', exact: true }).click();
      if (i < 2) await pages[i].getByRole('heading', { name: /وصل صوتك/ }).waitFor();
    }
    for (const p of pages) await p.getByRole('heading', { name: 'مسكنا المحتال!', exact: true }).waitFor();
    await pages[0].screenshot({ path: join(output, '05-results-mobile.png'), fullPage: true });
    for (const p of pages) await noOverflow(p, 'results');
  });
  await check('Next round clears old role and votes; cancelling returns all phones to lobby', async () => {
    await pages[0].getByRole('button', { name: /جولة كمان/ }).click();
    for (const p of pages) {
      await p.getByRole('button', { name: 'اكشف دوري', exact: true }).waitFor();
      assert.equal(await p.locator('.word-ar').count(), 0);
    }
    await pages[0].getByRole('button', { name: /إلغاء الجولة والعودة للانتظار/ }).click();
    await pages[0].getByRole('button', { name: 'تأكيد', exact: true }).click();
    for (const p of pages) await p.getByRole('heading', { name: /غرفة الانتظار/ }).waitFor();
    for (const p of pages) {
      await p.getByRole('button', { name: /مغادرة/ }).click();
      await p.getByRole('button', { name: 'تأكيد', exact: true }).click();
      await p.getByRole('heading', { name: /الكل بيعرف الكلمة/ }).waitFor();
    }
  });
  await check('Frontend runs without JavaScript runtime errors', async () => assert.deepEqual(consoleErrors, []));
} catch (error) {
  if (!failures.includes(error)) failures.push(error);
  if (browser) {
    let n = 0;
    for (const context of browser.contexts()) for (const page of context.pages()) await page.screenshot({ path: join(output, `failure-${n++}.png`), fullPage: true }).catch(() => {});
  }
} finally {
  await writeFile(join(output, 'report.json'), JSON.stringify({ reports, consoleErrors, errors: failures.map(e => e.stack) }, null, 2));
  if (browser) await browser.close();
  if (child && child.exitCode === null) { const stopped = once(child, 'exit'); child.kill(); await stopped; }
  await rm(storage, { recursive: true, force: true });
}
if (failures.length) process.exitCode = 1;
