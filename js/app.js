import { store, isDemo } from './store.js';
import { config } from './config.js';
import { db } from './db.js';
import { videoLesson, testLesson, materialLesson } from './lesson.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const mins = (t) => Math.max(1, Math.round(t / 60)) + ' минут';
const el = { body: $('#body'), nav: $('#nav'), page: $('#page'), home: $('#home'), sheet: $('#sheet'), toast: $('#toast'), account: $('#account') };
let data = null;

const GOOGLE = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.7 7.2l7.7 6C44.4 38 47 31.8 47 24.6z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-8-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z"/></svg>';
const icon = (d) => `<svg class="ic" aria-hidden="true" viewBox="0 0 24 24">${d}</svg>`;
const I = {
  video: icon('<circle cx="12" cy="12" r="9.500"/><path d="M10 8l6 4-6 4z" fill="currentColor"/>'),
  doc: icon('<path d="M6 3h9l4 4v14H6zM9 11h7M9 15h7"/>'),
  test: icon('<path d="M4 6l2 2 3-4M12 6h8M4 14l2 2 3-4M12 14h8M12 20h8"/>'),
  list: icon('<path d="M4 6h16M4 12h16M4 18h16"/>'),
  ok: icon('<path d="M4 13l5 5L20 6"/>'), back: icon('<path d="M15 4l-8 8 8 8"/>'), go: icon('<path d="M9 5l7 7-7 7"/>'), lock: icon('<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>'),
  chat: icon('<path d="M4 5h16v11H10l-5 4v-4H4z"/>'),
  play: '<svg class="pl" aria-hidden="true" viewBox="0 0 16 18"><path d="M1,1L15,9L1,17Z" fill="currentColor"/></svg>',
};

const status = () => (!data.user ? 'guest' : !data.open ? 'locked' : data.progress.size ? 'active' : 'opened');
const prog = (t) => data.progress.get(t.number);
const part = (t) => { const p = prog(t); return !p ? 0 : p.done ? 1 : Math.min(1, p.seconds / (t.seconds || 1)); };
// Қазіргі тақырып: басталып, бітпегені, болмаса бітпегендердің біріншісі.
function current() {
  let last = null;
  for (const [n, p] of data.progress) if (!p.done) { const t = data.topics.find((x) => x.number === n); if (t && unlocked(t)) last = t; }
  return last || data.topics.find((t) => !prog(t)?.done) || data.topics[data.topics.length - 1];
}
// Сабақтар ретімен ашылады: алдыңғысы бітсе ғана келесісі ашық.
function unlocked(t) { const i = data.topics.indexOf(t); if (isDemo && new URLSearchParams(location.search).has('preview')) return true; if (!data.open) return i === 0; return i === 0 || !!prog(t)?.done || !!prog(data.topics[i - 1])?.done; }
const finished = () => data.topics.filter((t) => prog(t)?.done).length;

const inApp = () => /Instagram|FBAN|FBAV|TikTok|musical_ly|BytedanceWebview|Telegram|; wv\)/i.test(navigator.userAgent);
const meter = (v) => `<div class="meter" role="img" aria-label="${Math.round(v * 100)} пайыз"><i style="width:${v * 100}%"></i></div>`;
const step = (n, title, text, ok, now) => `<li class="${ok ? 'ok' : now ? 'now' : ''}"><b>${ok ? I.ok : n}</b><span><strong>${title}</strong>${text ? `<small>${text}</small>` : ''}</span></li>`;
// Постер: видеодан алынған кадр, ол жоқ болса нөмірі мен өз түсі.
const TONES = [['#5E5CE6', '#0A2A8C', '#BF5AF2'], ['#0A84FF', '#053B7A', '#64D2FF'], ['#12897B', '#063D45', '#5AC8B0'], ['#C2410C', '#5B1509', '#FF9F0A'], ['#B4235A', '#4A0B33', '#FF6482'], ['#2F7D32', '#0C3B24', '#9BD35A'], ['#8944AB', '#34104F', '#FF6FB1'], ['#0E6BA8', '#0A1F44', '#34C7D9'], ['#A3541A', '#3D1A0A', '#F2B84B'], ['#3A4A66', '#10182B', '#8FA8D6']];
const tone = (t) => { const c = TONES[(t.number * 3) % TONES.length], n = t.number; return `--a:${c[0]};--b:${c[1]};--c:${c[2]};--x:${15 + (n * 37) % 75}%;--y:${(n * 53) % 60}%;--x2:${(n * 29) % 100}%`; };
const shots = new Map();
const frame = (t) => {
  if (!t.cover) return '';
  if (shots.get(t.number)?.blob !== t.cover) shots.set(t.number, { blob: t.cover, url: URL.createObjectURL(t.cover) });
  return `<img src="${shots.get(t.number).url}" alt="">`;
};
const art = (t) => `<span class="art" style="${tone(t)}">${frame(t)}<b>${t.number}</b></span>`;
const score = (n) => localStorage.getItem('sapar-score-tests' + n);
const tested = (n) => { const m = (score(n) || '').split(' / '); return m.length === 2 && +m[1] ? +m[0] / +m[1] : null; };
const readPart = (n) => Math.min(1, (+localStorage.getItem('sapar-read-' + n) || 0) / .95);
function poster(t) {
  const p = prog(t), open = data.user && data.open, shut = open && !unlocked(t), now = open && t === current();
  const say = !open ? mins(t.seconds) : shut ? 'Жабық' : p?.done ? 'Көрілді' : p ? `${mins(Math.max(0, t.seconds - p.seconds))} қалды` : mins(t.seconds);
  const k = tested(t.number), inner = `${art(t)}${shut ? `<i class="lk">${I.lock}</i>` : `<i class="pb">${I.play}</i>`}${open && p && !p.done ? `<i class="pbar"><i style="width:${part(t) * 100}%"></i></i>` : ''}<span class="ct"><strong>${esc(t.title)}</strong><small>${p?.done && open ? I.ok : ''}${say}${open && k != null ? `<u>Тест ${esc(score(t.number))}</u>` : ''}</small></span>`;
  const kind = p?.done ? 'done' : 'left';
  return `<li data-find="${t.number} ${esc(t.title.toLowerCase())}" data-kind="${kind}" class="poster ${open ? kind : ''} ${shut ? 'shut' : now ? 'now' : ''}">${shut ? `<button data-act="shut" data-n="${t.number}">${inner}</button>` : open ? `<a href="#/lesson/${t.number}/video">${inner}</a>` : `<div>${inner}</div>`}</li>`;
}
const shelf = (title, ts, all) => ts.length ? `<section class="sec"><div class="sh"><h2>${title}</h2>${all ? `<a href="#/topics">Барлығы</a>` : ''}</div><ol class="shelf">${ts.map(poster).join('')}</ol></section>` : '';
function rings(v, t, m) {
  const one = (r, x, c) => { const len = 2 * Math.PI * r; return `<circle r="${r}" stroke="${c}" opacity=".22"/>${x > 0 ? `<circle r="${r}" stroke="${c}" stroke-linecap="round" stroke-dasharray="${Math.max(.5, len * Math.min(1, x))} ${len}" transform="rotate(-90)"/>` : ''}`; };
  return `<svg class="rings" viewBox="-110 -110 220 220" aria-hidden="true">${one(96, v, '#FF375F')}${one(72, t, '#A4F23A')}${one(48, m, '#40E0F0')}</svg>`;
}
const signin = () => inApp() ? `<p>Google бұл терезеден кіргізбейді. Сайтты телефонның өз браузерінде аш.</p><button class="gold" data-act="browser">Браузерде ашу</button>` : `<button class="white" data-act="signin">${GOOGLE}<span>Google арқылы кіру</span></button>`;
// Курсы ашылмаған (немесе кірмеген) оқушының басты беті: сол жақта мәзір, ортада ашық сабақ пен бағдарлама, оң жақта толық курс пен сынақ тесті
const ERAS = ['Ежелгі дүние', 'Орта ғасырлар', 'Жаңа заман', 'Қазіргі заман'];
const L = {
  book: icon('<path d="M3 5.5C5.5 4.5 9 4.5 12 6.500c3-2 6.500-2 9-1V19c-2.500-1-6-1-9 1-3-2-6.500-2-9-1zM12 6.500V20"/>'),
  home: icon('<path d="M4 10.500L12 4l8 6.500V20h-5.500v-6h-5v6H4z"/>'),
  play: icon('<rect x="3.500" y="4.500" width="17" height="15" rx="2.500"/><path d="M10 9l5 3-5 3z"/>'),
  check: icon('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.500l3 3 5-6"/>'),
  help: icon('<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.300-1 .900-1 1.600V14M12 17.200v.1"/>'),
  user: icon('<circle cx="12" cy="8.500" r="3.800"/><path d="M4.500 20c1.200-3.600 4-5.300 7.500-5.300s6.300 1.700 7.500 5.300"/>'),
  sheet: icon('<rect x="4" y="3.500" width="16" height="17" rx="2.500"/><path d="M7.500 9l1.500 1.500L11.500 8M13.500 9.500H17M7.500 15l1.500 1.500 2.500-2.500M13.500 15.500H17"/>'),
};
function landing(st) {
  const go = st === 'guest' ? 'signin' : 'write', t1 = data.topics[0];
  // Кірген оқушыға алғашқы сабақ пен сынақ тесті тегін; кірмеген адам алдымен Google арқылы кіреді
  const free = (href, text, cls, inner) => st === 'guest' ? `<button class="${cls}" data-act="signin"${text ? ` aria-label="${text}"` : ''}>${inner}</button>` : t1 || href === '#/trial' ? `<a class="${cls}" href="${href}"${text ? ` aria-label="${text}"` : ''}>${inner}</a>` : `<button class="${cls}" data-act="soon"${text ? ` aria-label="${text}"` : ''}>${inner}</button>`;
  const first = t1 ? `#/lesson/${t1.number}/video` : '';
  const row = (name, i) => `<li data-open="${!i}">${i ? `<button data-act="${go}">` : free(first, '', 'erow', '')}<img src="images/eras/${i + 1}.jpg" alt="" loading="lazy"><span class="en"><strong>${name}</strong>${i ? '' : '<small>1 ашық сабақ</small>'}</span>${i ? `<span class="chip shut">${I.lock}Құлыпталған</span>` : `<span class="chip on">${I.play}Ашық</span>`}<span class="go">${I.go}</span>${i || st === 'guest' || !t1 ? '</button>' : '</a>'}</li>`;
  el.body.innerHTML = `<div class="lob">
  <aside class="lside"><a class="lbrand" href="#/">${L.book}<span>Самандармен<br>тарих</span></a>
    <nav class="lnav" aria-label="Бөлімдер"><a href="#/" aria-current="page">${L.home}Басты бет</a><button data-act="jump" data-to="lprog">${L.play}Сабақтар</button><button data-act="jump" data-to="ltest">${L.check}Тесттер</button></nav>
    <a class="lhelp" href="https://wa.me/${config.teacherPhone}" target="_blank" rel="noopener">${L.help}Көмек</a></aside>
  <div class="lmain">
    <header class="ltop"><a class="lbrand sm" href="#/">${L.book}<span>Самандармен тарих</span></a><p class="crumb">Оқу кабинеті <i>/</i> <b>Басты бет</b></p>
      ${data.user ? `<button class="lme" data-act="account" aria-label="Аккаунт">${L.user}</button>` : `<button class="lin" data-act="signin">Кіру</button>`}</header>
    <div class="lhead"><h1>Дүниежүзі тарихы</h1><p>ҰБТ-ға дайындық курсы <i>·</i> Автор — Самандар Ашурбеков</p></div>
    <div class="lgrid">
      <section class="lc lopen"><h2>Ашық сабақ</h2><div class="lo">${free(first, 'Сабақты бастау', 'lthumb', `<img src="images/cover/2-m.jpg" alt=""><i>${I.play}</i>`)}
        <div class="lot"><h3>${esc(t1?.title || 'Алғашқы сабақ')}</h3><p class="lkind">${L.play}Видеосабақ</p>${free(first, '', 'lbtn', `${I.play}<span>${st === 'guest' ? 'Кіріп, тегін көру' : 'Сабақты бастау'}</span>`)}</div></div></section>
      <section class="lc lprog" id="lprog"><h2>Курс бағдарламасы</h2><div class="lseg" role="group" aria-label="Сүзгі"><button data-act="lseg" data-k="all" aria-pressed="true">Барлығы</button><button data-act="lseg" data-k="open" aria-pressed="false">Ашық сабақтар</button></div>
        <ul class="eras">${ERAS.map(row).join('')}</ul></section>
      <section class="lfull"><span class="lic">${I.lock}</span><h2>Толық курс</h2><p>Барлық сабақтар мен тесттерге қол жеткіз.</p><button class="lgold" data-act="${go}">Курсқа жазылу</button></section>
      <section class="lc ltest" id="ltest"><div class="lth"><span class="lic2">${L.sheet}</span><div><h2>Сынақ тесті</h2><p>Бастапқы деңгейіңді анықта.</p></div></div>${free('#/trial', '', 'lout', 'Тест тапсыру')}</section>
    </div></div></div>`;
}
function homePage() {
  const st = status();
  if (st === 'guest' || st === 'locked') return landing(st);
  if (!data.topics.length) { el.body.innerHTML = '<div class="land"><h1 class="huge">Курс ашық</h1><p>Сабақтар жақында қосылады.</p></div>'; return; }
  const t = current(), p = prog(t), all = data.topics, n = all.length, d = finished(), k = all.indexOf(t);
  const tn = all.filter((x) => tested(x.number) != null).length, rn = all.filter((x) => readPart(x.number) >= 1).length;
  const weak = all.filter((x) => { const q = tested(x.number); return q != null && q < .8; }).sort((a, b) => tested(a.number) - tested(b.number)).slice(0, 3);
  const r = readPart(t.number), sc = score(t.number);
  const st3 = (kind, ic, name, note, v) => `<a class="st" href="#/lesson/${t.number}/${kind}"><i class="si ${v >= 1 ? 'full' : ''}">${v >= 1 ? I.ok : ic}</i><span><strong>${name}</strong><small>${note}</small></span>${I.go}<em style="width:${Math.min(1, v) * 100}%"></em></a>`;
  el.body.innerHTML = `<div class="dash">
  <section class="stagebox"><a class="cine" href="#/lesson/${t.number}/video" tabindex="-1" aria-hidden="true">${art(t)}</a><div class="cinet"><p>${st === 'opened' ? 'Курс саған ашылды. Осыдан баста' : p ? 'Осы жерде тоқтадың' : 'Келесі сабақ'}</p><h1>${esc(t.title)}</h1><p>${t.number}-тақырып${p ? `, ${mins(Math.max(0, t.seconds - p.seconds))} қалды` : `, ${mins(t.seconds)}`}</p>${p ? meter(part(t)) : ''}<div class="acts"><a class="white" href="#/lesson/${t.number}/video">${I.play}<span>${p?.done ? 'Қайта көру' : p ? `Жалғастыру, ${fmt(p.seconds)}` : 'Видеоны бастау'}</span></a><a class="glass" href="#/lesson/${t.number}/test">${I.test}<span>Тест</span></a><a class="glass" href="#/lesson/${t.number}/material">${I.doc}<span>Материал</span></a></div></div></section>
  <section class="fit"><h2>Курстағы жолың</h2>${rings(d / n, tn / n, rn / n)}<ul><li style="color:#FF6482"><b>${d}<small>/${n}</small></b>Видео</li><li style="color:#A4F23A"><b>${tn}<small>/${n}</small></b>Тест</li><li style="color:#40E0F0"><b>${rn}<small>/${n}</small></b>Материал</li></ul></section>
  </div>
  <section class="sec"><div class="sh"><h2>Осы сабақтың жолы</h2></div><div class="st3">${st3('video', I.video, 'Видеосабақ', p?.done ? 'Көрілді' : p ? `${fmt(p.seconds)} / ${fmt(t.seconds)}` : mins(t.seconds), p?.done ? 1 : part(t))}${st3('test', I.test, 'Тақырыптық тест', sc ? `Соңғы нәтижең ${esc(sc)}` : 'Әлі тапсырмадың', sc ? 1 : 0)}${st3('material', I.doc, 'Материал', r >= 1 ? 'Оқылды' : r > 0 ? `${Math.round(r * 100)}% оқыдың` : 'Сабақтың жазбасы', r)}</div></section>
  ${shelf('Келесі сабақтар', all.slice(k, k + 12), true)}
  <div class="bento two"><a class="b b-var" href="#/variants"><div><h3>ДЖТ нұсқалары</h3><p>Толық нұсқаны тапсырып, қай тақырыпты қайталау керегін көр.</p></div><span class="more">Нұсқаларды ашу</span></a>
  <article class="b b-weak"><h3>Қайталайтын тақырыптар</h3>${weak.length ? `<ul>${weak.map((x) => `<li><a href="#/lesson/${x.number}/video">${art(x)}<span><strong>${esc(x.title)}</strong><small>Тест ${esc(score(x.number))}</small></span>${I.go}</a></li>`).join('')}</ul>` : '<p>Тесттен 80 пайыздан аз жинасаң, сол тақырып осы жерге шығады.</p>'}</article></div>
  ${shelf('Өткен сабақтар', all.filter((x) => prog(x)?.done && x !== t).slice(-12).reverse())}`;
}
function topicsPage() {
  const locked = !data.open, groups = [];
  for (let i = 0; i < data.topics.length; i += 10) groups.push(data.topics.slice(i, i + 10));
  const name = (g) => g.length > 1 ? `${g[0].number}–${g[g.length - 1].number}` : `${g[0].number}`;
  el.page.innerHTML = `<div class="scroll" id="sc"><div class="wrap"><div class="ph"><h1>${locked ? 'Бағдарлама' : 'Тақырыптар'}</h1>${locked ? '<button class="gold" data-act="write">Мұғалімге жазу</button>' : `<span>${finished()} / ${data.topics.length} бітті</span>`}</div>
  <div class="find"><input id="find" type="search" placeholder="Нөмірі немесе аты" aria-label="Тақырып іздеу" autocomplete="off">${locked ? '' : `<div class="seg">${[['all', 'Барлығы'], ['left', 'Көрілмеген'], ['done', 'Көрілген']].map(([k, x], i) => `<button data-act="seg" data-k="${k}" aria-pressed="${!i}">${x}</button>`).join('')}</div>`}</div>
  ${groups.map((g) => `<section class="grp"><h2>${name(g)}</h2><ol class="grid">${g.map(poster).join('')}</ol></section>`).join('')}<p id="none" hidden>Ондай тақырып табылмады.</p></div></div>`;
  $('#find').addEventListener('input', sift);
  el.page.querySelector('.now')?.scrollIntoView({ block: 'center' });
}
function sift() {
  const q = $('#find').value.trim().toLowerCase(), kind = el.page.querySelector('.seg [aria-pressed=true]')?.dataset.k || 'all'; let n = 0;
  el.page.querySelectorAll('.grp').forEach((g) => { let k = 0; g.querySelectorAll('.poster').forEach((li) => { const hit = (kind === 'all' || li.dataset.kind === kind) && (/^\d+$/.test(q) ? li.dataset.find.split(' ')[0].startsWith(q) : li.dataset.find.includes(q)); li.hidden = !hit; k += hit; }); g.hidden = !k; n += k; });
  $('#none').hidden = n > 0; $('#sc').scrollTop = 0;
}
function lessonPage(t, kind) {
  const tab = (k, ic, name) => `<a href="#/lesson/${t.number}/${k}" ${kind === k ? 'aria-current="page"' : ''}>${ic}${name}</a>`;
  el.page.innerHTML = `<div class="lesson k-${kind}" style="${tone(t)}"><div class="main"><div class="head"><a class="back" href="#/topics" aria-label="Тақырыптарға қайту">${I.back}</a><h1>${t.number}-тақырып</h1><div class="tabs">${tab('video', I.video, 'Видео')}${tab('test', I.test, 'Тест')}${tab('material', I.doc, 'Материал')}</div></div><div class="scroll"><p>Жүктеліп жатыр…</p></div></div>
  <aside class="plist"><h2>Сабақтар</h2><ol></ol></aside></div>`;
  playlist(t);
}
function playlist(t) {
  const ol = el.page.querySelector('.plist ol'); if (!ol) return;
  ol.innerHTML = data.topics.map((x) => { const shut = !unlocked(x), p = prog(x), inner = `${art(x)}<span><strong>${esc(x.title)}</strong><small>${shut ? 'Жабық' : p?.done ? 'Көрілді' : mins(x.seconds)}</small></span>${shut ? I.lock : p?.done ? I.ok : ''}`; return `<li class="${x === t ? 'now' : shut ? 'shut' : p?.done ? 'ok' : ''}">${shut ? `<button data-act="shut" data-n="${x.number}">${inner}</button>` : `<a href="#/lesson/${x.number}/video" ${x === t ? 'aria-current="true"' : ''}>${inner}</a>`}</li>`; }).join('');
  const now = ol.querySelector('.now'); ol.scrollTop = now.offsetTop - 160;
}
function soonPage(back, title, text) {
  el.page.innerHTML = `<div class="head one">${back ? `<a class="back" href="${back}" aria-label="Артқа">${I.back}</a>` : ''}<h1>${esc(title)}</h1></div><div class="scroll"><p>${esc(text)}</p></div>`;
}

let visit = 0, leave = null;
const opens = (n) => { const t = data.topics.find((x) => x.number === n); return !!t && unlocked(t); };
async function variantsPage(id, my) {
  soonPage(id ? '#/variants' : '', 'ДЖТ нұсқалары', 'Жүктеліп жатыр…');
  const box = el.page.querySelector('.scroll'), alive = () => my === visit;
  try {
    if (id) { const v = await db.get('variants', id); if (!alive()) return; if (v) el.page.querySelector('h1').textContent = v.title; return await testLesson(box, { store: 'variants', id, canOpen: opens }, alive); }
    const list = (await db.all('variants')).filter((v) => v.questions.length);
    if (!alive()) return;
    box.innerHTML = list.length ? `<ul class="vars">${list.map((v) => { const sc = localStorage.getItem('sapar-score-variants' + v.number); return `<li><a href="#/variants/${v.number}" style="${tone(v)}"><strong>${esc(v.title)}</strong><span>${v.questions.length} сұрақ</span><em>${sc ? 'Соңғы нәтижең: ' + esc(sc) : 'Әлі тапсырмадың'}</em><b>${sc ? 'Қайта тапсыру' : 'Бастау'}</b></a></li>`; }).join('')}</ul>` : '<p>Нұсқалар әлі қосылмаған. Қосылғанда осы жерден көресің.</p>';
  } catch (e) { console.error(e); if (alive()) box.textContent = 'Ашылмады. Бетті жаңартып көр.'; }
}
// Сынақ тесті: бірінші ДЖТ нұсқасы, курсқа жазылмаған оқушыға да тегін
async function trialPage(my) {
  soonPage('#/', 'Сынақ тесті', 'Жүктеліп жатыр…');
  const box = el.page.querySelector('.scroll'), alive = () => my === visit;
  try {
    const v = (await db.all('variants')).filter((x) => x.questions.length).sort((a, b) => a.number - b.number)[0];
    if (!alive()) return;
    if (!v) { box.innerHTML = '<p>Сынақ тесті жақында қосылады.</p>'; return; }
    await testLesson(box, { store: 'variants', id: v.number, canOpen: opens }, alive);
  } catch (e) { console.error(e); if (alive()) box.textContent = 'Ашылмады. Бетті жаңартып көр.'; }
}
function route() {
  if (!data) return;
  visit++; leave?.(); leave = null;
  const [name, num, kind, sec] = location.hash.replace(/^#\/?/, '').split('/'), open = data.user && data.open;
  const t = data.topics.find((x) => x.number === +num);
  let tab = 'home';
  if (name === 'topics' && data.user) tab = 'topics';
  if (open && name === 'variants') tab = 'variants';
  if (open && t && !unlocked(t) && (name === 'topic' || name === 'lesson')) { location.replace('#/topics'); return; }
  if (open && t && name === 'topic') { location.replace(`#/lesson/${t.number}/video`); return; }
  if (open && t && name === 'lesson') tab = 'lesson';
  if (data.user && !open && t && t === data.topics[0] && name === 'lesson') tab = 'lesson';
  if (!open && (name === 'lesson' || name === 'topic') && tab !== 'lesson') { location.replace('#/'); return; }
  if (data.user && name === 'trial') tab = 'trial';
  el.home.hidden = tab !== 'home'; el.page.hidden = tab === 'home'; el.nav.hidden = !open;
  document.body.dataset.tab = tab; document.body.classList.toggle('lobby', tab === 'home' && ['guest', 'locked'].includes(status())); document.body.classList.toggle('inapp', !!open); document.body.classList.toggle('cinema', tab === 'lesson' && !['material', 'test'].includes(kind)); $('#help').href = 'https://wa.me/' + config.teacherPhone; document.body.classList.toggle('taking', (tab === 'variants' && !!num) || tab === 'trial');
  const on = tab === 'lesson' ? 'topics' : tab;
  el.nav.querySelectorAll('a').forEach((a) => (a.dataset.tab === on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  el.account.hidden = !data.user;
  if (data.user) el.account.textContent = (data.user.name || data.user.email)[0].toUpperCase();
  if (tab === 'home') { homePage(); el.home.scrollTop = 0; }
  if (tab === 'topics') topicsPage();
  if (tab === 'variants') variantsPage(num ? +num : 0, visit);
  if (tab === 'trial') trialPage(visit);
  if (tab === 'lesson') {
    const n = t.number; lessonPage(t, ['material', 'test'].includes(kind) ? kind : 'video');
    const box = el.page.querySelector('.scroll'), my = visit, alive = () => my === visit, bad = (e) => { console.error(e); if (alive()) box.textContent = 'Ашылмады. Бетті жаңартып көр.'; };
    if (!['material', 'test'].includes(kind)) videoLesson(box, t, data.user.email, prog(t), (p) => { const was = prog(t)?.done; p.done ||= !!was; data.progress.set(n, p); store.save?.(n, p); if (p.done && !was && data.open) { const next = data.topics[data.topics.indexOf(t) + 1]; if (next) toast(`${next.number}-тақырып ашылды.`); if (alive()) playlist(t); } }, alive, sec === undefined || !(+sec >= 0) ? null : +sec).then((f) => { if (f) alive() ? (leave = f) : f(); }, bad);
    if (kind === 'material') materialLesson(box, t, data.user.email, alive).then((f) => { if (f) alive() ? (leave = f) : f(); }).catch(bad);
    if (kind === 'test') testLesson(box, { store: 'tests', id: n, lesson: n, canOpen: opens }, alive).catch(bad);
  }
}
const still = matchMedia('(prefers-reduced-motion: reduce)');
addEventListener('hashchange', () => { if (document.startViewTransition && !still.matches && !document.hidden) document.startViewTransition(route); else route(); });

let before = null;
function sheet(html) { before = document.activeElement; el.sheet.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; el.sheet.hidden = false; el.sheet.querySelector('button,a')?.focus({ preventScroll: true }); }
function closeSheet() { el.sheet.hidden = true; el.sheet.innerHTML = ''; before?.focus?.({ preventScroll: true }); }
let toastTimer;
// Поштамен кіру: 1) пошта → код жіберу, 2) код → кіру
const mail = { to: '', at: 0 };
const mailErr = (e) => /rate|seconds|too many/i.test(e?.message || '') ? 'Көп сұрау болды. Бір минуттан кейін қайта көр.' : /invalid|expired|token/i.test(e?.message || '') ? 'Код қате немесе ескірген. Қайта тексер.' : 'Болмады. Интернетті тексеріп, қайта көр.';
function codeStep() {
  sheet(`<h2>Поштаңды тексер</h2><p><b>${esc(mail.to)}</b> поштасына код жібердік. Хат келмесе, «Спам» бумасын қара.</p>
    <form id="codein" class="mailin" novalidate><label for="code">Хаттағы код</label><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="••••••"><button class="gold">Кіру</button></form>
    <button class="link" data-act="resend">Кодты қайта жіберу</button><button class="link" data-act="signin">Басқа поштамен кіру</button>`);
  el.sheet.querySelector('#code').focus();
}
document.addEventListener('submit', async (e) => {
  const f = e.target; if (f.id !== 'mailin' && f.id !== 'codein') return;
  e.preventDefault(); const btn = f.querySelector('button');
  if (f.id === 'mailin') {
    const to = f.querySelector('#em').value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return toast('Поштаны толық жаз: мысалы, aidana@icloud.com');
    if (to === mail.to && Date.now() - mail.at < 60000) return codeStep();
    btn.disabled = true;
    try { await store.sendCode(to); mail.to = to; mail.at = Date.now(); codeStep(); } catch (err) { console.error(err); toast(mailErr(err)); btn.disabled = false; }
    return;
  }
  const code = f.querySelector('#code').value.replace(/\D/g, '');
  if (code.length < 6) return toast('Хаттағы кодты толық жаз.');
  btn.disabled = true;
  try { await store.verifyCode(mail.to, code); closeSheet(); toast('Кірдің!'); } catch (err) { console.error(err); toast(mailErr(err)); btn.disabled = false; }
});
function toast(text) { el.toast.textContent = text; el.toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.toast.hidden = true; }, 3200); }
const act = {
  // Кіру: Google немесе кез келген пошта (кодпен). Үлгі режимінде бірден кіреді.
  async signin(b) {
    if (isDemo) { b.disabled = true; try { if (await store.signIn()) await refresh(); } catch { toast('Кіру аяқталмады. Қайта басып көр.'); } b.disabled = false; return; }
    sheet(`<h2>Кіру</h2><p>Курсқа өз аккаунтыңмен кір.</p>${inApp() ? `<p>Google бұл терезеден кіргізбейді. Поштамен кір немесе сайтты браузерде аш.</p><button class="link" data-act="browser">Браузерде ашу</button>` : `<button class="white line" data-act="google">${GOOGLE}<span>Google арқылы кіру</span></button>`}
      <div class="or"><span>немесе пошта арқылы</span></div>
      <form id="mailin" class="mailin" novalidate><label for="em">iCloud, Mail.ru, Yandex немесе басқа пошта</label><input id="em" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="example@icloud.com" value="${esc(mail.to)}"><button class="gold">Кодты алу</button></form>
      <button class="link" data-act="close">Жабу</button>`);
  },
  async google(b) { b.disabled = true; try { await store.signIn(); } catch { toast('Кіру аяқталмады. Қайта басып көр.'); b.disabled = false; } },
  async resend(b) {
    const wait = Math.ceil((mail.at + 60000 - Date.now()) / 1000);
    if (wait > 0) return toast(`Жаңа кодты ${wait} секундтан кейін сұрай аласың.`);
    b.disabled = true; try { await store.sendCode(mail.to); mail.at = Date.now(); toast('Жаңа код жіберілді.'); } catch (e) { toast(mailErr(e)); } b.disabled = false;
  },
  write() {
    const text = `Сәлеметсіз бе! Мен тарих курсына жазылғым келеді. Менің поштам: ${data.user.email}`;
    sheet(`<h2>Хабар дайын тұр</h2><div class="msg">${esc(text)}</div><p>Ештеңе терудің керегі жоқ, тек жібер.</p><a class="gold" data-act="sent" target="_blank" rel="noopener" href="https://wa.me/${esc(config.teacherPhone)}?text=${encodeURIComponent(text)}">WhatsApp-та жіберу</a><button class="link" data-act="close">Артқа</button>`);
  },
  soon() { toast('Алғашқы сабақ жақында қосылады.'); },
  jump(b) { document.getElementById(b.dataset.to)?.scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'start' }); },
  lseg(b) { b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); el.body.querySelectorAll('.eras li').forEach((li) => { li.hidden = b.dataset.k === 'open' && li.dataset.open !== 'true'; }); },
  sent() { closeSheet(); toast('Мұғалім курсты ашқанда, бұл бет өзі жаңарады.'); },
  account() {
    sheet(`<h2>Сенің аккаунтың</h2><p>${esc(data.user.email)}</p><button class="link" data-act="signout">Аккаунттан шығу</button><button class="link" data-act="close">Жабу</button>${isDemo ? `<div class="demo"><p>Үлгі режимі. Күйді ауыстырып көр:</p>${[['locked', 'Курс жабық'], ['opened', 'Курс жаңа ғана ашылды'], ['active', 'Оқып жүр']].map(([k, n]) => `<button class="link" data-act="demo" data-k="${k}">${n}</button>`).join('')}</div>` : ''}`);
  },
  async demo(b) { localStorage.setItem('sapar-demo', b.dataset.k); closeSheet(); await refresh(); },
  async signout() { closeSheet(); await store.signOut(); await refresh(); },
  close: closeSheet,
  async browser() {
    if (/Android/i.test(navigator.userAgent)) { location.href = `intent://${location.host}${location.pathname}#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;end`; return; }
    try { await navigator.clipboard.writeText(location.href); toast('Сілтеме көшірілді. Safari-ді ашып, сонда қой.'); } catch { toast('Жоғарыдағы ••• белгісін басып, «Браузерде ашу» дегенді таңда.'); }
  },
  shut(b) { const t = data.topics.find((x) => x.number === +b.dataset.n); toast(`Алдымен ${data.topics[data.topics.indexOf(t) - 1].number}-тақырыпты бітір.`); },
  seg(b) { b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); sift(); },
  retry() { start(); },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) act[b.dataset.act](b); else if (e.target === el.sheet) closeSheet();
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.sheet.hidden) closeSheet(); });

async function refresh(quiet) {
  const was = data ? status() : '', fresh = await store.read();
  const key = (d) => JSON.stringify([d.user, d.open, [...d.progress], d.topics]);
  const core = (d) => JSON.stringify([d.user, d.open, d.topics]);
  if (data && key(fresh) === key(data)) return;
  // Сабақ ашық тұрса, тек прогресс өзгерсе бетті қайта сызбаймыз — әйтпесе видео басынан басталып кетеді
  const same = data && core(fresh) === core(data);
  data = fresh;
  if (same && location.hash.startsWith('#/lesson')) return;
  if (status() !== was && !quiet) location.hash = '#/';
  route();
}
async function start() {
  el.body.innerHTML = '<p>Жүктеліп жатыр…</p>';
  try {
    const first = await store.start();
    await refresh(true);
    store.onSignChange(() => refresh().catch(() => {}));
  } catch (e) {
    console.error(e);
    el.body.innerHTML = '<h1>Бет ашылмады</h1><p>Интернетті тексеріп, қайта көр.</p><button class="gold" data-act="retry">Қайта көру</button>';
  }
}
const check = () => { if (data?.user && !data.open && !document.hidden && !isDemo) refresh().catch(() => {}); };
document.addEventListener('visibilitychange', () => { check(); if (isDemo && data && !document.hidden && !location.hash.startsWith('#/lesson')) refresh(true).catch(() => {}); }); setInterval(check, 20000);
start();
