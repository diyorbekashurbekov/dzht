// Видео Bunny Stream-де тұрады. Кілттер серверде («video» функциясы), браузерге тек уақытша рұқсат келеді.
import { store } from './store.js';

async function call(body) {
  const { data, error } = await store.sb.functions.invoke('video', { body });
  if (error) {
    let code = 'server';
    try { code = (await error.context.json()).error || code; } catch {}
    throw Object.assign(new Error(code), { code });
  }
  return data;
}

// Оқушыға: сабақ ашық болса, видео сілтемесі (HLS). Видео жоқ болса — null.
const hlsLib = () => import('https://cdn.jsdelivr.net/npm/hls.js@1/+esm');
export async function playUrl(n) {
  hlsLib().catch(() => {}); // ойнатқышты сілтемені күтіп тұрғанда қатар жүктеп қоямыз — видео тезірек ашылады
  try { return (await call({ action: 'play', n })).url; } catch (e) { if (e.code === 'none') return null; throw e; }
}

// HLS ағынын <video>-ға қосу: Safari/iPhone өзі ойнатады, қалғанына hls.js.
// Сапа плеердің өлшеміне қарап шектелмейді. Видео жеңілірек сападан тез ашылады,
// интернет жылдамдығын өлшеп, жетсе бірнеше секундта 1080p-ға дейін өзі көтеріледі. Қайтарылатын функция — тоқтату; .hls — сапаны қолмен таңдау үшін.
export async function attach(v, src, renew) {
  // Сілтеме 30 минутта ескіреді (ұрланса да ұзақ жарамайды). Ескірсе — renew() жаңасын алады,
  // видео сол жерінен жалғасады. Қатарынан қайталанып кетпесін деп 20 секундта бір реттен жиі емес.
  let last = 0;
  const fresh = async () => { if (!renew || Date.now() - last < 20000) return null; last = Date.now(); return renew().catch(() => null); };
  // hls.js бар жерде (компьютер, Android, жаңа iPhone) соны қолданамыз: сапаны біз басқарамыз.
  // Chrome-ның өз HLS ойнатқышы сапаны төмен таңдап қоятындықтан, ол тек соңғы амал.
  const { default: Hls } = await hlsLib();
  if (!Hls.isSupported()) {
    v.src = src;
    const onErr = async () => { const t = v.currentTime, go = !v.paused, u = await fresh(); if (!u) return; v.src = u; v.currentTime = t; if (go) v.play().catch(() => {}); };
    v.addEventListener('error', onErr);
    return () => { v.removeEventListener('error', onErr); v.removeAttribute('src'); };
  }
  const h = new Hls({
    capLevelToPlayerSize: false,
    abrEwmaDefaultEstimate: 1_500_000, // басында ~480p: бірінші бөлік тез келеді
    abrEwmaFastVoD: 2, abrEwmaSlowVoD: 6, // жылдамдықты тез «түсінеді»
    abrBandWidthUpFactor: 0.8,           // интернет жетсе, сапаны батылырақ көтереді
    startFragPrefetch: true,
    maxBufferLength: 30, maxMaxBufferLength: 120,
  });
  h.on(Hls.Events.ERROR, async (_, d) => {
    if (d.type !== Hls.ErrorTypes.NETWORK_ERROR || ![401, 403].includes(d.response?.code)) return;
    const go = !v.paused, u = await fresh();
    if (!u) return;
    const t = v.currentTime; // жаңа сілтеме келген сәттегі орын (оқушы осы арада алға жылжытуы мүмкін)
    h.config.startPosition = t; h.loadSource(u); h.startLoad(t);
    if (go) v.play().catch(() => {});
  });
  h.loadSource(src); h.attachMedia(v);
  const stop = () => h.destroy(); stop.hls = h;
  return stop;
}

// Мұғалімге: файлды Bunny-ге тікелей, бөліктеп жүктеу (интернет үзілсе, өзі қайта жалғайды)
export async function upload(n, title, file, onProgress) {
  const s = await call({ action: 'upload', n, title });
  const { Upload } = await import('https://cdn.jsdelivr.net/npm/tus-js-client@4/+esm');
  await new Promise((ok, no) => {
    const u = new Upload(file, {
      endpoint: 'https://video.bunnycdn.com/tusupload',
      retryDelays: [0, 3000, 5000, 10000, 20000, 60000, 60000],
      chunkSize: 50 * 1024 * 1024,
      headers: { AuthorizationSignature: s.signature, AuthorizationExpire: String(s.expires), VideoId: s.guid, LibraryId: s.library },
      metadata: { filetype: file.type, title },
      onProgress: (sent, total) => onProgress?.(sent / total),
      onError: no,
      onSuccess: ok,
    });
    u.start();
  });
  const old = await guidOf(n);
  const { error } = await store.sb.from('videos').upsert({ number: n, guid: s.guid, uploaded_at: new Date().toISOString() });
  if (error) { await call({ action: 'remove', guid: s.guid }).catch(() => {}); throw error; }
  if (old && old !== s.guid) await call({ action: 'remove', guid: old }).catch(() => {});
  return s.guid;
}

export async function guidOf(n) {
  const { data, error } = await store.sb.from('videos').select('guid').eq('number', n).maybeSingle();
  if (error) throw error;
  return data?.guid || null;
}

// Bunny видеоны өңдеп болды ма: 4 — дайын, 5/6 — қате
export const status = (guid) => call({ action: 'status', guid });

export async function remove(n) {
  const g = await guidOf(n);
  const { error } = await store.sb.from('videos').delete().eq('number', n);
  if (error) throw error;
  if (g) await call({ action: 'remove', guid: g });
}

export async function numbers() {
  const { data, error } = await store.sb.from('videos').select('number');
  if (error) throw error;
  return data.map((r) => r.number);
}
