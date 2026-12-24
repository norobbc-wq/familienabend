'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const animals = {
  fox: ['ثعلب', '#f4d8bf', '#da824d', '#fff0d9'], cat: ['قط', '#e3dcf2', '#a28ac8', '#eee7fa'],
  bear: ['دب', '#e8d9bf', '#997750', '#ead6b4'], rabbit: ['أرنب', '#f4dce4', '#d2a3b1', '#fff0f3'],
  panda: ['باندا', '#d7e5d7', '#faf7e9', '#fffdf0'], frog: ['ضفدع', '#dce9b9', '#92b951', '#c8dc86'],
  owl: ['بومة', '#e5d6ef', '#9c78af', '#ead9eb'], tiger: ['نمر', '#f7ddb3', '#e7aa4f', '#fff0cf'],
  koala: ['كوالا', '#d7e2e8', '#93a9b5', '#d7e2e8'], penguin: ['بطريق', '#d3e6e5', '#526d73', '#fbf7e6'],
  lion: ['أسد', '#f0d7b6', '#d49b4e', '#f4cf7e'], wolf: ['ذئب', '#dce0ef', '#8692b2', '#dbe0ef'],
};
function avatar(id, extra = '') {
  const [name, bg, fur, muzzle] = animals[id] || animals.fox;
  const pointy = ['fox', 'cat', 'owl', 'tiger', 'wolf'].includes(id);
  const ears = id === 'rabbit' ? `<ellipse cx="27" cy="21" rx="8" ry="19" fill="${fur}"/><ellipse cx="53" cy="21" rx="8" ry="19" fill="${fur}"/><path d="M27 8v22M53 8v22" stroke="#edc8ce" stroke-width="5" stroke-linecap="round"/>`
    : pointy ? `<path d="M15 39 13 12 35 29M45 29 67 12 65 39" fill="${fur}"/><path d="m18 21 3 17 10-9m18 0 10 9 3-17" fill="${muzzle}"/>`
      : id === 'frog' ? `<circle cx="23" cy="27" r="13" fill="${fur}"/><circle cx="57" cy="27" r="13" fill="${fur}"/>`
        : `<circle cx="18" cy="28" r="${id === 'koala' ? 15 : 12}" fill="${id === 'panda' ? '#3d4441' : fur}"/><circle cx="62" cy="28" r="${id === 'koala' ? 15 : 12}" fill="${id === 'panda' ? '#3d4441' : fur}"/><circle cx="18" cy="28" r="6" fill="${muzzle}"/><circle cx="62" cy="28" r="6" fill="${muzzle}"/>`;
  const patches = id === 'panda' ? '<ellipse cx="27" cy="43" rx="10" ry="12" fill="#3d4441" transform="rotate(15 27 43)"/><ellipse cx="53" cy="43" rx="10" ry="12" fill="#3d4441" transform="rotate(-15 53 43)"/>' : id === 'owl' ? `<circle cx="27" cy="42" r="13" fill="${muzzle}"/><circle cx="53" cy="42" r="13" fill="${muzzle}"/>` : '';
  const stripes = id === 'tiger' ? '<path d="m34 24 6 10 6-10M14 41l12 5-12 3m52-8-12 5 12 3" fill="#5b4938"/>' : '';
  return `<span class="avatar ${extra}" role="img" aria-label="${name}"><svg viewBox="0 0 80 80" aria-hidden="true"><rect width="80" height="80" rx="22" fill="${bg}"/>${id === 'lion' ? '<circle cx="40" cy="43" r="33" fill="#b67a46"/>' : ''}${ears}<ellipse cx="40" cy="45" rx="29" ry="27" fill="${fur}"/><ellipse cx="40" cy="57" rx="20" ry="14" fill="${muzzle}"/>${patches}${stripes}<circle cx="27" cy="43" r="3" fill="${id === 'panda' ? '#fff' : '#303b35'}"/><circle cx="53" cy="43" r="3" fill="${id === 'panda' ? '#fff' : '#303b35'}"/>${id === 'frog' ? '<path d="M28 54q12 11 24 0" fill="none" stroke="#3e5e30" stroke-width="2.5" stroke-linecap="round"/>' : `<path d="m35 53 5 5 5-5z" fill="${id === 'penguin' || id === 'owl' ? '#e5a84e' : '#3d4441'}"/><path d="M40 58v4m-6 0q6 5 12 0" fill="none" stroke="#3d4441" stroke-width="1.7" stroke-linecap="round"/>`}<circle cx="19" cy="53" r="4" fill="#e4a397" opacity=".55"/><circle cx="61" cy="53" r="4" fill="#e4a397" opacity=".55"/></svg></span>`;
}
const paths = {
  arrow: '<path d="M19 12H5m6-6-6 6 6 6"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  exit: '<path d="M10 4H5v16h5m5-12 4 4-4 4m-7-4h11"/>', check: '<path d="m5 12 4 4L19 6"/>',
};
function icon(name) { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.arrow}</svg>`; }
function readStorage(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } }
function putStorage(key, value) { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch { /* The current session still works in memory. */ } }
let profile = readStorage('imposter:profile', { name: '', avatar: 'fox' });
if (!animals[profile.avatar]) profile.avatar = 'fox';
let session = readStorage('imposter:session', null);
if (!session || !/^[A-Z2-9]{6}$/.test(session.code) || !/^[a-f0-9]{64}$/.test(session.token)) session = null;
const inviteCode = new URLSearchParams(location.search).get('room')?.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6) || '';
if (inviteCode && session?.code !== inviteCode) session = null;
let state = null, secret = null, errorText = '', busy = false, voteTarget = null, clueDraft = '', latestSignature = '', timer, pollTimer, failureCount = 0, requestGeneration = 0;
let showPrivate = false, hasSeenRole = false, serverOffset = 0;
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(timer); timer = setTimeout(() => { $('toast').hidden = true; }, 3500); }
function setStatus(message) { $('status').textContent = message; $('status').hidden = !message; $('connection').textContent = message ? 'جارٍ إعادة الاتصال' : session ? 'متصل بالغرفة' : 'كل واحد من جواله'; }
async function request(path, data, authenticated = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (authenticated && session) headers.Authorization = `Bearer ${session.token}`;
  let response;
  try { response = await fetch(path, { method: data === undefined ? 'GET' : 'POST', headers, body: data === undefined ? undefined : JSON.stringify(data), signal: AbortSignal.timeout(10000), cache: 'no-store' }); }
  catch { throw Object.assign(new Error('تعذر الاتصال. تحقق من الإنترنت وحاول مجدداً.'), { network: true }); }
  let value;
  try { value = await response.json(); } catch { throw new Error('تعذر قراءة رد الخادم. حاول لاحقاً.'); }
  if (!response.ok) throw Object.assign(new Error(value.error || 'تعذر تنفيذ الطلب.'), { status: response.status });
  if (value.serverNow) serverOffset = value.serverNow - Date.now();
  return value;
}
function home() {
  state = null; secret = null; showPrivate = false; latestSignature = ''; hasSeenRole = false;
  $('app').innerHTML = `<div class="home-grid"><section class="intro"><div class="eyebrow"><span class="star">✳</span>لعبة واحدة. شكوك كثيرة.</div><h1>الكل بيعرف الكلمة.<span>إلا واحد.</span></h1><p>افتحوا غرفة، اختاروا شخصياتكم، واكتشفوا مين عم يمثّل عليكم. كل واحد من جواله!</p><div class="how"><span><b>١</b> ادخل الغرفة</span><span><b>٢</b> خبّي سرّك</span><span><b>٣</b> اكشف المحتال</span></div><div class="cast" aria-hidden="true"><div class="cast-card">${avatar('fox')}بعرف الكلمة!</div><div class="cast-card"><span class="question">؟</span>${avatar('owl')}أكيد بعرفها…</div><div class="cast-card">${avatar('bear')}مو مصدّقك.</div><span class="scribble">↑ واحد منهم عم يمثّل</span></div></section><section class="entry panel"><div class="entry-heading"><h2>يلا نلعب<span class="brand-dot">.</span></h2><span class="pill">٣–١٢ لاعباً</span></div><form id="entry-form"><label class="field" for="player-name">شو اسمك؟</label><input id="player-name" name="name" autocomplete="nickname" maxlength="24" placeholder="الاسم اللي بيعرفوك فيه" value="${esc(profile.name)}" required dir="auto"><div class="field" id="avatar-label">اختار شخصيتك<span class="field-note">مين رح تكون اليوم؟</span></div><div class="avatar-grid" role="group" aria-labelledby="avatar-label">${Object.keys(animals).map(id => `<button type="button" class="avatar-choice" data-avatar="${id}" aria-label="${animals[id][0]}" aria-pressed="${profile.avatar === id}">${avatar(id)}</button>`).join('')}</div><button id="create-room" class="primary full" type="submit" data-mode="create">إنشاء غرفة جديدة ${icon('arrow')}</button><div class="divider">معك رمز غرفة؟</div><label class="visually-hidden" for="room-code">رمز الغرفة</label><div class="join-row"><input id="room-code" class="code-input" name="code" maxlength="6" placeholder="ABC123" value="${esc(inviteCode)}" autocomplete="off" autocapitalize="characters" spellcheck="false"><button id="join-room" type="submit" class="secondary" data-mode="join">انضم للغرفة</button></div><p id="entry-error" class="form-error" role="alert">${esc(errorText)}</p></form><p class="entry-note">بدون حساب، بدون تحميل. بس أصحابك واللعبة.</p></section></div>`;
  $('player-name').addEventListener('input', e => { profile.name = e.target.value; });
  document.querySelectorAll('[data-avatar]').forEach(button => button.addEventListener('click', () => {
    profile.avatar = button.dataset.avatar;
    document.querySelectorAll('[data-avatar]').forEach(b => b.setAttribute('aria-pressed', b === button));
  }));
  $('room-code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''); });
  $('entry-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const join = e.submitter?.dataset.mode === 'join' || (e.submitter === undefined && $('room-code').value.length === 6);
    const code = $('room-code').value.trim().toUpperCase();
    if (join && code.length !== 6) { $('entry-error').textContent = 'اكتب رمز الغرفة المكوّن من 6 أحرف وأرقام.'; return; }
    busy = true;
    $('entry-error').textContent = '';
    $('entry-form').querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      profile.name = $('player-name').value.trim();
      const result = await request(join ? `/api/rooms/${code}/join` : '/api/rooms', profile, false);
      session = result; putStorage('imposter:session', result); putStorage('imposter:profile', profile);
      history.replaceState(null, '', `/?room=${result.code}`);
      errorText = ''; renderLoading(); await poll();
    } catch (error) { $('entry-error').textContent = error.message; }
    finally { busy = false; $('entry-form')?.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
  });
}
function renderLoading() { $('app').innerHTML = '<div class="loading"><span class="brand-mark loader-dot">؟</span><h1>لحظة، عم نجمع الشلّة…</h1><p class="muted">جارٍ الاتصال بغرفتك</p><button id="cancel-connect" class="quiet full">العودة إلى البداية</button></div>'; $('cancel-connect').onclick = () => resetSession(); }
function resetSession(message = '') {
  requestGeneration++; clearTimeout(pollTimer); session = null; putStorage('imposter:session', null); errorText = message;
  history.replaceState(null, '', '/'); setStatus(''); home();
}
async function poll() {
  clearTimeout(pollTimer);
  if (!session) return;
  const generation = requestGeneration;
  try {
    const next = await request(`/api/rooms/${session.code}`);
    if (generation !== requestGeneration || !session) return;
    failureCount = 0; setStatus('');
    if (state && (state.round !== next.round || state.phase !== next.phase)) { secret = null; showPrivate = false; if (state.round !== next.round) { hasSeenRole = false; voteTarget = null; clueDraft = ''; } }
    state = next;
    const signature = JSON.stringify({ ...next, serverNow: 0 });
    if (signature !== latestSignature) { latestSignature = signature; renderRoom(); }
    updateTimer();
  } catch (error) {
    if (generation !== requestGeneration) return;
    if (error.status === 401 || error.status === 404) { resetSession(error.message); return; }
    failureCount++; setStatus('الاتصال انقطع مؤقتاً. نحاول الرجوع تلقائياً؛ لا تحتاج لمغادرة الغرفة.');
  }
  if (session && generation === requestGeneration) pollTimer = setTimeout(poll, Math.min(1600 * (failureCount + 1), 10000));
}
function currentPlayer(id) { return state.players.find(x => x.id === id); }
function name(id) { return esc(currentPlayer(id)?.name || 'لاعب غادر'); }
function isHost() { return state.hostId === state.me.id; }
function phaseLabel() { return ({ lobby: 'غرفة الانتظار', reveal: 'الأدوار السرية', clues: 'جولة التلميحات', discussion: 'وقت النقاش', vote: 'التصويت', results: 'انكشفت الحقيقة' })[state.phase]; }
function invitePanel() { return `<section class="panel invite"><h2 class="side-title">لمّ الشلّة</h2><p>ابعث الرابط أو شارك رمز الغرفة</p><strong class="room-code" aria-label="رمز الغرفة">${state.code}</strong><button class="secondary full" id="copy-link">${icon('copy')} نسخ رابط الدعوة</button></section>`; }
function rulesPanel() { return '<section class="panel rules-panel"><h2 class="side-title">كيف بنلعب؟</h2><ol class="rules"><li>الكل بياخد نفس الكلمة، إلا المحتال.</li><li>كل واحد بيكتب تلميح بدوره. لا تقول الكلمة نفسها!</li><li>ناقشوا التلميحات، وبعدين صوّتوا.</li><li>إذا كشفتوا المحتال بتفوزوا. إذا اتعادلت الأصوات أو اتّهمتوا غيره، بيفوز هو.</li></ol><details class="space-top"><summary>إذا انقطع اتصال لاعب؟</summary><p>بيقدر يرجع من نفس المتصفح. صاحب الغرفة بيقدر يتجاوز الدور بعد ٤٥ ثانية، أو ينهي التصويت بعد دقيقة. إذا انقطع صاحب الغرفة، بتنتقل الإدارة للاعب متصل بعد ٩٠ ثانية.</p></details></section>'; }
function rosterPanel() {
  return `<section class="panel roster compact"><h2 class="side-title">الشلّة <span class="count">${state.players.length}</span></h2><div class="roster-list">${state.players.map(p => `<div class="side-player">${avatar(p.avatar)}<span>${esc(p.name)}${p.id === state.me.id ? ' <small>(أنت)</small>' : ''}</span><small class="${p.online ? 'ready' : ''}">${p.id === state.hostId ? 'صاحب الغرفة' : p.online ? 'متصل' : 'غير متصل'}</small></div>`).join('')}</div></section>`;
}
function lobby() {
  return `<div class="panel"><div class="little-heading"><h2>مين معنا الليلة؟</h2><span class="count">${state.players.length} / 12</span></div><div class="players-grid">${state.players.map(p => `<div class="player-card">${p.id === state.hostId ? '<span class="host-badge" aria-label="صاحب الغرفة">♛</span>' : ''}${isHost() && p.id !== state.me.id ? `<button class="remove-player" data-kick="${p.id}" aria-label="إزالة ${esc(p.name)}">×</button>` : ''}${avatar(p.avatar)}<span class="player-name" dir="auto">${esc(p.name)}${p.id === state.me.id ? ' <small>(أنت)</small>' : ''}</span><span class="player-status ${p.online ? 'online' : 'offline'}">${p.id === state.hostId ? 'صاحب الغرفة' : p.online ? 'جاهز للحماس' : 'بانتظار الاتصال'}</span></div>`).join('')}${state.players.length < 3 ? Array.from({ length: 3 - state.players.length }, () => '<div class="player-card empty-seat"><span class="plus">+</span><span class="player-status">محلّك ناطر صاحبه</span></div>').join('') : state.players.length < 12 ? '<button class="player-card empty-seat" id="invite-seat"><span class="plus">+</span><span class="player-status">اعزم صاحبك</span></button>' : ''}</div><div class="lobby-bottom">${isHost() ? `<button class="primary full" data-action="start" ${state.players.length < 3 ? 'disabled' : ''}>يلا نبدأ الجولة ${icon('arrow')}</button><p class="muted center space-top">${state.players.length < 3 ? 'لسّا ناقصنا أصحاب! نحتاج ٣ لاعبين على الأقل.' : 'الكل حاضر؟ ابدأ وخلّي الشكوك تشتغل.'}</p>` : '<p class="muted center"><span class="loader-dot">●</span> بانتظار صاحب الغرفة ليبدأ الجولة</p>'}</div></div>`;
}
function secretBox() {
  if (!showPrivate || !secret) return `<div class="secret-box"><span class="secret-symbol" aria-hidden="true">؟</span><h3>سرّك بينك وبين جوالك</h3><p class="muted">تأكد إن ما حدا عم يطلّع على شاشتك.</p><button class="primary" id="reveal-role">${icon('eye')} اكشف دوري</button></div>`;
  const imposter = secret.role === 'imposter';
  return `<div class="secret-box ${imposter ? 'imposter' : ''}"><span class="eyebrow">${imposter ? 'خلّيك طبيعي…' : 'أنت من أصحاب الكلمة'}</span>${imposter ? '<span class="word-ar">أنت المحتال!</span><p>ما بتعرف الكلمة. اسمع التلميحات، ساير الجو، وحاول ما تنكشف.</p>' : `<span class="word-ar">${esc(secret.word[1])}</span><span class="word-de" lang="de" dir="ltr">${esc(secret.word[0])}</span><p>لمّح للكلمة بدون ما تقولها. وفي واحد بينكم ما بيعرفها!</p>`}<button class="outline" id="hide-role">إخفاء دوري ${icon('check')}</button></div>`;
}
function cluesList() {
  return state.clues.length ? `<div class="clue-list">${state.clues.map(clue => `<div class="clue-row">${avatar(currentPlayer(clue.playerId)?.avatar)}<div class="clue-content"><strong dir="auto">${name(clue.playerId)}</strong><p dir="auto">${esc(clue.text)}</p></div></div>`).join('')}</div>` : '';
}
function revealStage() {
  return `<div class="stage"><h2>كل واحد إله سرّ.</h2><p>شوف دورك لحالك، خبّيه، وبعدين استعد للجولة.</p>${secretBox()}${state.me.ready ? '<p class="progress-note">✓ أنت جاهز. ناطرين الباقيين…</p>' : `<button class="secondary full" id="ready" ${hasSeenRole && !showPrivate ? '' : 'disabled'}>خبّيت دوري، أنا جاهز ${icon('check')}</button>`}<p class="progress-note"><strong>${state.readyCount}</strong> من ${state.players.length} شافوا أدوارهم ومستعدين</p></div>`;
}
function clueStage() {
  const mine = state.currentPlayerId === state.me.id;
  const p = currentPlayer(state.currentPlayerId);
  return `<div class="stage"><div class="big-avatar">${avatar(p?.avatar)}</div><h2>${mine ? 'دورك… شو تلميحك؟' : `الدور على ${name(p?.id)}`}</h2><p>${mine ? 'كلمة أو جملة قصيرة بتلمّح للكلمة السرّية. خلّيك ذكي، لا تكشفها!' : 'استنّى التلميح وركّز. في حدا عم يحاول يساير الجو.'}</p><p class="progress-note">التلميح ${state.clues.length + 1} من ${state.players.length} <span class="timer" data-timer></span></p>${mine ? `<form class="clue-form" id="clue-form"><label class="visually-hidden" for="clue-input">تلميحك</label><input id="clue-input" maxlength="100" placeholder="مثلاً: بشوفه كل يوم…" value="${esc(clueDraft)}" required autocomplete="off" dir="auto"><button class="primary" type="submit">أرسل تلميحي ${icon('arrow')}</button></form>` : ''}${isHost() ? '<button class="quiet full" id="skip-turn" data-action="skip" hidden>تجاوز هذا الدور</button>' : ''}${cluesList()}<div class="inline-secret">${secretToggle()}</div></div>`;
}
function secretToggle() { return showPrivate ? secretBox() : '<button class="quiet full" id="reveal-role">نسيت الكلمة؟ شوف دورك بسرّية</button>'; }
function discussionStage() {
  return `<div class="stage"><span class="result-symbol" aria-hidden="true">؟</span><h2>طيب… مين عم يمثّل؟</h2><p>راجعوا التلميحات واحكوا مع بعض. مين تلميحه غريب؟ ومين عم يلف ويدور؟</p>${cluesList()}<div class="phase-actions">${isHost() ? `<button class="primary full" data-action="open-vote">جاهزين؟ افتح التصويت ${icon('arrow')}</button>` : '<p class="progress-note">صاحب الغرفة بيفتح التصويت لما تخلصوا النقاش.</p>'}</div><div class="inline-secret">${secretToggle()}</div></div>`;
}
function voteStage() {
  return `<div class="stage"><h2>${state.me.vote ? 'وصل صوتك. خلّينا نشوف…' : 'مين المحتال برأيك؟'}</h2><p>${state.me.vote ? `صوّتّ على ${name(state.me.vote)}. الأصوات تبقى سرّية لحد إعلان النتيجة.` : 'اختار شخصاً واحداً. فكّر منيح، ما فيك تغيّر صوتك بعد التأكيد.'}</p><div class="vote-grid">${state.players.filter(p => p.id !== state.me.id).map(p => `<button class="vote-choice ${((state.me.vote || voteTarget) === p.id) ? 'selected' : ''}" data-vote="${p.id}" aria-pressed="${(state.me.vote || voteTarget) === p.id}" ${state.me.vote ? 'disabled' : ''}>${avatar(p.avatar)}<span dir="auto">${esc(p.name)}</span><span class="select-dot" aria-hidden="true"></span></button>`).join('')}</div>${!state.me.vote ? `<button class="primary full" id="submit-vote" ${voteTarget ? '' : 'disabled'}>تأكيد تصويتي ${icon('check')}</button>` : ''}<p class="progress-note"><strong>${state.voteCount}</strong> من ${state.players.length} صوّتوا <span class="timer" data-timer></span></p>${isHost() ? '<button class="outline full space-top" id="finish-vote" data-action="finish-vote" hidden>إنهاء التصويت بالأصوات الموجودة</button>' : ''}<details class="space-top"><summary>راجع التلميحات</summary>${cluesList()}</details></div>`;
}
function resultStage() {
  const r = state.result;
  const imposter = currentPlayer(r.imposterId);
  return `<div class="stage"><span class="result-symbol ${r.caught ? '' : 'escaped'}" aria-hidden="true">${r.caught ? '✳' : '!'}</span><h2>${r.caught ? 'مسكنا المحتال!' : 'المحتال فلّت منكم!'}</h2><p>${r.caught ? 'التلميحات كشفت السرّ. أصحاب الكلمة فازوا بهالجولة.' : r.tie ? 'الأصوات اتعادلت. المحتال فاز بهالجولة!' : 'شكّيتوا بالشخص الغلط. المحتال فاز بهالجولة!'}</p><div class="reveal-result"><span class="eyebrow center">المحتال كان…</span>${avatar(imposter?.avatar)}<h3 dir="auto">${name(r.imposterId)}${state.me.id === r.imposterId ? ' (أنت!)' : ''}</h3><div class="word-result"><span class="muted">والكلمة السرّية</span><b>${esc(r.word[1])}</b><span lang="de" dir="ltr" class="muted">${esc(r.word[0])}</span></div></div><div class="results-list">${state.players.map(p => `<div class="result-row">${avatar(p.avatar)}<strong dir="auto">${esc(p.name)}</strong>${p.id === r.imposterId ? '<span class="suspect-label">المحتال</span>' : ''}<span class="votes">${r.tally[p.id] || 0} أصوات</span></div>`).join('')}</div>${isHost() ? `<button class="primary full" data-action="start">جولة كمان؟ ${icon('arrow')}</button><button class="quiet full space-top" data-action="lobby">العودة لغرفة الانتظار</button>` : '<p class="muted">بانتظار صاحب الغرفة ليبدأ جولة جديدة.</p>'}</div>`;
}
function renderRoom() {
  if (!state) return;
  const focused = document.activeElement?.id;
  const selection = document.activeElement?.selectionStart;
  const phaseIndex = ['reveal', 'clues', 'discussion', 'vote', 'results'].indexOf(state.phase);
  const stages = { reveal: revealStage, clues: clueStage, discussion: discussionStage, vote: voteStage, results: resultStage };
  $('app').innerHTML = `<div class="room-heading"><div><div class="eyebrow">${state.phase === 'lobby' ? 'السهرة بلّشت' : `الجولة ${state.round}`}</div><h1>${phaseLabel()}<span class="brand-dot">.</span></h1><p>${state.phase === 'lobby' ? 'اجمعوا الشلّة… في واحد بينكم رح يصير المحتال.' : 'كل تلميح بيقرّبكم. أو بيضلّلكم.'}</p></div><div class="room-heading-actions"><button class="quiet" id="leave-room">${icon('exit')} مغادرة</button></div></div>${state.notice ? `<div class="notice" role="status">${esc(state.notice)}</div>` : ''}<div class="room-grid"><section class="room-main">${state.phase === 'lobby' ? lobby() : `<div class="panel"><div class="phase-top"><span class="phase-tag">${phaseLabel()}</span><div class="step-track" aria-label="المرحلة ${phaseIndex + 1} من 5">${Array.from({ length: 5 }, (_, i) => `<i class="${i <= phaseIndex ? 'done' : ''}"></i>`).join('')}</div></div>${stages[state.phase]()}</div>`}<p class="form-error" id="room-error" role="alert">${esc(errorText)}</p>${isHost() && !['lobby', 'results'].includes(state.phase) ? '<button id="cancel-round" class="quiet full space-top">إلغاء الجولة والعودة للانتظار</button>' : ''}</section><aside class="room-side">${invitePanel()}${state.phase !== 'lobby' ? rosterPanel() : ''}${rulesPanel()}</aside></div>`;
  bindRoom(); updateTimer();
  if (focused && $(focused)) { $(focused).focus({ preventScroll: true }); if (typeof selection === 'number' && $(focused).setSelectionRange) $(focused).setSelectionRange(selection, selection); }
}
async function act(action, extra = {}) {
  if (busy || !session) return null;
  busy = true; errorText = '';
  document.querySelectorAll('button[data-action],#submit-vote,#ready,#reveal-role,#clue-form button').forEach(b => { b.disabled = true; });
  try {
    const result = await request(`/api/rooms/${session.code}/action`, { action, ...extra });
    if (action === 'leave') { resetSession(); return result; }
    if (action === 'role') { secret = document.hidden ? null : result; showPrivate = !document.hidden; hasSeenRole = !document.hidden; }
    if (action === 'clue') clueDraft = '';
    if (action === 'start' || action === 'lobby') { secret = null; showPrivate = false; voteTarget = null; hasSeenRole = false; }
    latestSignature = ''; await poll(); return result;
  } catch (error) {
    errorText = error.message;
    if (error.network) toast('الاتصال غير مستقر. تحقق من حالة الجولة قبل المحاولة مجدداً.');
    if (error.status === 401 || error.status === 404) resetSession(error.message);
    return null;
  } finally { busy = false; if (state) renderRoom(); }
}
function confirmAction(title, copy, action) {
  $('confirm-title').textContent = title; $('confirm-copy').textContent = copy;
  $('confirm-dialog').showModal();
  $('confirm-no').onclick = () => $('confirm-dialog').close();
  $('confirm-yes').onclick = () => { $('confirm-dialog').close(); action(); };
}
async function copyLink() {
  const link = `${location.origin}/?room=${state.code}`;
  try { await navigator.clipboard.writeText(link); toast('تم نسخ الرابط. ابعته للشلّة!'); }
  catch {
    try { if (navigator.share) await navigator.share({ title: 'مين المحتال؟', text: 'تعال نلعب! رمز الغرفة: ' + state.code, url: link }); else throw 0; }
    catch { toast(`رمز الغرفة: ${state.code} — الرابط ظاهر في شريط العنوان.`); }
  }
}
function bindRoom() {
  $('copy-link').onclick = copyLink;
  if ($('invite-seat')) $('invite-seat').onclick = copyLink;
  $('leave-room').onclick = () => confirmAction('بدك تغادر الغرفة؟', ['lobby', 'results'].includes(state.phase) ? 'يمكنك الدخول مجدداً إذا لم تبدأ الجولة التالية.' : 'مغادرتك ستلغي الجولة الحالية للجميع.', () => act('leave'));
  document.querySelectorAll('[data-action]').forEach(b => b.onclick = () => act(b.dataset.action));
  document.querySelectorAll('[data-kick]').forEach(b => b.onclick = () => confirmAction('إزالة لاعب؟', 'سيحتاج اللاعب إلى الدخول من جديد للمشاركة.', () => act('kick', { target: b.dataset.kick })));
  if ($('cancel-round')) $('cancel-round').onclick = () => confirmAction('إلغاء الجولة؟', 'ستنتهي الجولة الحالية ويعود الجميع إلى غرفة الانتظار.', () => act('lobby'));
  if ($('reveal-role')) $('reveal-role').onclick = () => act('role');
  if ($('hide-role')) $('hide-role').onclick = () => { secret = null; showPrivate = false; renderRoom(); };
  if ($('ready')) $('ready').onclick = () => act('ready');
  if ($('clue-input')) $('clue-input').oninput = e => { clueDraft = e.target.value; };
  if ($('clue-form')) $('clue-form').onsubmit = e => { e.preventDefault(); act('clue', { text: $('clue-input').value }); };
  document.querySelectorAll('[data-vote]').forEach(b => b.onclick = () => { voteTarget = b.dataset.vote; renderRoom(); });
  if ($('submit-vote')) $('submit-vote').onclick = () => confirmAction('تثبيت صوتك؟', `تصوّت على ${currentPlayer(voteTarget)?.name || ''}. لا يمكنك تغيير الصوت بعد التأكيد.`, () => act('vote', { target: voteTarget }));
}
function updateTimer() {
  if (!state?.deadline) return;
  const remaining = Math.max(0, Math.ceil((state.deadline - (Date.now() + serverOffset)) / 1000));
  document.querySelectorAll('[data-timer]').forEach(el => { el.textContent = remaining ? `${remaining} ثانية` : 'انتهت المهلة'; });
  if ($('skip-turn')) $('skip-turn').hidden = remaining > 0;
  if ($('finish-vote')) $('finish-vote').hidden = remaining > 0;
}
setInterval(updateTimer, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { secret = null; showPrivate = false; if (state) renderRoom(); }
  else if (session) poll();
});
window.addEventListener('online', () => { if (session) poll(); });
if (session) { renderLoading(); poll(); } else home();
