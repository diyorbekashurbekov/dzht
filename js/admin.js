import { mergeTopics, problem } from './local.js';
import { db } from './db.js';
import { sampleTopics } from './sample.js';
import { store, isDemo } from './store.js';
import { readDocx } from './docx.js';
import * as bunny from './video.js';
let mode = 'topics', variants = [], doc = null;
const box = () => (mode === 'variants' ? 'variants' : 'tests');
const clock = (t) => (t == null ? '' : Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'));
const secs = (x) => { const m = x.trim().match(/^(\d+):([0-5]?\d)$/); return m ? +m[1] * 60 + +m[2] : null; };
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const L = ['А', 'Ә', 'Б', 'В'], uid = () => Math.random().toString(36).slice(2, 9);
let topics = [], cur = null, busy = null, stop = null, test = null, has = { v: new Set(), t: new Set() }, url = null, loading = 0;
function toast(x) { const t = $('#toast'); t.textContent = x; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3500); }
const fail = (e) => { console.error(e); toast(e?.name === 'QuotaExceededError' ? 'Орын жетпеді. Кішірек видео таңда.' : isDemo ? 'Сақталмады. Қайта көр.' : 'Сақталмады. Интернетті тексеріп, қайта көр.'); };
const blank = (kind, group) => ({ id: uid(), kind, group, text: '', a: ['', '', '', ''], c: [], p: kind === 'match' ? [{ text: '', right: null }, { text: '', right: null }] : [] });
async function marks() { has = { v: new Set(await db.keys('videos')), t: new Set(await db.keys('tests')), m: new Set(await db.keys('materials')) }; variants = await db.all('variants'); }
function list() {
  const q = $('#find').value.trim().toLowerCase();
  $('#list').innerHTML = (mode === 'variants' ? variants : topics).filter((t) => !q || String(t.number).startsWith(q) || t.title.toLowerCase().includes(q)).map((t) => `<li><button data-n="${t.number}" ${t.number === cur?.number ? 'aria-current="true"' : ''}><b>${t.number}</b><span>${esc(t.title)}<small>${mode === 'variants' ? t.questions.length + ' сұрақ' : [has.v.has(t.number) && 'Видео ✓', has.m.has(t.number) && 'Материал ✓', has.t.has(t.number) && 'Тест ✓'].filter(Boolean).join(' · ') || 'Бос'}</small></span></button></li>`).join('');
}
async function pick(n) {
  const my = ++loading, v = mode === 'variants';
  const [file, saved, m] = await Promise.all([v ? null : db.get('videos', n), db.get(box(), n), v ? null : db.get('materials', n)]);
  if (my !== loading) return;
  doc = m; test = saved || { questions: [], groups: {} };
  cur = v ? test : topics.find((t) => t.number === n);
  if (url) URL.revokeObjectURL(url); url = file ? URL.createObjectURL(file) : null;
  list(); page();
}
async function swap(m) {
  mode = m; cur = null; loading++;
  document.querySelectorAll('[data-mode]').forEach((b) => b.toggleAttribute('aria-current', b.dataset.mode === m));
  for (const id of ['#find', '#add', '#list']) $(id).hidden = m === 'students';
  if (m === 'students') return people();
  $('#add').textContent = m === 'variants' ? '+ Жаңа нұсқа' : '+ Жаңа тақырып'; $('#find').value = '';
  await marks(); const first = (m === 'variants' ? variants : topics)[0];
  if (first) await pick(first.number); else { list(); $('#main').innerHTML = '<h2>ДЖТ нұсқалары</h2><p>Әзірге нұсқа жоқ. Сол жақтан «+ Жаңа нұсқа» бас.</p>'; }
}
const vpick = () => `<p>Компьютерден видео файлын таңда (MP4 дұрысы). ${isDemo ? '' : 'Үлкен файл (1–2 ГБ) да болады — бөліктеп жүктеледі.'}</p><label class="gold" style="cursor:pointer">Видео таңдау<input id="file" type="file" accept="video/*" hidden></label>`;
const vbtns = () => `<div class="bar"><label class="ghost" style="display:inline-flex;align-items:center;cursor:pointer">Басқа видео таңдау<input id="file" type="file" accept="video/*" hidden></label><button class="text red" data-a="delvideo">Видеоны өшіру</button></div>`;
// Bunny-дегі видеоны алдын ала көру және өңделу күйі
async function preview(n) {
  stop?.(); stop = null; clearTimeout(preview.t);
  const v = $('#pv'), say = $('#vstate'); if (!v) return;
  try {
    const st = await bunny.status(await bunny.guidOf(n)); if (cur?.number !== n || !$('#pv')) return;
    if (st.status === 4) { if (!cur.seconds && st.length) await saveTopic({ seconds: Math.round(st.length) }); v.hidden = false; say.textContent = 'Видео дайын, оқушыларға осылай көрінеді.'; stop = await bunny.attach(v, await bunny.playUrl(n)); return; }
    v.hidden = true;
    say.textContent = st.status >= 5 ? 'Bunny видеоны өңдей алмады. Басқа файлмен қайта жүкте.' : `Жүктелді. Bunny видеоны сапаларға бөліп жатыр${st.progress ? ' — ' + st.progress + '%' : ''}… Бұл бірнеше минут алады.`;
    if (st.status < 5) preview.t = setTimeout(() => cur?.number === n && preview(n), 15000);
  } catch (e) { console.error(e); say.textContent = 'Видео күйі алынбады. Бетті жаңартып көр.'; }
}
function page() {
  const v = mode === 'variants';
  $('#main').innerHTML = `<div class="bar"><h2>${v ? 'ДЖТ нұсқасы' : cur.number + '-тақырып'}</h2><a class="text" style="color:inherit;line-height:44px" href="${isDemo ? `./?demo=${cur.number === 1 && !v ? 'opened' : 'active'}&preview=1#/${v ? 'variants' : 'topic'}/${cur.number}` : `./#/${v ? 'variants' : 'lesson'}/${cur.number}${v ? '' : '/video'}`}" target="_blank">Оқушы көзімен көру</a></div>
  <label>${v ? 'Нұсқа аты' : 'Тақырып аты'}<input id="title" value="${esc(cur.title)}"></label>${v || isDemo ? '' : `<label class="vis"><input id="vis" type="checkbox" ${cur.visible ? 'checked' : ''}> Оқушыларға көрсету <small>${cur.visible ? 'Тақырып оқушыларға көрініп тұр.' : 'Дайын болғанша жасырын тұр.'}</small></label>`}
  ${v ? '' : `<section class="card" id="vcard"><h2>Видео</h2>${isDemo ? (url ? `<video src="${url}" controls preload="metadata"></video>${vbtns()}` : vpick()) : busy?.n === cur.number ? `<p id="vup">Жүктеліп жатыр… ${Math.round(busy.p * 100)}%</p><progress id="vbar" max="1" value="${busy.p}"></progress><p class="note">Бетті жаппа. Интернет үзілсе, жүктеу өзі жалғасады.</p>` : has.v.has(cur.number) ? `<video id="pv" controls preload="metadata"></video><p class="note" id="vstate"></p>${vbtns()}` : vpick()}</section>
  <section class="card"><h2>Материал</h2>${doc ? `<p>${esc(doc.name)}. ${doc.images.length} сурет.</p><div class="bar"><label class="ghost" style="display:inline-flex;align-items:center;cursor:pointer">Басқа Word таңдау<input id="word" type="file" accept=".docx" hidden></label><button class="text red" data-a="delword">Материалды өшіру</button></div>` : `<p>Word файлын таңда (.docx). Оқушы оны сайтта оқиды, файлдың өзі берілмейді.</p><label class="gold" style="cursor:pointer">Word таңдау<input id="word" type="file" accept=".docx" hidden></label>`}</section>`}
  <section class="card"><h2>${v ? 'Сұрақтар' : 'Тест'}</h2><p id="sum"></p><div id="qs"></div><div class="adds"><button class="gold" data-a="std">+ Сұрақ</button><button class="ghost" data-a="match">+ Сәйкестендіру</button><button class="ghost" data-a="group">+ Мәтінге байланысты сұрақ</button><button class="ghost" data-a="paste">Word-тан көшіріп қою</button></div><div id="paste" hidden><p>Әр сұрақты бөлек жолға жаз, астына төрт жауабын. Дұрыс жауаптың алдына * қой. Сұрақтардың арасына бос жол қалдыр.</p><textarea id="raw" rows="9" placeholder="Колумб қай порттан шықты?&#10;Лиссабон&#10;*Палос&#10;Севилья&#10;Генуя"></textarea><button class="gold" data-a="doPaste">Сұрақтарды қосу</button></div></section>${v ? '<p><button class="text red" data-a="delvariant">Нұсқаны өшіру</button></p>' : ''}`;
  qs();
  if (!v && !isDemo && !busy && has.v.has(cur.number)) preview(cur.number); else { stop?.(); stop = null; }
}
function state() {
  const bad = test.questions.filter((q) => problem(q, test.groups)).length, n = test.questions.length;
  $('#sum').textContent = n ? `${n} сұрақ. ${bad ? bad + ' сұрақ толық емес, олар оқушыға көрінбейді.' : 'Бәрі дайын.'}` : 'Әзірге сұрақ жоқ.';
  document.querySelectorAll('.q').forEach((el, i) => { const q = test.questions[i], p = problem(q, test.groups), s = el.querySelector('.state'); s.textContent = p || (q.kind === 'match' ? 'Дайын' : q.c.length > 1 ? `${q.c.length} дұрыс жауап` : 'Дайын'); s.className = 'state' + (p ? ' bad' : ''); });
}
function qs() {
  $('#qs').innerHTML = test.questions.map((q, i) => {
    const first = q.group && test.questions.findIndex((x) => x.group === q.group) === i;
    return `<div class="q" data-i="${i}"><div class="bar"><strong>${i + 1}-сұрақ</strong><span class="state"></span><button class="text red" data-a="del">Өшіру</button></div>
    ${first ? `<label>Ортақ мәтін<textarea data-f="group">${esc(test.groups[q.group])}</textarea></label>` : q.group ? '<p>Жоғарыдағы ортақ мәтінге байланысты</p>' : ''}
    <label>Сұрақ<textarea data-f="text">${esc(q.text)}</textarea></label>
    ${q.kind === 'match' ? q.p.map((p, k) => `<div class="pair"><input data-f="p" data-k="${k}" value="${esc(p.text)}" placeholder="${k + 1}. Сол жағы" aria-label="${k + 1}. Сол жағы"><select data-f="right" data-k="${k}" aria-label="Жұбы"><option value="">Жұбы…</option>${L.map((l, m) => `<option value="${m}" ${p.right === m ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`).join('') : '<label>Дұрыс жауаптың алдын бас, ✓ шығады</label>'}
    ${q.a.map((a, k) => `<div class="ans">${q.kind === 'match' ? `<span class="tick" style="display:grid;place-items:center">${L[k]}</span>` : `<button class="tick ${q.c.includes(k) ? 'on' : ''}" data-a="tick" data-k="${k}" aria-label="${L[k]} дұрыс" aria-pressed="${q.c.includes(k)}">${q.c.includes(k) ? '✓' : L[k]}</button>`}<input data-f="a" data-k="${k}" value="${esc(a)}" placeholder="${L[k]} жауабы" aria-label="${L[k]} жауабы"></div>`).join('')}
    <div class="pair src">${mode === 'variants' ? `<label>Қай тақырыптан<select data-f="lesson"><option value="">Таңдалмаған</option>${topics.map((t) => `<option value="${t.number}" ${q.lesson === t.number ? 'selected' : ''}>${t.number}. ${esc(t.title)}</option>`).join('')}</select></label>` : ''}<label>Видеодағы уақыты<input data-f="at" value="${clock(q.at)}" placeholder="12:40"></label></div>
    ${q.group ? '<button class="text" data-a="more">+ Осы мәтінге тағы сұрақ</button>' : ''}</div>`;
  }).join('');
  state();
}
async function save() {
  const n = cur.number, t = test, w = box();
  try { if (w === 'variants' || t.questions.length) await db.put(w, n, structuredClone(t)); else await db.del(w, n); await marks(); list(); } catch (e) { fail(e); }
}
let timer; const later = () => { clearTimeout(timer); const f = save; timer = setTimeout(f, 250); };
// Карточкаға қойылатын сурет: видеоның 10%-ындағы кадр. Алынбаса, карта қалады.
function frame(file) {
  return new Promise((ok) => {
    const v = document.createElement('video'), u = URL.createObjectURL(file), end = (b) => { clearTimeout(t); URL.revokeObjectURL(u); ok(b || undefined); };
    const t = setTimeout(end, 8000); v.muted = true; v.preload = 'auto';
    v.onloadeddata = () => { v.currentTime = Math.max(.1, v.duration * .1 || .1); };
    v.onseeked = () => { try { const c = document.createElement('canvas'); c.width = 480; c.height = 300; const s = Math.max(480 / v.videoWidth, 300 / v.videoHeight), w = v.videoWidth * s, h = v.videoHeight * s; c.getContext('2d').drawImage(v, (480 - w) / 2, (300 - h) / 2, w, h); c.toBlob(end, 'image/jpeg', .82); } catch { end(); } };
    v.onerror = () => end(); v.src = u;
  });
}
async function saveTopic(x) { try { if (mode === 'variants') { Object.assign(test, x); return later(); } Object.assign(cur, x); const { number, title, seconds, cover, visible } = cur; await db.put('topics', number, { number, title, seconds, ...(cover ? { cover } : {}), ...(visible == null ? {} : { visible }) }); list(); } catch (e) { fail(e); } }
document.addEventListener('input', (e) => {
  const x = e.target;
  if (x.id === 'find') return list();
  if (x.id === 'title') { if (mode === 'variants' || isDemo) return void saveTopic({ title: x.value }); cur.title = x.value; list(); clearTimeout(x.t); x.t = setTimeout(() => saveTopic({}), 500); return; }
  const f = x.dataset.f; if (!f) return;
  const q = test.questions[+x.closest('.q').dataset.i], k = +x.dataset.k;
  if (f === 'text') q.text = x.value; if (f === 'a') q.a[k] = x.value; if (f === 'p') q.p[k].text = x.value;
  if (f === 'lesson') q.lesson = x.value ? +x.value : null;
  if (f === 'at') { q.at = secs(x.value); x.style.borderColor = x.value.trim() && q.at == null ? '#B3261E' : ''; }
  if (f === 'right') q.p[k].right = x.value === '' ? null : +x.value; if (f === 'group') test.groups[q.group] = x.value;
  state(); later();
});
document.addEventListener('change', async (e) => {
  if (e.target.id === 'vis') { await saveTopic({ visible: e.target.checked }); return page(); }
  if (e.target.id === 'word' && e.target.files[0]) {
    const f = e.target.files[0], n = cur.number; toast('Word оқылып жатыр…');
    let m; try { m = await readDocx(f); } catch (err) { console.error(err); return toast('Файл оқылмады. Word-та .docx түрінде сақтап, қайта таңда.'); }
    try { await db.put('materials', n, m); await marks(); if (mode === 'topics' && cur.number === n) await pick(n); toast(m.skipped ? `Сақталды. ${m.skipped} сурет танылмады.` : 'Материал сақталды.'); } catch (err) { fail(err); }
    return;
  }
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  const f = e.target.files[0], n = cur.number, box = e.target.closest('section');
  const probe = document.createElement('video'), src = URL.createObjectURL(f); probe.preload = 'metadata';
  const sec = await new Promise((ok) => { probe.onloadedmetadata = () => ok(probe.duration); probe.onerror = () => ok(0); probe.src = src; });
  URL.revokeObjectURL(src);
  if (isDemo && (!sec || !isFinite(sec))) return toast('Бұл видео браузерде ашылмайды. MP4 түрін таңда.');
  if (!isDemo) {
    if (busy) return toast('Алдыңғы видео әлі жүктеліп жатыр.');
    busy = { n, p: 0 }; page();
    const t0 = Date.now();
    try {
      await bunny.upload(n, `${n}. ${cur.title}`, f, (p) => { busy.p = p; const b = $('#vbar'); if (b && cur.number === n) { b.value = p; const left = p > .02 ? Math.round((Date.now() - t0) / p * (1 - p) / 60000) : null; $('#vup').textContent = `Жүктеліп жатыр… ${Math.round(p * 100)}%${left != null ? ' · шамамен ' + (left || 1) + ' мин қалды' : ''}`; } });
      busy = null; await marks();
      const t = topics.find((x) => x.number === n); if (t && sec && isFinite(sec)) { t.seconds = Math.round(sec); await db.put('topics', n, t); }
      toast('Видео жүктелді.');
    } catch (err) { busy = null; console.error(err); toast('Видео жүктелмеді. Интернетті тексеріп, қайта көр.'); }
    if (cur?.number === n && mode === 'topics') { list(); page(); }
    return;
  }
  box.insertAdjacentHTML('beforeend', '<p>Сақталып жатыр…</p><progress></progress>');
  try { await db.put('videos', n, f); await marks(); if (cur.number === n) { await saveTopic({ seconds: Math.round(sec), cover: await frame(f) }); await pick(n); } toast('Видео сақталды.'); } catch (err) { fail(err); page(); }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.a === 'signin') { b.disabled = true; try { await store.signIn(); } catch (err) { fail(err); b.disabled = false; } return; }
  if (b.dataset.a === 'signout') { await store.signOut(); return location.reload(); }
  if (b.dataset.n) { clearTimeout(timer); if (cur) await save(); return pick(+b.dataset.n); }
  if (b.dataset.mode) { clearTimeout(timer); if (cur) await save(); return swap(b.dataset.mode); }
  if (b.id === 'add' && mode === 'variants') { clearTimeout(timer); if (cur) await save(); const n = Math.max(0, ...variants.map((x) => x.number)) + 1; await db.put('variants', n, { number: n, title: n + '-нұсқа', questions: [], groups: {} }); await marks(); return pick(n); }
  if (b.id === 'add') { const n = Math.max(0, ...topics.map((t) => t.number)) + 1, t = { number: n, title: n + '-тақырыптың аты', seconds: 0, visible: false }; await db.put('topics', n, t); topics.push(t); await pick(n); $('#title').select(); $('#list [aria-current]')?.scrollIntoView(); return; }
  const a = b.dataset.a, q = test?.questions[+b.closest('.q')?.dataset.i];
  if (a === 'delword') { if (!confirm('Материал өшіріледі. Жалғастырайық па?')) return; await db.del('materials', cur.number); await marks(); return pick(cur.number); }
  if (a === 'delvariant') { if (!confirm('Нұсқа барлық сұрағымен өшіріледі. Жалғастырайық па?')) return; clearTimeout(timer); await db.del('variants', cur.number); return swap('variants'); }
  if (a === 'delvideo') { if (!confirm('Видео өшіріледі. Жалғастырайық па?')) return; if (!isDemo) { try { stop?.(); stop = null; await bunny.remove(cur.number); await marks(); list(); page(); } catch (err) { fail(err); } return; } await db.del('videos', cur.number); cur.cover = undefined; await saveTopic({}); await marks(); return pick(cur.number); }
  if (a === 'paste') { $('#paste').hidden = !$('#paste').hidden; return; }
  if (a === 'doPaste') {
    const list = $('#raw').value.trim().split(/\n\s*\n/).map((x) => x.split('\n').map((y) => y.trim()).filter(Boolean)).filter((x) => x.length), good = list.filter((x) => x.length === 5);
    if (!good.length) return toast('Әр сұрақта бір сұрақ пен төрт жауап болсын.');
    for (const x of good) test.questions.push({ ...blank('std'), text: x[0].replace(/^\d+[.)]\s*/, ''), a: x.slice(1).map((y) => y.replace(/^\*\s*/, '').replace(/^[A-DА-ГӘ][.)]\s*/i, '').replace(/^\*\s*/, '')), c: x.slice(1).map((y, i) => (/^([A-DА-ГӘ][.)]\s*)?\*/i.test(y) ? i : -1)).filter((i) => i >= 0) });
    $('#raw').value = ''; $('#paste').hidden = true; toast(`${good.length} сұрақ қосылды${list.length > good.length ? ', ' + (list.length - good.length) + ' сұрақ танылмады' : ''}.`); qs(); return save();
  }
  if (a === 'tick') { const k = +b.dataset.k; q.c = q.c.includes(k) ? q.c.filter((x) => x !== k) : [...q.c, k]; const on = q.c.includes(k); b.classList.toggle('on', on); b.textContent = on ? '✓' : L[k]; b.setAttribute('aria-pressed', on); state(); return save(); }
  if (a === 'del') { if (!confirm('Сұрақ өшіріледі. Жалғастырайық па?')) return; test.questions = test.questions.filter((x) => x !== q); qs(); return save(); }
  if (a === 'more') { test.questions.splice(test.questions.findLastIndex((x) => x.group === q.group) + 1, 0, blank('std', q.group)); qs(); return save(); }
  if (['std', 'match', 'group'].includes(a)) { let g; if (a === 'group') { g = uid(); test.groups[g] = ''; } test.questions.push(blank(a === 'match' ? 'match' : 'std', g)); qs(); await save(); const last = $('#qs').lastElementChild; last.scrollIntoView({ block: 'center' }); last.querySelector('textarea').focus(); }
});
// ---------- Оқушылар: курсты Gmail бойынша ашу/жабу ----------
// students — Google арқылы сайтқа кіргендер (өзі жазылады), course_access — курсы ашық поштар.
let folk = { all: [], q: '' };
const MON = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'];
const day = (d) => { const x = new Date(d); return `${x.getDate()} ${MON[x.getMonth()]} ${x.getFullYear()}`; };
const okMail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
async function people() {
  $('#main').innerHTML = '<p>Жүктеліп жатыр…</p>';
  try {
    const [st, ac] = await Promise.all([store.sb.from('students').select('email,name,first_seen'), store.sb.from('course_access').select('email,opened_at')]);
    if (st.error) throw st.error; if (ac.error) throw ac.error;
    const me = (await store.sb.auth.getUser()).data.user?.email?.toLowerCase(), map = new Map();
    for (const r of st.data) if (r.email && r.email !== me) map.set(r.email, { email: r.email, name: r.name, seen: r.first_seen });
    for (const r of ac.data) map.set(r.email, { ...(map.get(r.email) || { email: r.email }), opened: r.opened_at });
    folk.all = [...map.values()];
  } catch (e) { console.error(e); $('#main').innerHTML = '<h2>Оқушылар</h2><p>Тізім ашылмады. Бетті жаңартып көр.</p>'; return; }
  if (mode === 'students') drawPeople();
}
function row(p) {
  const who = p.name ? `<b>${esc(p.name)}</b><span>${esc(p.email)}</span>` : `<b>${esc(p.email)}</b>`;
  const when = p.opened ? `Курс ашылды: ${day(p.opened)}${p.seen ? '' : ' · сайтқа әлі кірмеген'}` : `Сайтқа кірді: ${day(p.seen)}`;
  return `<li class="who"><div>${who}<small>${when}</small></div>${p.opened ? `<button class="text red" data-s="close" data-e="${esc(p.email)}">Курсты жабу</button>` : `<button class="gold sm" data-s="open" data-e="${esc(p.email)}">Курсты ашу</button>`}</li>`;
}
function drawPeople() {
  const q = folk.q.trim().toLowerCase(), hit = (p) => !q || p.email.includes(q) || (p.name || '').toLowerCase().includes(q);
  const on = folk.all.filter((p) => p.opened && hit(p)).sort((a, b) => b.opened.localeCompare(a.opened));
  const off = folk.all.filter((p) => !p.opened && hit(p)).sort((a, b) => b.seen.localeCompare(a.seen));
  const keep = document.activeElement?.id;
  $('#main').innerHTML = `<div class="bar"><h2>Оқушылар</h2></div>
  <section class="card"><h2>Курсты ашу</h2><p>Оқушы төлегеннен кейін оның Gmail поштасын жаз. Ол сайтқа сол поштамен Google арқылы кіргенде, курс толық ашық тұрады.</p>
  <form id="grant" class="grant"><input id="mail" type="email" inputmode="email" autocomplete="off" placeholder="оқушы@gmail.com" aria-label="Оқушының Gmail поштасы"><button class="gold">Курсты ашу</button></form></section>
  <section class="card"><input id="who" type="search" value="${esc(folk.q)}" placeholder="Аты немесе поштасы бойынша іздеу" aria-label="Оқушы іздеу">
  <h2 class="sub">Курсы ашық — ${on.length}</h2>${on.length ? `<ul class="people">${on.map(row).join('')}</ul>` : `<p>${q ? 'Табылмады.' : 'Әзірге ешкімге ашылмаған.'}</p>`}
  <h2 class="sub">Сайтқа кірген, курсы ашылмаған — ${off.length}</h2><p>Тегін сабақты көріп жүргендер. Төлесе, «Курсты ашу» бас.</p>${off.length ? `<ul class="people">${off.map(row).join('')}</ul>` : `<p>${q ? 'Табылмады.' : 'Әзірге жоқ.'}</p>`}</section>`;
  if (keep === 'who') { const w = $('#who'); w.focus(); w.setSelectionRange(w.value.length, w.value.length); }
}
async function grant(email) {
  const e = email.trim().toLowerCase();
  if (!okMail(e)) return toast('Поштаны дұрыс жаз: мысалы, aidana@gmail.com');
  const { error } = await store.sb.from('course_access').upsert({ email: e }, { onConflict: 'email', ignoreDuplicates: true });
  if (error) return fail(error);
  toast(`${e} — курс ашылды.`); await people();
}
async function revoke(email) {
  if (!confirm(`${email} үшін курс жабылады. Оқушы тек тегін сабақты көре алады. Жалғастырайық па?`)) return;
  const { error } = await store.sb.from('course_access').delete().eq('email', email);
  if (error) return fail(error);
  toast('Курс жабылды.'); await people();
}
document.addEventListener('submit', (e) => { if (e.target.id !== 'grant') return; e.preventDefault(); grant($('#mail').value); });
document.addEventListener('input', (e) => { if (e.target.id === 'who') { folk.q = e.target.value; drawPeople(); } });
document.addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (!b) return; if (b.dataset.s === 'open') grant(b.dataset.e); else revoke(b.dataset.e); });

// Ашылу: үлгі режимінде бірден; нақты режимде тек мұғалімнің Google аккаунтымен
async function boot() {
  if (isDemo) { topics = await mergeTopics(sampleTopics); await marks(); await pick(1); navigator.storage?.persist?.(); return; }
  $('#main').innerHTML = '<p>Жүктеліп жатыр…</p>';
  const d = await store.start();
  if (!d.user) { $('#main').innerHTML = '<div><h2>Мұғалім бөлмесі</h2><p>Мұғалімнің Google аккаунтымен кір.</p><button class="gold" data-a="signin">Google арқылы кіру</button></div>'; document.querySelector('aside').hidden = true; return; }
  const { data: ok } = await store.sb.rpc('am_admin');
  if (!ok) { $('#main').innerHTML = `<div><h2>Бұл бет тек мұғалімге ашық</h2><p>Сен ${esc(d.user.email)} поштасымен кірдің.</p><button class="ghost" data-a="signout">Басқа аккаунтпен кіру</button></div>`; document.querySelector('aside').hidden = true; return; }
  $('.modes').insertAdjacentHTML('beforeend', '<button data-mode="students">Оқушылар</button>');
  topics = await db.all('topics'); await marks();
  if (topics[0]) await pick(topics[0].number); else { list(); $('#main').innerHTML = '<h2>Тақырыптар</h2><p>Әзірге тақырып жоқ. Сол жақтан «+ Жаңа тақырып» бас.</p>'; }
  navigator.storage?.persist?.();
}
boot().catch((e) => { console.error(e); $('#main').innerHTML = '<h2>Бет ашылмады</h2><p>Интернетті тексеріп, бетті жаңарт.</p>'; });
