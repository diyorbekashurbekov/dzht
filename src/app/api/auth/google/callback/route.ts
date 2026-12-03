import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { FLOW_COOKIE, safeNext } from "@/lib/auth/flow";
import { finishGoogle, type FlowSecrets } from "@/lib/auth/google";
import { signIn } from "@/lib/auth/session";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const jar = await cookies();
  const raw = jar.get(FLOW_COOKIE)?.value;
  const go = (path: string) => {
    const res = NextResponse.redirect(`${env.appUrl}${path}`);
    res.cookies.set(FLOW_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    res.headers.set("cache-control", "no-store");
    return res;
  };

  if (q.get("error")) return go("/kiru?qate=bas-tartyldy");
  if (!raw) return go("/kiru?qate=uaqyt");

  let flow: FlowSecrets;
  try {
    flow = JSON.parse(raw) as FlowSecrets;
  } catch {
    return go("/kiru?qate=uaqyt");
  }
  const code = q.get("code");
  if (!code || !flow.state || q.get("state") !== flow.state) return go("/kiru?qate=uaqyt");

  try {
    await signIn(await finishGoogle(code, flow));
  } catch (e) {
    const unverified = e instanceof Error && e.message === "UNVERIFIED";
    if (!unverified) console.error("Google арқылы кіру сәтсіз:", e);
    return go(unverified ? "/kiru?qate=rastalmagan" : "/kiru?qate=google");
  }
  return go(safeNext(flow.next));
}
