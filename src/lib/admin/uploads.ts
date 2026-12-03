import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { HttpError } from "../access";
import { db } from "../db";
import { assets, documentPages, materials, materialVersions, tests, uploads } from "../db/schema";
import { convertDocx } from "../docx/convert";
import { readDocx } from "../docx/lines";
import { parseQuestions } from "../docx/parse-questions";
import type { EditorItem } from "../assess/types";
import { sniffImage } from "../image";
import { PART_SIZE, storage } from "../storage";

const GB = 1024 ** 3;
const MB = 1024 ** 2;
export const VIDEO_TYPES: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4",
  // iPhone-ның .mov файлының іші MP4-пен бірдей. «quicktime» деп берсек, Firefox ашпайды.
  mov: "video/mp4",
  webm: "video/webm" };
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export interface StartUpload {
  purpose: "video" | "block" | "import";
  targetId: string;
  fileName: string;
  size: number;
}

export async function startUpload(input: StartUpload) {
  const ext = input.fileName.split(".").pop()?.toLowerCase() ?? "";
  const isVideo = input.purpose === "video";
  if (isVideo && !VIDEO_TYPES[ext]) throw new HttpError(400, "Видеоны MP4 форматында жүктеңіз");
  if (!isVideo && ext !== "docx") {
    throw new HttpError(400, ext === "doc" ? "Ескі .doc файлы. Word-та «Басқаша сақтау» арқылы .docx етіп сақтаңыз" : "Тек .docx файлы қабылданады");
  }
  const max = isVideo ? 10 * GB : 60 * MB;
  if (input.size <= 0 || input.size > max) throw new HttpError(400, isVideo ? "Видео 10 ГБ-тан аспауы керек" : "Word файлы 60 МБ-тан аспауы керек");

  const again = isVideo ? await resumable(input) : null;
  if (again) return again;

  const contentType = isVideo ? VIDEO_TYPES[ext]! : DOCX;
  let versionId: string | null = null;
  let testId: string | null = null;
  const key = `${input.purpose}/${randomUUID()}.${ext}`;

  if (input.purpose === "import") {
    const [t] = await db.select({ id: tests.id }).from(tests).where(eq(tests.id, input.targetId)).limit(1);
    if (!t) throw new HttpError(404, "Тест табылмады");
    testId = t.id;
  } else {
    const [m] = await db
      .select({ id: materials.id })
      .from(materials)
      .where(and(eq(materials.id, input.targetId), eq(materials.kind, input.purpose), isNull(materials.deletedAt)))
      .limit(1);
    if (!m) throw new HttpError(404, "Материал табылмады");
    const [v] = await db
      .insert(materialVersions)
      .values({ materialId: m.id, storageKey: key, originalName: input.fileName.slice(0, 200), contentType, sizeBytes: input.size })
      .returning({ id: materialVersions.id });
    versionId = v!.id;
  }

  const multipartId = await storage().startMultipart(key, contentType);
  const [u] = await db
    .insert(uploads)
    .values({ purpose: input.purpose, storageKey: key, multipartId, versionId, testId, sizeBytes: input.size })
    .returning({ id: uploads.id });
  return { uploadId: u!.id, partSize: PART_SIZE, partCount: Math.ceil(input.size / PART_SIZE), versionId, done: [] as number[] };
}

const partLength = (size: number, n: number) => Math.min(PART_SIZE, size - (n - 1) * PART_SIZE);

/** R2 аяқталмаған жүктеуді 7 күннен кейін өшіреді, сондықтан одан ертерек тоқтаймыз. */
const RESUME_DAYS = 6;

async function unfinished(materialId: string) {
  return db
    .select({ id: uploads.id, key: uploads.storageKey, multipartId: uploads.multipartId, size: uploads.sizeBytes, versionId: uploads.versionId, name: materialVersions.originalName })
    .from(uploads)
    .innerJoin(materialVersions, eq(materialVersions.id, uploads.versionId))
    .where(
      and(
        eq(materialVersions.materialId, materialId),
        eq(materialVersions.status, "uploading"),
        isNull(uploads.completedAt),
        gt(uploads.createdAt, sql`now() - make_interval(days => ${RESUME_DAYS})`),
      ),
    )
    .orderBy(desc(uploads.createdAt));
}

async function doneParts(u: { key: string; multipartId: string; size: number }): Promise<number[] | null> {
  const parts = await storage().listParts(u.key, u.multipartId);
  return parts ? parts.filter((p) => p.size === partLength(u.size, p.n)).map((p) => p.n) : null;
}

/** Сол файл қайта таңдалса, жүктеу тоқтаған жерінен жалғасады. Басқа файл болса, ескі жартысы өшіріледі. */
async function resumable(input: StartUpload) {
  const name = input.fileName.slice(0, 200);
  let found: { id: string; versionId: string | null; done: number[] } | null = null;
  for (const u of await unfinished(input.targetId)) {
    const done: number[] | null = !found && u.name === name && u.size === input.size ? await doneParts(u) : null;
    if (done) found = { id: u.id, versionId: u.versionId, done };
    else await abortUpload(u.id);
  }
  return found
    ? { uploadId: found.id, partSize: PART_SIZE, partCount: Math.ceil(input.size / PART_SIZE), versionId: found.versionId, done: found.done }
    : null;
}

/** Материал бетіне: жартылай жүктеліп қалған файл. */
export async function stalledUpload(materialId: string): Promise<{ name: string; percent: number } | null> {
  const [u] = await unfinished(materialId);
  if (!u) return null;
  const done = await doneParts(u).catch(() => null);
  if (!done) return null;
  return { name: u.name, percent: Math.floor((done.reduce((a, n) => a + partLength(u.size, n), 0) / u.size) * 100) };
}

export async function loadUpload(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Жүктеу табылмады");
  const [u] = await db.select().from(uploads).where(eq(uploads.id, id)).limit(1);
  if (!u) throw new HttpError(404, "Жүктеу табылмады");
  return u;
}

export async function partUrl(id: string, part: number) {
  const u = await loadUpload(id);
  if (u.completedAt) throw new HttpError(409, "Жүктеу аяқталған");
  if (!Number.isInteger(part) || part < 1 || part > Math.ceil(u.sizeBytes / PART_SIZE)) throw new HttpError(400, "Бөлік нөмірі қате");
  return storage().partUrl(u.storageKey, u.multipartId, part, u.id);
}

export type CompleteResult =
  | { kind: "video"; versionId: string }
  | { kind: "block"; versionId: string; pageCount: number; warnings: string[] }
  | { kind: "import"; items: EditorItem[] };

const HEVC_NOTE =
  "Видео HEVC (H.265) форматында. Жаңа телефондар ашады, бірақ ескі компьютерлер мен Android телефондар ашпауы мүмкін. Сенімді болу үшін H.264 форматында сақтап, қайта жүктеңіз.";

export async function completeUpload(id: string, durationSeconds: number | null, hevc = false): Promise<CompleteResult> {
  const u = await loadUpload(id);
  if (u.completedAt) {
    // Жауап жолда жоғалса, браузер қайта сұрайды: бітіп қойған видеоға қате көрсетпейміз.
    if (u.purpose === "video" && u.versionId) return { kind: "video", versionId: u.versionId };
    throw new HttpError(409, "Жүктеу аяқталған");
  }
  // Файл алдыңғы әрекетте-ақ жиналып қойған болуы мүмкін: сондықтан қатеден бұрын көлемін тексереміз.
  let size: number;
  try {
    await storage().finishMultipart(u.storageKey, u.multipartId);
    size = await storage().size(u.storageKey);
  } catch (e) {
    size = await storage().size(u.storageKey).catch(() => -1);
    if (size !== u.sizeBytes) throw e;
  }
  if (size !== u.sizeBytes) {
    await storage().remove(u.storageKey);
    await fail(u.versionId, "Файл толық жүктелмеді");
    throw new HttpError(400, "Файл толық жүктелмеді. Қайта жүктеп көріңіз.");
  }
  await db.update(uploads).set({ completedAt: new Date() }).where(eq(uploads.id, id));

  if (u.purpose === "video") {
    // Камера орны бұрынғы видеодан көшіріледі: мұғалім әдетте бір жерде отырады.
    const [old] = await db
      .select({ zone: materialVersions.cameraZone })
      .from(materials)
      .innerJoin(materialVersions, eq(materialVersions.id, materials.currentVersionId))
      .where(eq(materials.id, sql`(select material_id from material_versions where id = ${u.versionId})`))
      .limit(1);
    await db
      .update(materialVersions)
      .set({ status: "ready", sizeBytes: size, durationSeconds, cameraZone: old?.zone ?? null, warnings: hevc ? [HEVC_NOTE] : [] })
      .where(eq(materialVersions.id, u.versionId!));
    await useAsFirst(u.versionId!);
    return { kind: "video", versionId: u.versionId! };
  }
  if (u.purpose === "block") return processBlock(u.versionId!, u.storageKey);
  return processImport(u.testId!, u.storageKey);
}

export async function abortUpload(id: string) {
  const u = await loadUpload(id);
  if (u.completedAt) return;
  await storage().abortMultipart(u.storageKey, u.multipartId).catch(() => {});
  if (u.versionId) await db.delete(materialVersions).where(eq(materialVersions.id, u.versionId));
  else await db.delete(uploads).where(eq(uploads.id, id));
}

async function fail(versionId: string | null, error: string) {
  if (versionId) await db.update(materialVersions).set({ status: "failed", error }).where(eq(materialVersions.id, versionId));
}

/** Алғашқы файл бірден ағымдағы нұсқа болады. Кейінгілерін мұғалім қарап шығып, өзі қолданады. */
async function useAsFirst(versionId: string) {
  const [v] = await db.select({ m: materialVersions.materialId }).from(materialVersions).where(eq(materialVersions.id, versionId)).limit(1);
  if (!v) return;
  await db
    .update(materials)
    .set({ currentVersionId: versionId })
    .where(and(eq(materials.id, v.m), isNull(materials.currentVersionId)));
}

async function processBlock(versionId: string, key: string): Promise<CompleteResult> {
  await db.update(materialVersions).set({ status: "processing" }).where(eq(materialVersions.id, versionId));
  try {
    const { pages, warnings } = await convertDocx(await storage().get(key), async (data, type) => {
      const [a] = await db.insert(assets).values({ storageKey: `blocks/${versionId}/${randomUUID()}`, contentType: type, versionId }).returning();
      await storage().put(a!.storageKey, data, type);
      return a!.id;
    });
    await db.transaction(async (tx) => {
      await tx.insert(documentPages).values(pages.map((html, i) => ({ versionId, pageNo: i + 1, html })));
      await tx.update(materialVersions).set({ status: "ready", pageCount: pages.length, warnings }).where(eq(materialVersions.id, versionId));
    });
    await useAsFirst(versionId);
    return { kind: "block", versionId, pageCount: pages.length, warnings };
  } catch (e) {
    console.error(e);
    const message = e instanceof Error && /[ӘҒҚҢӨҰҮҺІа-я]/i.test(e.message) ? e.message : "Word файлын оқу мүмкін болмады";
    await fail(versionId, message);
    throw new HttpError(400, message);
  }
}

async function processImport(testId: string, key: string): Promise<CompleteResult> {
  try {
    const { blocks, images } = await readDocx(await storage().get(key));
    const { items, imageRefs } = parseQuestions(blocks);
    if (items.length === 0) throw new HttpError(400, "Файлдан сұрақ табылмады. Сұрақтар «1. …», жауаптар «A) …» түрінде жазылуы керек.");
    const ids = new Map<string, string>();
    for (const rid of new Set(Object.values(imageRefs))) {
      const img = images.get(rid);
      const type = img ? sniffImage(img.data) : null;
      if (!img || !type) continue;
      const [a] = await db.insert(assets).values({ storageKey: `tests/${testId}/${randomUUID()}`, contentType: type, testId }).returning();
      await storage().put(a!.storageKey, img.data, type);
      ids.set(rid, a!.id);
    }
    for (const it of items) {
      for (const q of it.kind === "question" ? [it.question] : it.questions) {
        const rid = imageRefs[q.id];
        if (rid) q.imageId = ids.get(rid) ?? null;
      }
    }
    return { kind: "import", items };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error(e);
    throw new HttpError(400, e instanceof Error && /[а-яәғқңөұүһі]/i.test(e.message) ? e.message : "Word файлын оқу мүмкін болмады");
  } finally {
    await storage().remove(key).catch(() => {});
  }
}
