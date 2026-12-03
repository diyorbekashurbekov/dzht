import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { env } from "../env";

interface Provider {
  authorize: string;
  token: string;
  jwks: string;
  issuers: string[];
}

function provider(): Provider {
  const mock = env.mockGoogleIssuer;
  if (mock) {
    return { authorize: `${mock}/authorize`, token: `${mock}/token`, jwks: `${mock}/jwks`, issuers: [mock] };
  }
  return {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    jwks: "https://www.googleapis.com/oauth2/v3/certs",
    issuers: ["https://accounts.google.com", "accounts.google.com"],
  };
}

const redirectUri = () => `${env.appUrl}/api/auth/google/callback`;
const b64 = (n: number) => randomBytes(n).toString("base64url");

export interface FlowSecrets {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
}

export function beginGoogle(next: string): { url: string; flow: FlowSecrets } {
  const flow: FlowSecrets = { state: b64(24), nonce: b64(24), verifier: b64(48), next };
  const url = new URL(provider().authorize);
  url.search = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), flow };
}

export interface GoogleIdentity {
  sub: string;
  email: string;
  name: string;
}

let jwksCache: { url: string; keys: ReturnType<typeof createRemoteJWKSet> } | null = null;

export async function finishGoogle(code: string, flow: FlowSecrets): Promise<GoogleIdentity> {
  const p = provider();
  const res = await fetch(p.token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: redirectUri(),
      code_verifier: flow.verifier,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google кодты қабылдамады (${res.status})`);
  const { id_token } = (await res.json()) as { id_token?: string };
  if (!id_token) throw new Error("Google id_token қайтармады");

  if (jwksCache?.url !== p.jwks) jwksCache = { url: p.jwks, keys: createRemoteJWKSet(new URL(p.jwks)) };
  const { payload } = await jwtVerify(id_token, jwksCache.keys, {
    issuer: p.issuers,
    audience: env.googleClientId,
  });

  if (payload.nonce !== flow.nonce) throw new Error("nonce сәйкес емес");
  if (payload.email_verified !== true) throw new Error("UNVERIFIED");
  if (typeof payload.email !== "string" || typeof payload.sub !== "string") throw new Error("Google email қайтармады");
  return {
    sub: payload.sub,
    email: payload.email.toLowerCase(),
    name: typeof payload.name === "string" ? payload.name : "",
  };
}
