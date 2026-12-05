// «video» функциясы — сайт пен Bunny арасындағы күзетші.
// Bunny кілттері осында ғана (Supabase Secrets): BUNNY_API_KEY, BUNNY_TOKEN_KEY. Браузерге ешқашан берілмейді.
//   play   — оқушыға сабақ ашық болса, 30 минутқа жарамды видео сілтемесі (ойнатқыш өзі жаңартады)
//   upload — мұғалімге: Bunny-де бос видео ашып, тікелей жүктеуге рұқсат қолтаңбасы
//   status — мұғалімге: видео өңделіп болды ма, ұзақтығы қанша
//   remove — мұғалімге: ескі видеоны Bunny-ден өшіру
import { createClient } from 'npm:@supabase/supabase-js@2';

const LIB = '832396';
const TTL = 30 * 60; // видео сілтемесі қанша секунд жарамды
const HOST = 'vz-6b89e2e5-d30.b-cdn.net';
const API = `https://video.bunnycdn.com/library/${LIB}/videos`;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const sha = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Bunny CDN token (бүкіл /<guid>/ папкасына — плейлист пен бөліктердің бәріне жарайды)
async function signedPlaylist(guid: string) {
  const expires = Math.floor(Date.now() / 1000) + TTL;
  const dir = `/${guid}/`;
  const token = b64url(await sha(Deno.env.get('BUNNY_TOKEN_KEY')! + dir + expires + 'token_path=' + dir));
  return `https://${HOST}/bcdn_token=${token}&expires=${expires}&token_path=${encodeURIComponent(dir)}${dir}playlist.m3u8`;
}

const bunny = (path: string, init: RequestInit = {}) =>
  fetch(API + path, { ...init, headers: { AccessKey: Deno.env.get('BUNNY_API_KEY')!, accept: 'application/json', 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { action, n, guid, title } = await req.json();
    const url = Deno.env.get('SUPABASE_URL')!;
    const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const rpc = async (f: string, a?: Record<string, unknown>) => {
      const { data, error } = await user.rpc(f, a);
      if (error) throw error;
      return data === true;
    };

    if (action === 'play') {
      const num = Number(n);
      if (!Number.isInteger(num)) return json({ error: 'bad' }, 400);
      if (!(await rpc('can_study', { n: num })) || !(await rpc('topic_unlocked', { n: num }))) return json({ error: 'locked' }, 403);
      const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const { data, error } = await admin.from('videos').select('guid').eq('number', num).maybeSingle();
      if (error) throw error;
      if (!data) return json({ error: 'none' }, 404);
      return json({ url: await signedPlaylist(data.guid) });
    }

    if (!(await rpc('am_admin'))) return json({ error: 'admin' }, 403);

    if (action === 'upload') {
      const r = await bunny('', { method: 'POST', body: JSON.stringify({ title: String(title || 'Сабақ').slice(0, 200) }) });
      if (!r.ok) return json({ error: 'bunny', detail: await r.text() }, 502);
      const v = await r.json();
      const expires = Math.floor(Date.now() / 1000) + 24 * 3600;
      const signature = hex(await sha(LIB + Deno.env.get('BUNNY_API_KEY')! + expires + v.guid));
      return json({ guid: v.guid, library: LIB, expires, signature });
    }
    if (action === 'status') {
      const r = await bunny('/' + encodeURIComponent(guid));
      if (!r.ok) return json({ error: 'bunny' }, 502);
      const v = await r.json();
      return json({ status: v.status, length: v.length, progress: v.encodeProgress });
    }
    if (action === 'remove') {
      const r = await bunny('/' + encodeURIComponent(guid), { method: 'DELETE' });
      return json({ ok: r.ok || r.status === 404 });
    }
    return json({ error: 'action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'server' }, 500);
  }
});
