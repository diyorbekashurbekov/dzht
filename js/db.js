// Курс мазмұнының бір «есігі»: үлгі режимінде осы браузер (local), нақты режимде Supabase.
// Видео нақты режимде Bunny Stream-де (js/video.js); мұнда тек қай тақырыпта видео бар екені.
import { local } from './local.js';
import { store, isDemo } from './store.js';

const sb = () => store.sb;
const must = ({ data, error }) => { if (error) throw error; return data; };
const ext = (type) => ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/svg+xml': 'svg' })[type] || 'bin';

// Кесте атауы мен жазба пішіні
const rows = {
  tests: { table: 'lesson_tests', out: (r) => r.data, in: (n, v) => ({ number: n, data: v }) },
  variants: {
    table: 'variants',
    out: (r) => ({ number: r.number, title: r.title, questions: [], groups: {}, ...r.data }),
    in: (n, v) => ({ number: n, title: v.title, data: { questions: v.questions || [], groups: v.groups || {} } }),
  },
  topics: {
    table: 'topics', cols: 'number,title,seconds,visible',
    out: (r) => r,
    // visible берілмесе, бар мәні өзгермейді (жаңа тақырып оқушыға көрінбейді)
    in: (n, v) => ({ number: n, title: v.title, seconds: Math.round(v.seconds || 0), ...(v.visible == null ? {} : { visible: !!v.visible }) }),
  },
};

async function dropImages(n) {
  const files = must(await sb().storage.from('materials').list(String(n), { limit: 1000 }));
  if (files.length) must(await sb().storage.from('materials').remove(files.map((f) => `${n}/${f.name}`)));
}

const cloud = {
  async get(name, n) {
    if (name === 'videos') return undefined;
    if (name === 'materials') {
      const r = must(await sb().from('materials').select('data').eq('number', n).maybeSingle());
      if (!r) return undefined;
      const images = await Promise.all(r.data.images.map(async (p) => must(await sb().storage.from('materials').download(p))));
      return { ...r.data, images };
    }
    const k = rows[name], r = must(await sb().from(k.table).select(k.cols || '*').eq('number', n).maybeSingle());
    return r ? k.out(r) : undefined;
  },
  async put(name, n, v) {
    if (name === 'videos') throw new Error('video.js арқылы жүкте');
    if (name === 'materials') {
      await dropImages(n);
      const stamp = Date.now().toString(36);
      const paths = await Promise.all(v.images.map(async (b, i) => {
        const p = `${n}/${stamp}-${i}.${ext(b.type)}`;
        must(await sb().storage.from('materials').upload(p, b, { contentType: b.type || 'application/octet-stream', upsert: true }));
        return p;
      }));
      must(await sb().from('materials').upsert({ number: n, data: { name: v.name, blocks: v.blocks, skipped: v.skipped || 0, images: paths } }));
      return;
    }
    const k = rows[name];
    must(await sb().from(k.table).upsert(k.in(n, v)));
  },
  async del(name, n) {
    if (name === 'videos') throw new Error('video.js арқылы өшір');
    if (name === 'materials') { await dropImages(n); must(await sb().from('materials').delete().eq('number', n)); return; }
    must(await sb().from(rows[name].table).delete().eq('number', n));
  },
  async keys(name) {
    const table = name === 'materials' || name === 'videos' ? name : rows[name].table;
    return must(await sb().from(table).select('number').order('number')).map((r) => r.number);
  },
  async all(name) {
    const k = rows[name];
    return must(await sb().from(k.table).select(k.cols || '*').order('number')).map(k.out);
  },
};

export const db = isDemo ? local : cloud;
