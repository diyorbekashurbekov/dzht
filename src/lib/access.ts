import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "./env";
import { getViewer, type Viewer } from "./auth/session";

/* ── Беттер үшін: рұқсат болмаса, басқа бетке жібереді ── */

export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/kiru");
  return v;
}

/** Әр қорғалған бет ең алдымен осыны шақырады. */
export async function requireCourse(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.hasAccess) redirect("/jabyq");
  return v;
}

export async function requireAdmin(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.isAdmin) redirect("/");
  return v;
}

/** Жарияланбаған материалды тек админ ғана көре алады. */
export function canSeeDrafts(v: Viewer): boolean {
  return v.isAdmin && v.preview !== "locked";
}

/* ── API мен server action үшін: қате қайтарады ── */

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function assertSameOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  if (origin && origin !== new URL(env.appUrl).origin) throw new HttpError(403, "Сұраныс бөгде сайттан келді");
}

export async function apiViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) throw new HttpError(401, "Алдымен аккаунтқа кіріңіз");
  return v;
}

export async function apiCourse(): Promise<Viewer> {
  const v = await apiViewer();
  if (!v.hasAccess) throw new HttpError(403, "Курс бұл аккаунтқа ашылмаған");
  return v;
}

export async function apiAdmin(): Promise<Viewer> {
  const v = await apiViewer();
  if (!v.isAdmin) throw new HttpError(403, "Бұл әрекет тек мұғалімге рұқсат етілген");
  return v;
}

type Ctx<P> = { params: Promise<P> };

/** API маршрутын орап, қателерді бірдей JSON түрінде қайтарады. */
export function route<P = Record<string, never>>(
  handler: (req: Request, params: P) => Promise<Response>,
): (req: Request, ctx: Ctx<P>) => Promise<Response> {
  return async (req, ctx) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") await assertSameOrigin();
      const res = await handler(req, await ctx.params);
      if (!res.headers.has("cache-control")) res.headers.set("cache-control", "private, no-store");
      return res;
    } catch (e) {
      // Көрермен бетті жауып кетті: жауап күтетін ешкім жоқ, қате емес.
      if (req.signal.aborted) return new Response(null, { status: 499 });
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      const message = e instanceof HttpError ? e.message : "Серверде қате болды. Бірден кейін қайталап көріңіз.";
      const extra = e instanceof HttpError ? e.extra : undefined;
      return Response.json({ error: message, ...extra }, { status, headers: { "cache-control": "private, no-store" } });
    }
  };
}
