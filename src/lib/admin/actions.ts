"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiAdmin, HttpError } from "../access";
import { PREVIEW_COOKIE } from "../auth/session";
import { db } from "../db";
import { accessGrants, materials, materialVersions, settings, tests, topics, type MaterialKind, type Zone } from "../db/schema";
import { emailKey, isValidEmail } from "../email";
import { env } from "../env";
import { testReadiness } from "./queries";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const UUID = /^[0-9a-f-]{36}$/i;
function assertId(id: string) {
  if (!UUID.test(id)) throw new HttpError(400, "Нөмір қате");
}
function text(raw: unknown, max: number, emptyMessage: string): string {
  const v = String(raw ?? "").trim().slice(0, max);
  if (!v) throw new HttpError(400, emptyMessage);
  return v;
}

/** Әр әрекет ең алдымен админді тексереді, қатені түсінікті мәтінмен қайтарады. */
async function admin<T>(fn: (adminId: string) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const v = await apiAdmin();
    const data = await fn(v.id);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    if (e instanceof HttpError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Сақталмады. Бірден кейін қайталап көріңіз." };
  }
}

/* ── Тақырыптар ── */

export async function createTopic(title: string) {
  return admin(async () => {
    const t = text(title, 200, "Тақырып атауын жазыңыз");
    const [row] = await db
      .insert(topics)
      .values({ title: t, position: sql`(select coalesce(max(position), 0) + 1 from topics)` })
      .returning({ id: topics.id });
    return row!.id;
  });
}

export async function updateTopic(id: string, title: string, period: string) {
  return admin(async () => {
    assertId(id);
    await db
      .update(topics)
      .set({ title: text(title, 200, "Тақырып атауын жазыңыз"), period: period.trim().slice(0, 80) })
      .where(eq(topics.id, id));
  });
}

export async function publishTopic(id: string, on: boolean) {
  return admin(async () => {
    assertId(id);
    await db.update(topics).set({ isPublished: on }).where(eq(topics.id, id));
  });
}

/** Тақырып толық өшірілмейді, тек жасырылады: оқушылардың нәтижесі сақталады. */
export async function deleteTopic(id: string) {
  return admin(async () => {
    assertId(id);
    await db.update(topics).set({ deletedAt: new Date(), isPublished: false }).where(eq(topics.id, id));
  });
}

async function reorder(table: typeof topics | typeof materials | typeof tests, ids: string[]) {
  ids.forEach(assertId);
  await db.transaction(async (tx) => {
    for (const [i, id] of ids.entries()) await tx.update(table).set({ position: i + 1 }).where(eq(table.id, id));
  });
}
export async function reorderTopics(ids: string[]) {
  return admin(() => reorder(topics, ids));
}
export async function reorderMaterials(ids: string[]) {
  return admin(() => reorder(materials, ids));
}
export async function reorderMocks(ids: string[]) {
  return admin(() => reorder(tests, ids));
}

/* ── Материалдар ── */

export async function createMaterial(topicId: string, kind: MaterialKind, title: string) {
  return admin(async () => {
    assertId(topicId);
    if (!["video", "block", "test"].includes(kind)) throw new HttpError(400, "Материал түрі қате");
    const name = text(title, 200, "Атауын жазыңыз");
    return db.transaction(async (tx) => {
      const [m] = await tx
        .insert(materials)
        .values({
          topicId,
          kind,
          title: name,
          position: sql`(select coalesce(max(position), 0) + 1 from materials where topic_id = ${topicId})`,
        })
        .returning({ id: materials.id });
      if (kind === "test") await tx.insert(tests).values({ kind: "topic", materialId: m!.id, title: name });
      return m!.id;
    });
  });
}

export async function renameMaterial(id: string, title: string) {
  return admin(async () => {
    assertId(id);
    await db.update(materials).set({ title: text(title, 200, "Атауын жазыңыз") }).where(eq(materials.id, id));
  });
}

export async function publishMaterial(id: string, on: boolean) {
  return admin(async () => {
    assertId(id);
    if (on) {
      const [m] = await db.select().from(materials).where(eq(materials.id, id)).limit(1);
      if (!m) throw new HttpError(404, "Материал табылмады");
      if (m.kind === "test") {
        const [t] = await db.select({ id: tests.id }).from(tests).where(eq(tests.materialId, id)).limit(1);
        await assertTestReady(t?.id ?? "");
      } else if (!m.currentVersionId) {
        throw new HttpError(400, m.kind === "video" ? "Алдымен видео жүктеңіз" : "Алдымен Word файлын жүктеңіз");
      }
    }
    await db.update(materials).set({ isPublished: on }).where(eq(materials.id, id));
  });
}

/** Тақырыптың дайын материалдарын бір басқанда ашады. Дайын емесі жасырын қалады. */
export async function publishAll(topicId: string) {
  return admin(async () => {
    assertId(topicId);
    const rows = await db
      .select({ id: materials.id, kind: materials.kind, title: materials.title, status: materialVersions.status, testId: tests.id })
      .from(materials)
      .leftJoin(materialVersions, eq(materialVersions.id, materials.currentVersionId))
      .leftJoin(tests, eq(tests.materialId, materials.id))
      .where(and(eq(materials.topicId, topicId), eq(materials.isPublished, false), isNull(materials.deletedAt)));
    const skipped: string[] = [];
    for (const m of rows) {
      if (m.kind === "test") {
        const r = await testReadiness(m.testId ?? "");
        if (r.total === 0) continue;
        if (r.incomplete.length > 0) {
          skipped.push(m.title);
          continue;
        }
      } else if (m.status !== "ready") continue;
      await db.update(materials).set({ isPublished: true }).where(eq(materials.id, m.id));
    }
    await db.update(topics).set({ isPublished: true }).where(eq(topics.id, topicId));
    return { skipped };
  });
}

export async function deleteMaterial(id: string) {
  return admin(async () => {
    assertId(id);
    await db.update(materials).set({ deletedAt: new Date(), isPublished: false }).where(eq(materials.id, id));
  });
}

/** Жаңа файлды қосады немесе ескісін ауыстырады. Материал id-і өзгермейді, прогресс сақталады. */
export async function applyVersion(versionId: string) {
  return admin(async () => {
    assertId(versionId);
    const [v] = await db.select().from(materialVersions).where(eq(materialVersions.id, versionId)).limit(1);
    if (!v || v.status !== "ready") throw new HttpError(400, "Файл әлі дайын емес");
    await db.update(materials).set({ currentVersionId: v.id }).where(eq(materials.id, v.materialId));
  });
}

export async function setCameraZone(versionId: string, zone: Zone | null) {
  return admin(async () => {
    assertId(versionId);
    const ok =
      zone === null ||
      ([zone.x, zone.y, zone.w, zone.h].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
        zone.x + zone.w <= 1.001 &&
        zone.y + zone.h <= 1.001);
    if (!ok) throw new HttpError(400, "Камера аймағы қате белгіленген");
    await db.update(materialVersions).set({ cameraZone: zone }).where(eq(materialVersions.id, versionId));
  });
}

/* ── ДЖТ нұсқалары ── */

async function assertTestReady(testId: string) {
  const r = await testReadiness(testId);
  if (r.total === 0) throw new HttpError(400, "Алдымен сұрақ қосыңыз");
  if (r.incomplete.length > 0) {
    throw new HttpError(400, `Мына сұрақтардың кілті толық емес: ${r.incomplete.join(", ")}`);
  }
}

export async function createMock(title: string) {
  return admin(async () => {
    const [row] = await db
      .insert(tests)
      .values({
        kind: "mock",
        title: text(title, 200, "Нұсқа атауын жазыңыз"),
        position: sql`(select coalesce(max(position), 0) + 1 from tests where kind = 'mock')`,
      })
      .returning({ id: tests.id });
    return row!.id;
  });
}

export async function publishMock(id: string, on: boolean) {
  return admin(async () => {
    assertId(id);
    if (on) await assertTestReady(id);
    await db
      .update(tests)
      .set({ isPublished: on })
      .where(and(eq(tests.id, id), eq(tests.kind, "mock")));
  });
}

export async function deleteMock(id: string) {
  return admin(async () => {
    assertId(id);
    await db
      .update(tests)
      .set({ deletedAt: new Date(), isPublished: false })
      .where(and(eq(tests.id, id), eq(tests.kind, "mock")));
  });
}

/* ── Оқушылар ── */

export async function grantAccess(email: string, note = "") {
  return admin(async (adminId) => {
    if (!isValidEmail(email)) throw new HttpError(400, "Gmail мекенжайын толық жазыңыз, мысалы: aigerim@gmail.com");
    const key = emailKey(email);
    if (key === env.adminEmailKey) throw new HttpError(400, "Бұл сіздің админ аккаунтыңыз, оған рұқсат керек емес");
    const clean = note.trim().slice(0, 200);
    await db
      .insert(accessGrants)
      .values({ email: email.trim().toLowerCase(), emailKey: key, note: clean, grantedBy: adminId })
      .onConflictDoUpdate({
        target: accessGrants.emailKey,
        set: {
          revokedAt: null,
          grantedAt: new Date(),
          grantedBy: adminId,
          ...(clean ? { note: clean } : {}),
        },
      });
  });
}

export async function revokeAccess(email: string) {
  return admin(async () => {
    await db
      .update(accessGrants)
      .set({ revokedAt: new Date() })
      .where(and(eq(accessGrants.emailKey, emailKey(email)), isNull(accessGrants.revokedAt)));
  });
}

export async function saveContact(url: string) {
  return admin(async () => {
    const v = url.trim();
    if (v && !/^https:\/\/\S+$/.test(v)) throw new HttpError(400, "Сілтеме https:// деп басталуы керек");
    await db
      .insert(settings)
      .values({ key: "contactUrl", value: v })
      .onConflictDoUpdate({ target: settings.key, set: { value: v } });
  });
}

/* ── Оқушы ретінде көру ── */

export async function setPreview(mode: "open" | "locked" | "off", to: string) {
  await apiAdmin();
  const jar = await cookies();
  if (mode === "off") jar.delete(PREVIEW_COOKIE);
  else jar.set(PREVIEW_COOKIE, mode, { httpOnly: true, sameSite: "lax", secure: env.isHttps, path: "/" });
  revalidatePath("/", "layout");
  redirect(to.startsWith("/") && !to.startsWith("//") ? to : "/");
}
