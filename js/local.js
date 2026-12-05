// Үлгі режимінің қоймасы: видео, тест және тақырып аттары осы браузерде сақталады.
let opening;
const open = () => (opening ||= new Promise((ok, no) => {
  const r = indexedDB.open('sapar', 2);
  r.onupgradeneeded = () => ['videos', 'tests', 'topics', 'materials', 'variants'].forEach((n) => { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); });
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = () => no(r.error);
}));
async function run(name, mode, f) {
  const db = await open();
  return new Promise((ok, no) => { const t = db.transaction(name, mode), q = f(t.objectStore(name)); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); });
}
export const local = {
  get: (n, k) => run(n, 'readonly', (s) => s.get(k)),
  put: (n, k, v) => run(n, 'readwrite', (s) => s.put(v, k)),
  del: (n, k) => run(n, 'readwrite', (s) => s.delete(k)),
  keys: (n) => run(n, 'readonly', (s) => s.getAllKeys()),
  all: (n) => run(n, 'readonly', (s) => s.getAll()),
};
export async function mergeTopics(base) {
  const map = new Map(base.map((t) => [t.number, t]));
  for (const t of await local.all('topics')) map.set(t.number, { lon: 66.9, lat: 48, place: '', style: 'teniz', seconds: 0, ...map.get(t.number), ...t });
  return [...map.values()].sort((a, b) => a.number - b.number);
}
// Сұрақта не жетіспейді; бос жол болса, бәрі дұрыс.
export function problem(q, groups) {
  if (q.group && !(groups[q.group] || '').trim()) return 'Ортақ мәтін бос';
  if (!q.text.trim()) return 'Сұрақ мәтіні бос';
  if (q.a.some((x) => !x.trim())) return 'Бос жауап бар';
  if (q.kind === 'match') return q.p.some((x) => !x.text.trim()) ? 'Сол жағы бос' : q.p.some((x) => x.right == null) ? 'Жұбын таңда' : '';
  return q.c.length ? '' : 'Дұрыс жауапты белгіле';
}
