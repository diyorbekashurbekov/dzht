// Компьютерде тексеруге арналған жалған Google кіру сервері.
// Шын OAuth қадамдарын қайталайды: code, PKCE, state, nonce, қол қойылған id_token.
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

export async function startMockGoogle(port = 4100) {
  const issuer = `http://localhost:${port}`;
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "mock", alg: "RS256", use: "sig" };
  const codes = new Map();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, issuer);
    const json = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };

    if (url.pathname === "/jwks") return json(200, { keys: [jwk] });

    if (url.pathname === "/authorize" && !url.searchParams.has("email")) {
      const hidden = [...url.searchParams]
        .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
        .join("");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(`<!doctype html><html lang="kk"><meta name="viewport" content="width=device-width">
<title>Сынақ Google</title><body style="font:16px system-ui;max-width:360px;margin:15vh auto;padding:0 20px">
<h1 style="font-size:20px">Сынақ Google (тек осы компьютерде)</h1>
<form action="/authorize">${hidden}
<label>Email<br><input name="email" type="email" required style="width:100%;padding:12px;font-size:16px"></label>
<p><label><input type="checkbox" name="unverified" value="1"> email расталмаған</label></p>
<button style="padding:12px 20px;font-size:16px">Кіру</button></form>`);
    }

    if (url.pathname === "/authorize") {
      const q = url.searchParams;
      const code = randomBytes(16).toString("hex");
      codes.set(code, {
        email: q.get("email"),
        verified: !q.has("unverified"),
        nonce: q.get("nonce"),
        challenge: q.get("code_challenge"),
        aud: q.get("client_id"),
        redirect: q.get("redirect_uri"),
      });
      const back = new URL(q.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", q.get("state"));
      res.writeHead(302, { location: back.toString() });
      return res.end();
    }

    if (url.pathname === "/token" && req.method === "POST") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = new URLSearchParams(raw);
      const c = codes.get(body.get("code"));
      codes.delete(body.get("code"));
      const challenge = createHash("sha256").update(body.get("code_verifier") ?? "").digest("base64url");
      if (!c || c.challenge !== challenge || c.redirect !== body.get("redirect_uri")) {
        return json(400, { error: "invalid_grant" });
      }
      const id_token = await new SignJWT({
        email: c.email,
        email_verified: c.verified,
        name: c.email.split("@")[0],
        nonce: c.nonce,
      })
        .setProtectedHeader({ alg: "RS256", kid: "mock" })
        .setIssuer(issuer)
        .setAudience(c.aud)
        .setSubject(`mock-${createHash("sha1").update(c.email.toLowerCase()).digest("hex")}`)
        .setIssuedAt()
        .setExpirationTime("10m")
        .sign(privateKey);
      return json(200, { id_token });
    }

    json(404, { error: "not_found" });
  });

  await new Promise((r) => server.listen(port, r));
  return { issuer, close: () => server.close() };
}
