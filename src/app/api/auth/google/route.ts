import { NextResponse } from "next/server";
import { beginGoogle } from "@/lib/auth/google";
import { FLOW_COOKIE, safeNext } from "@/lib/auth/flow";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  const { url, flow } = beginGoogle(next);
  const res = NextResponse.redirect(url);
  res.cookies.set(FLOW_COOKIE, JSON.stringify(flow), {
    httpOnly: true,
    secure: env.isHttps,
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 600,
  });
  res.headers.set("cache-control", "no-store");
  return res;
}
