import { local, problem } from './local.js';
import { db } from './db.js';
import { config } from './config.js';
import { drawDocx } from './docx.js';
import { playUrl, attach } from './video.js';
const clock = (t) => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const L = ['А', 'Ә', 'Б', 'В'], demo = !config.supabaseUrl;
const svg = (d) => `<svg aria-hidden="true" viewBox="0 0 24 24">${d}</svg>`;
const ten = '<text x="12" y="16.2" text-anchor="middle">10</text>';
const P = {
  play: svg('<path class="f" d="M7 4.500l13 7.500-13 7.500z"/>'), pause: svg('<path class="f" d="M6 4.500h4.200v15H6zM13.800 4.500H18v15h-4.200z"/>'),
  back: svg('<path d="M5.500 8.200A8.300 8.300 0 1 1 3.800 13.500M5 3.500v5h5"/>' + ten), fwd: svg('<path d="M18.500 8.200A8.300 8.300 0 1 0 20.200 13.500M19 3.500v5h-5"/>' + ten),
  snd: svg('<path class="f" d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z"/><path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'), off: svg('<path class="f" d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>'),
  full: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
};
export async function videoLesson(box, t, email, saved, onSave, alive, jump) {
  let file = null, hls = null;
  try { file = demo ? await local.get('videos', t.number) : await playUrl(t.number); }
  catch (e) { console.error(e); if (alive()) box.innerHTML = `<div class="player empty"><p>Видео ашылмады. Интернетті тексеріп, бетті жаңарт.</p></div><h2 class="title">${esc(t.title)}</h2>`; return null; }
  if (!alive()) return null;
  if (!file) { box.innerHTML = `<div class="player empty"><p>Бұл сабақтың видеосы әлі жүктелмеген.</p></div><h2 class="title">${esc(t.title)}</h2>`; return null; }
  const src = demo ? URL.createObjectURL(file) : '';
  box.innerHTML = `<div class="player"><video ${src ? `src="${src}"` : ''} playsinline disablepictureinpicture controlslist="nodownload noremoteplayback" preload="metadata"></video><div class="wm" aria-hidden="true">${esc(email)}</div><div class="ctl"><div class="cmid"><button data-c="back" aria-label="10 секунд артқа">${P.back}</button><button data-c="play" class="cplay" aria-label="Ойнату">${P.play}</button><button data-c="fwd" aria-label="10 секунд алға">${P.fwd}</button></div><div class="cbar"><span class="ct0">0:00</span><input class="seek" type="range" min="0" max="1" step="0.1" value="0" aria-label="Видеодағы орын"><span class="ct1">0:00</span><button data-c="q" aria-label="Видео сапасы" hidden>Авто</button><button data-c="speed" aria-label="Жылдамдық">1x</button><button data-c="mute" aria-label="Дыбысты өшіру">${P.snd}</button><button class="full" aria-label="Толық экран">${P.full}<span></span></button></div></div></div><h2 class="title">${esc(t.title)}</h2><p id="vsay"></p><a class="gold" id="vnext" href="#/lesson/${t.number}/test">Тестке өту</a>`;
  const v = box.querySelector('video');
  if (!demo) hls = await attach(v, file, () => playUrl(t.number));
  const wm = box.querySelector('.wm'), say = box.querySelector('#vsay'), seen = new Set(saved?.watched || []);
  let done = !!saved?.done, last = 0;
  // Видеоның өзі емес, қорабы үлкейеді: пошта үстінде қалады.
  const shell = box.querySelector('.player'), fb = box.querySelector('.full');
  const big = () => document.fullscreenElement === shell || shell.classList.contains('wide');
  const paint = () => { const t = big() ? 'Кішірейту' : 'Толық экран'; fb.querySelector('span').textContent = t; fb.setAttribute('aria-label', t); };
  const changed = () => { if (!document.fullscreenElement) shell.classList.remove('wide'); paint(); };
  const turn = () => {
    if (big()) { shell.classList.remove('wide'); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
    else {
      shell.classList.add('wide'); // бірден толтырады, iPhone-да да
      shell.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    }
    paint();
  };
  const C = (k) => box.querySelector(`[data-c=${k}]`), seek = box.querySelector('.seek'), speeds = [1, 1.25, 1.5, 2, .75];
  let hide; const wake = () => { shell.classList.add('awake'); clearTimeout(hide); if (!v.paused) hide = setTimeout(() => { if (!shell.querySelector('.ctl :focus-visible')) shell.classList.remove('awake'); }, 2800); };
  const toggle = () => { if (v.paused) v.play().catch(() => {}); else v.pause(); wake(); };
  const skip = (d) => { v.currentTime = Math.max(0, Math.min((v.duration || 0) - .1, v.currentTime + d)); wake(); };
  const where = () => { const d = v.duration || 0; seek.value = v.currentTime; seek.style.setProperty('--p', d ? v.currentTime / d * 100 + '%' : '0%'); seek.setAttribute('aria-valuetext', clock(Math.floor(v.currentTime))); box.querySelector('.ct0').textContent = clock(Math.floor(v.currentTime)); };
  const look = () => { const b = C('play'); b.innerHTML = v.paused ? P.play : P.pause; b.setAttribute('aria-label', v.paused ? 'Ойнату' : 'Тоқтату'); wake(); };
  C('play').onclick = toggle; C('back').onclick = () => skip(-10); C('fwd').onclick = () => skip(10);
  // Сапа: Авто → 1080p → 720p → … (тек hls.js-те; iPhone өзі ең жақсысын таңдайды)
  const H = hls?.hls;
  if (H) {
    const qb = C('q'), pick = () => H.levels.map((l, i) => ({ i, h: Math.min(l.width, l.height) })).sort((a, b) => b.h - a.h);
    // choice — оқушы таңдаған сапа (-1 = Авто). Плеер ауысып біткенше ескісін айтатындықтан, өзіміз есте сақтаймыз.
    let choice = -1;
    const label = () => { qb.textContent = choice < 0 ? 'Авто' : pick().find((x) => x.i === choice)?.h + 'p'; };
    const ready = () => { qb.hidden = H.levels.length < 2; label(); };
    H.on('hlsManifestParsed', ready); if (H.levels.length) ready();
    // Қолмен таңдалған сапаға интернет жетпей видео тоқтап қалса — «Авто»-ға қайтамыз
    H.on('hlsError', (_, d) => {
      if (choice >= 0 && d.details === 'bufferStalledError' && H.bandwidthEstimate < H.levels[choice].bitrate) {
        choice = -1; H.currentLevel = -1; label();
      }
    });
    qb.onclick = () => {
      const all = [-1, ...pick().map((x) => x.i)];
      choice = all[(all.indexOf(choice) + 1) % all.length];
      H.currentLevel = choice; label();
      wake();
    };
  }
  C('speed').onclick = () => { v.playbackRate = speeds[(speeds.indexOf(v.playbackRate) + 1) % speeds.length]; C('speed').textContent = v.playbackRate + 'x'; wake(); };
  C('mute').onclick = () => { v.muted = !v.muted; C('mute').innerHTML = v.muted ? P.off : P.snd; C('mute').setAttribute('aria-label', v.muted ? 'Дыбысты қосу' : 'Дыбысты өшіру'); };
  seek.oninput = () => { v.currentTime = +seek.value; where(); wake(); };
  v.addEventListener('play', look); v.addEventListener('pause', look); v.addEventListener('timeupdate', where); v.addEventListener('seeked', where);
  v.addEventListener('loadedmetadata', () => { seek.max = v.duration; box.querySelector('.ct1').textContent = clock(Math.floor(v.duration)); where(); });
  v.addEventListener('error', () => { say.textContent = 'Видео ашылмады. Бетті жаңартып көр.'; });
  shell.onpointermove = (e) => { if (e.pointerType === 'mouse') wake(); };
  const empty = (e) => e.target === v || e.target.classList.contains('ctl') || e.target.classList.contains('cmid');
  let finger = false; shell.onpointerdown = (e) => { finger = e.pointerType === 'touch'; };
  shell.onclick = (e) => { if (!empty(e)) return; if (finger && shell.classList.contains('awake') && !v.paused) shell.classList.remove('awake'); else if (finger) wake(); else toggle(); };
  wake();
  const esck = (e) => {
    if (e.key === 'Escape' && shell.classList.contains('wide')) return turn();
    if (/INPUT|SELECT|TEXTAREA|BUTTON|A/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowLeft') skip(-10); else if (e.key === 'ArrowRight') skip(10); else if (e.code === 'KeyF') turn();
  };
  fb.onclick = turn; shell.ondblclick = (e) => { if (!finger && e.target.closest('button,input') === null) turn(); };
  document.addEventListener('fullscreenchange', changed); document.addEventListener('keydown', esck);
  v.oncontextmenu = () => false;
  v.onloadedmetadata = () => { const s = jump ?? (saved?.seconds || 0); if (s > 0 && s < v.duration - 1) v.currentTime = s; tell(); };
  const tell = () => { const p = Math.min(100, Math.round(seen.size / Math.max(1, Math.floor(v.duration)) * 100)); say.textContent = done ? 'Көрілді. Келесі тақырып ашық.' : `${p}% көрдің. 90% болғанда келесі тақырып ашылады.`; };
  const keep = () => onSave({ seconds: jump == null ? Math.floor(v.currentTime) : saved?.seconds || 0, done, watched: [...seen] });
  v.ontimeupdate = () => {
    if (v.paused || v.seeking || !v.duration) return;
    seen.add(Math.min(Math.floor(v.currentTime), Math.floor(v.duration) - 1));
    if (!done && seen.size >= Math.floor(v.duration) * .9) { done = true; keep(); }
    if (Date.now() - last > 3000) { last = Date.now(); keep(); }
    tell();
  };
  v.onpause = keep;
  v.onended = () => { if (!done && seen.size >= Math.floor(v.duration) * .9) done = true; keep(); tell(); };
  const spots = [[4, 8], [38, 62], [10, 40], [44, 16], [6, 66], [34, 36]]; let i = 0;
  const move = () => { const s = spots[i++ % spots.length]; wm.style.opacity = 0; setTimeout(() => { wm.style.left = s[0] + '%'; wm.style.top = s[1] + '%'; wm.style.opacity = .66; }, 400); };
  wm.style.left = '30%'; wm.style.top = '24%'; const timer = setInterval(move, 20000);
  return () => { clearInterval(timer); clearTimeout(hide); document.removeEventListener('fullscreenchange', changed); document.removeEventListener('keydown', esck); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); if (v.currentTime) keep(); v.pause(); if (src) URL.revokeObjectURL(src); hls?.(); };
}
export async function materialLesson(box, t, email, alive) {
  const m = await db.get('materials', t.number);
  if (!alive()) return null;
  if (!m) { box.innerHTML = '<p>Бұл тақырыптың материалы әлі қосылмаған.</p>'; return null; }
  const d = drawDocx(m), key = 'sapar-read-' + t.number;
  box.classList.add('paper');
  box.innerHTML = `<div class="sheetwrap"><article>${d.html}<a class="gold" href="#/lesson/${t.number}/test">Тестке өту</a></article></div><div class="pwm" aria-hidden="true"><span>${esc(email)}</span><span>${esc(email)}</span><span>${esc(email)}</span></div>`;
  box.oncontextmenu = () => false; box.oncopy = (e) => e.preventDefault(); box.ondragstart = () => false;
  const sc = box.querySelector('.sheetwrap'), marks = [...box.querySelectorAll('.pwm span')]; let i = 0;
  const move = () => { i++; marks.forEach((x, k) => { x.style.opacity = 0; setTimeout(() => { x.style.left = [6, 30, 14, 38][(i + k) % 4] + '%'; x.style.top = [8, 40, 72][k] + [0, 9, 4, 14][(i + k * 2) % 4] + '%'; x.style.opacity = ''; }, 400); }); };
  move(); const timer = setInterval(move, 20000);
  const back = +localStorage.getItem(key) || 0, go = () => { sc.scrollTop = back * (sc.scrollHeight - sc.clientHeight); };
  // Суреттер жүктеліп біткенше орнын түзеп тұрады; оқушы өзі жылжытса, тимейді.
  let touched = false, ready = false, placed = 0; sc.style.overflowAnchor = 'none';
  const place = () => { if (!touched) { go(); placed = sc.scrollTop; } };
  place();
  const loaded = (x) => x.complete || new Promise((ok) => { x.onload = x.onerror = ok; });
  Promise.all([...box.querySelectorAll('img')].map(loaded)).then(() => { if (alive()) { place(); ready = true; sc.style.overflowAnchor = ''; } });
  sc.onscroll = () => { if (Math.abs(sc.scrollTop - placed) > 2) touched = true; if (ready && touched) localStorage.setItem(key, (sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight)).toFixed(4)); };
  return () => { clearInterval(timer); d.free(); };
}
const keep = (id) => { try { return JSON.parse(sessionStorage.getItem('sapar-test-' + id)); } catch { return null; } };
export async function testLesson(box, o, alive, fresh) {
  const raw = await db.get(o.store, o.id);
  if (!alive()) return;
  const groups = raw?.groups || {}, Q = (raw?.questions || []).filter((q) => !problem(q, groups));
  if (!Q.length) { box.innerHTML = '<p>Сұрақтар әлі қосылмаған.</p>'; return; }
  const sid = o.store + o.id, sign = JSON.stringify(Q), old = fresh ? null : keep(sid);
  const note = (end) => sessionStorage.setItem('sapar-test-' + sid, JSON.stringify({ sign, ans, i, end }));
  let i = 0, ans = Q.map((q) => (q.kind === 'match' ? q.p.map(() => null) : []));
  if (old?.sign === sign) { ans = old.ans; i = old.i; }
  const same = (k) => Q[k].kind === 'match' ? Q[k].p.every((p, m) => p.right === ans[k][m]) : ans[k].length === Q[k].c.length && Q[k].c.every((x) => ans[k].includes(x));
  const filled = (k) => ans[k].length > 0 && ans[k].every((x) => x !== null);
  const words = (q, s) => q.kind === 'match' ? q.p.map((p, m) => `${p.text}: ${s[m] == null ? 'жауап жоқ' : q.a[s[m]]}`).join('; ') : s.length ? [...s].sort().map((x) => q.a[x]).join('; ') : 'жауап жоқ';
  function show() {
    note(false);
    const q = Q[i], many = q.c.length > 1;
    box.innerHTML = `<p>${i + 1} / ${Q.length} сұрақ</p><div class="dots">${Q.map((_, k) => `<button data-q="${k}" class="${k === i ? 'cur' : filled(k) ? 'fil' : ''}" aria-label="${k + 1}-сұрақ${filled(k) ? ', жауап берілген' : ''}">${k + 1}</button>`).join('')}</div>${q.group ? `<div class="passage">${esc(groups[q.group])}</div>` : ''}<h2 class="title ask">${esc(q.text)}</h2>${q.kind === 'match' ? '<p>Әрқайсысының жұбын таңда</p>' : many ? '<p>Бірнеше дұрыс жауап бар</p>' : ''}${q.kind === 'match' ? q.p.map((p, m) => `<label class="mpair"><span>${esc(p.text)}</span><select data-m="${m}"><option value="">Таңда…</option>${q.a.map((a, k) => `<option value="${k}" ${ans[i][m] === k ? 'selected' : ''}>${L[k]}. ${esc(a)}</option>`).join('')}</select></label>`).join('') : q.a.map((a, k) => `<button class="opt ${ans[i].includes(k) ? 'on' : ''}" data-k="${k}" aria-pressed="${ans[i].includes(k)}"><b>${L[k]}</b><span>${esc(a)}</span></button>`).join('')}<button class="gold" id="tnext" ${filled(i) ? '' : 'disabled'}>${i < Q.length - 1 ? 'Келесі сұрақ' : Q.some((_, k) => k !== i && !filled(k)) ? 'Жауапсыз сұраққа өту' : 'Тестті аяқтау'}</button>${i ? '<button class="link" id="tback">Алдыңғы сұрақ</button>' : ''}`;
    box.scrollTop = 0;
    box.querySelectorAll('.opt').forEach((b) => { b.onclick = () => { const k = +b.dataset.k; ans[i] = many ? (ans[i].includes(k) ? ans[i].filter((x) => x !== k) : [...ans[i], k]) : [k]; box.querySelectorAll('.opt').forEach((o) => { const on = ans[i].includes(+o.dataset.k); o.classList.toggle('on', on); o.setAttribute('aria-pressed', on); }); box.querySelector('#tnext').disabled = !filled(i); }; });
    box.querySelectorAll('select').forEach((s) => { s.onchange = () => { ans[i][+s.dataset.m] = s.value === '' ? null : +s.value; box.querySelector('#tnext').disabled = !filled(i); }; });
    box.querySelector('#tnext').onclick = () => { if (i < Q.length - 1) { i++; return show(); } const miss = Q.findIndex((_, k) => !filled(k)); if (miss >= 0) { i = miss; show(); } else result(); };
    box.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { i = +b.dataset.q; show(); }; });
    const back = box.querySelector('#tback'); if (back) back.onclick = () => { i--; show(); };
  }
  function where(q) {
    const n = o.lesson || q.lesson; if (!n) return '';
    if (!o.canOpen(n)) return `<p>${n}-тақырып әлі ашылмаған.</p>`;
    return `<a class="see" href="#/lesson/${n}/video${q.at != null ? '/' + q.at : ''}">${o.lesson ? '' : n + '-тақырып. '}Видеодан қарау${q.at != null ? ' · ' + clock(q.at) : ''}</a>`;
  }
  function result() {
    note(true);
    const ok = Q.filter((_, k) => same(k)).length;
    box.innerHTML = `<div class="score"><svg viewBox="-60 -60 120 120" aria-hidden="true"><circle r="50" class="tr"/>${ok ? `<circle r="50" class="fg" transform="rotate(-90)" stroke-dasharray="${314.2 * ok / Q.length} 400"/>` : ''}<text y="9" text-anchor="middle">${Math.round(ok / Q.length * 100)}%</text></svg><div><h2 class="title">${Q.length} сұрақтың ${ok} дұрыс</h2><p>${ok === Q.length ? 'Бәрі дұрыс. Жарайсың!' : 'Төменде қателерің мен олардың видеодағы орны.'}</p></div></div>${Q.map((q, k) => same(k) ? '' : `<div class="wrong"><strong>${k + 1}. ${esc(q.text)}</strong><p>Сенікі: ${esc(words(q, ans[k]))}</p><p class="good">Дұрысы: ${esc(words(q, q.kind === 'match' ? q.p.map((p) => p.right) : q.c))}</p>${where(q)}</div>`).join('')}${o.lesson ? `<a class="gold" href="#/lesson/${o.lesson}/material">Материалды оқу</a>` : ''}<button class="${o.lesson ? 'link' : 'gold'}" id="again">Қайта тапсыру</button>`;
    box.scrollTop = 0; box.querySelector('#again').onclick = () => testLesson(box, o, alive, true); localStorage.setItem('sapar-score-' + sid, `${ok} / ${Q.length}`);
  }
  if (old?.sign === sign && old.end) result(); else show();
}
