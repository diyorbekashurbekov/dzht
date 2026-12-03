import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "../db";
import { accessGrants, sessions, users } from "../db/schema";
import { emailKey } from "../email";
import { env } from "../env";
import type { GoogleIdentity } from "./google";

const DAY = 86_400_000;
const SESSION_DAYS = 30;

const cookieName = () => (env.isHttps ? "__Host-dzht" : "dzht");
export const PREVIEW_COOKIE = "dzht_preview";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export type PreviewMode = "open" | "locked" | null;

export interface Viewer {
  id: string;
  email: string;
  name: string;
  /** Нақты админ бе (preview режиміне қарамайды). */
  isAdmin: boolean;
  /** Курс материалдары ашық па. Admin + preview=locked болса — жабық. */
  hasAccess: boolean;
  preview: PreviewMode;
}

export async function signIn(identity: GoogleIdentity): Promise<void> {
  const key = emailKey(identity.email);
  const [user] = await db
    .insert(users)
    .values({ googleSub: identity.sub, email: identity.email, emailKey: key, name: identity.name })
    .onConflictDoUpdate({
      target: users.googleSub,
      set: { email: identity.email, emailKey: key, name: identity.name, lastSeenAt: new Date() },
    })
    .returning({ id: users.id });

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
  await db.insert(sessions).values({ tokenHash: hash(token), userId: user!.id, expiresAt });
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));

  (await cookies()).set(cookieName(), token, {
    httpOnly: true,
    secure: env.isHttps,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(cookieName())?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hash(token)));
  jar.delete(cookieName());
  jar.delete(PREVIEW_COOKIE);
}

/**
 * Әр сұраныста дерекқордан қайта тексеріледі, сондықтан рұқсатты жапқанда
 * оқушының ашық тұрған беті де бірден жұмысын тоқтатады.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const jar = await cookies();
  const token = jar.get(cookieName())?.value;
  if (!token) return null;

  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      emailKey: users.emailKey,
      name: users.name,
      lastSeenAt: users.lastSeenAt,
      grantId: accessGrants.id,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(accessGrants, and(eq(accessGrants.emailKey, users.emailKey), isNull(accessGrants.revokedAt)))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;

  if (Date.now() - row.lastSeenAt.getTime() > 10 * 60_000) {
    await db
      .update(users)
      .set({ lastSeenAt: sql`now()` })
      .where(eq(users.id, row.id));
  }

  const isAdmin = row.emailKey === env.adminEmailKey;
  const p = jar.get(PREVIEW_COOKIE)?.value;
  const preview: PreviewMode = isAdmin && (p === "open" || p === "locked") ? p : null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    isAdmin,
    hasAccess: isAdmin ? preview !== "locked" : row.grantId !== null,
    preview,
  };
});
