// Видео қақпасы — Cloudflare Worker.
// Сайт рұқсатты тексеріп, қол қойылған уақытша сілтеме береді. Осы код сілтемені тексеріп,
// видеоны жабық R2 қоймасынан тікелей береді. Видео Vercel арқылы өтпейді, трафигі тегін.
//
// Cloudflare-дағы баптау (docs/ORNATU.md, 3-қадам):
//   R2 bucket binding:  VIDEOS
//   Secret:             VIDEO_GATE_SECRET

export default {
  async fetch(req, env) {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });

    // Сілтемені жеке бетте ашса, су белгісі болмас еді: тек сайттағы ойнатқышқа беріледі.
    const dest = req.headers.get("sec-fetch-dest") || "";
    const asPage = ["document", "iframe", "frame", "embed", "object"].includes(dest) || (req.headers.get("accept") || "").includes("text/html");
    const ticket = asPage ? null : await readTicket(new URL(req.url).pathname.slice(1), env.VIDEO_GATE_SECRET);
    if (!ticket) {
      return new Response("Видео тек сайтта ашылады.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    }

    const total = ticket.size;
    const header = req.headers.get("range");
    let start = 0;
    let end = total - 1;
    if (header) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
      const bad = !m || (m[1] === "" && m[2] === "");
      if (!bad && m[1] === "") start = Math.max(0, total - Number(m[2]));
      else if (!bad) {
        start = Number(m[1]);
        if (m[2] !== "") end = Math.min(end, Number(m[2]));
      }
      if (bad || start >= total || end < start) return new Response(null, { status: 416, headers: { "content-range": `bytes */${total}` } });
    }

    const headers = {
      "content-type": ticket.type,
      "content-length": String(end - start + 1),
      "accept-ranges": "bytes",
      "cache-control": "private, no-store",
      "content-disposition": "inline",
      "x-content-type-options": "nosniff",
    };
    if (header) headers["content-range"] = `bytes ${start}-${end}/${total}`;
    const status = header ? 206 : 200;
    if (req.method === "HEAD") return new Response(null, { status, headers });

    const file = await env.VIDEOS.get(ticket.key, { range: { offset: start, length: end - start + 1 } });
    if (!file) return new Response(null, { status: 404 });
    return new Response(file.body, { status, headers });
  },
};

/** Қолы дұрыс әрі мерзімі өтпеген билетті қайтарады, әйтпесе null. */
export async function readTicket(token, secret) {
  const [body, sign] = token.split(".");
  if (!body || !sign || !secret) return null;
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("HMAC", key, bytes(sign), enc.encode(body)))) return null;
    const t = JSON.parse(new TextDecoder().decode(bytes(body)));
    return typeof t.key === "string" && t.size > 0 && t.until > Date.now() / 1000 ? t : null;
  } catch {
    return null;
  }
}

function bytes(base64url) {
  return Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
