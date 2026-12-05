// Деректер: кім кірді, курс ашық па, қай тақырыптар бар, қай жерде тоқтады.
import { config } from './config.js';
import { sampleTopics, sampleProgress } from './sample.js';
import { mergeTopics } from './local.js';

export const isDemo = !config.supabaseUrl || !config.supabaseKey;

// Үлгі режимі: интернетсіз, осы құрылғының өзінде.
const demo = {
  async start() {
    const asked = new URLSearchParams(location.search).get('demo');
    if (['guest', 'locked', 'opened', 'active'].includes(asked)) localStorage.setItem('sapar-demo', asked);
    return this.read();
  },
  async read() {
    const s = localStorage.getItem('sapar-demo') || 'guest';
    return {
      user: s === 'guest' ? null : { email: 'student.email@gmail.com', name: 'Айша' },
      open: s === 'opened' || s === 'active', topics: await mergeTopics(sampleTopics),
      progress: new Map([...(s === 'active' ? sampleProgress() : []), ...JSON.parse(localStorage.getItem('sapar-progress-' + s) || '[]')]),
    };
  },
  save(n, p) { const k = 'sapar-progress-' + localStorage.getItem('sapar-demo'); const m = new Map(JSON.parse(localStorage.getItem(k) || '[]')); m.set(n, p); localStorage.setItem(k, JSON.stringify([...m])); },
  onSignChange() {},
  async signIn() { localStorage.setItem('sapar-demo', 'locked'); return true; },
  async signOut() { localStorage.setItem('sapar-demo', 'guest'); },
};

// Нақты режим: Supabase.
const real = {
  async start() {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    this.sb = createClient(config.supabaseUrl, config.supabaseKey, { auth: { flowType: 'pkce' } });
    return this.read();
  },
  async read() {
    const { data: s, error: e0 } = await this.sb.auth.getSession();
    if (e0) throw e0;
    const u = s.session?.user;
    const topics = await this.sb.from('topics').select('number,title,seconds').eq('visible', true).order('number');
    if (topics.error) throw topics.error;
    const out = { user: null, open: false, progress: new Map(), topics: topics.data };
    if (!u) return out;
    this.uid = u.id;
    out.user = { email: u.email, name: u.user_metadata?.full_name || u.email };
    const [a, p] = await Promise.all([this.sb.rpc('has_access'), this.sb.from('progress').select('topic_number,seconds,done,updated_at').order('updated_at')]);
    if (a.error) throw a.error;
    if (p.error) throw p.error;
    out.open = a.data === true;
    for (const r of p.data) out.progress.set(r.topic_number, { seconds: r.seconds, done: r.done });
    return out;
  },
  // Видео прогресін базаға сақтау (тегін сабақ пен ашық курс үшін)
  async save(n, p) {
    if (!this.uid) return;
    const { error } = await this.sb.from('progress').upsert({ user_id: this.uid, topic_number: n, seconds: Math.floor(p.seconds), done: !!p.done }, { onConflict: 'user_id,topic_number' });
    if (error) console.error(error);
  },
  onSignChange(f) { this.sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') setTimeout(f, 0); }); },
  async signIn() {
    const { error } = await this.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
    if (error) throw error;
    return false; // Google беті ашылады
  },
  async signOut() { await this.sb.auth.signOut(); },
  // Google-сыз кіру: поштаға 6 санды код келеді (iCloud, Mail.ru, Yandex т.б.)
  async sendCode(email) {
    const { error } = await this.sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) throw error;
  },
  async verifyCode(email, token) {
    const { error } = await this.sb.auth.verifyOtp({ email, token, type: 'email' });
    if (error) throw error;
  },
};

export const store = isDemo ? demo : real;
