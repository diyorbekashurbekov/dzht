import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { canSeeDrafts, HttpError } from "./access";
import type { Viewer } from "./auth/session";
import { db } from "./db";
import {
  attempts,
  blockProgress,
  materials,
  materialVersions,
  questions,
  settings,
  tests,
  topics,
  videoProgress,
  type MaterialKind,
} from "./db/schema";

export interface SyllabusItem {
  id: string;
  kind: MaterialKind;
  title: string;
  /** Видео: ұзақтығы. */
  durationSeconds: number | null;
  /** Блок: бет саны. Тест: сұрақ саны. */
  count: number | null;
  done: boolean;
  started: boolean;
  positionSeconds: number;
}

export interface SyllabusTopic {
  id: string;
  title: string;
  period: string;
  items: SyllabusItem[];
  doneCount: number;
}

/**
 * Оқушыға көрінетін бағдарлама: тек жарияланған және дайын материалдар.
 * Мұнда файл кілті, видео мекенжайы, сұрақ мәтіні жоқ, сондықтан жабық аккаунтқа да көрсетуге болады.
 */
export async function getSyllabus(viewer: Viewer): Promise<SyllabusTopic[]> {
  const rows = await db
    .select({
      topicId: topics.id,
      topicTitle: topics.title,
      period: topics.period,
      id: materials.id,
      kind: materials.kind,
      title: materials.title,
      durationSeconds: materialVersions.durationSeconds,
      pageCount: materialVersions.pageCount,
      versionStatus: materialVersions.status,
      questionCount: sql<number>`(
        select count(*)::int from ${questions} q join ${tests} t on t.id = q.test_id
        where t.material_id = ${materials.id} and q.deleted_at is null and q.is_complete
      )`,
    })
    .from(topics)
    .leftJoin(
      materials,
      and(eq(materials.topicId, topics.id), eq(materials.isPublished, true), isNull(materials.deletedAt)),
    )
    .leftJoin(materialVersions, eq(materialVersions.id, materials.currentVersionId))
    .where(and(eq(topics.isPublished, true), isNull(topics.deletedAt)))
    .orderBy(asc(topics.position), asc(topics.createdAt), asc(materials.position), asc(materials.createdAt));

  const progress = viewer.hasAccess ? await loadProgress(viewer.id) : emptyProgress;

  const out = new Map<string, SyllabusTopic>();
  for (const r of rows) {
    let topic = out.get(r.topicId);
    if (!topic) {
      topic = { id: r.topicId, title: r.topicTitle, period: r.period, items: [], doneCount: 0 };
      out.set(r.topicId, topic);
    }
    if (!r.id || !r.kind) continue;
    const ready = r.kind === "test" ? r.questionCount > 0 : r.versionStatus === "ready";
    if (!ready) continue;

    const video = progress.videos.get(r.id);
    const done =
      r.kind === "video"
        ? Boolean(video?.completedAt)
        : r.kind === "block"
          ? progress.blocksDone.has(r.id)
          : progress.testsDone.has(r.id);
    const started =
      r.kind === "video"
        ? (video?.positionSeconds ?? 0) > 0
        : r.kind === "block"
          ? progress.blocksStarted.has(r.id)
          : progress.testsStarted.has(r.id);
    topic.items.push({
      id: r.id,
      kind: r.kind,
      title: r.title ?? "",
      durationSeconds: r.kind === "video" ? r.durationSeconds : null,
      count: r.kind === "block" ? r.pageCount : r.kind === "test" ? r.questionCount : null,
      done,
      started,
      positionSeconds: clampPosition(video?.positionSeconds ?? 0, r.durationSeconds),
    });
    if (done) topic.doneCount++;
  }
  return [...out.values()];
}

/** Видео қысқарақ нұсқаға ауысса, сақталған уақыт оның соңынан асып кетпейді. */
export function clampPosition(position: number, duration: number | null | undefined): number {
  if (!duration) return position;
  return position >= duration ? Math.max(0, duration - 5) : position;
}

interface Progress {
  videos: Map<string, { positionSeconds: number; completedAt: Date | null; updatedAt: Date }>;
  blocksDone: Set<string>;
  blocksStarted: Set<string>;
  testsDone: Set<string>;
  testsStarted: Set<string>;
}
const emptyProgress: Progress = {
  videos: new Map(),
  blocksDone: new Set(),
  blocksStarted: new Set(),
  testsDone: new Set(),
  testsStarted: new Set(),
};

async function loadProgress(userId: string): Promise<Progress> {
  const [v, b, t] = await Promise.all([
    db.select().from(videoProgress).where(eq(videoProgress.userId, userId)),
    db.select().from(blockProgress).where(eq(blockProgress.userId, userId)),
    db
      .select({ materialId: tests.materialId, submittedAt: attempts.submittedAt })
      .from(attempts)
      .innerJoin(tests, eq(tests.id, attempts.testId))
      .where(and(eq(attempts.userId, userId), isNotNull(tests.materialId))),
  ]);
  return {
    videos: new Map(v.map((x) => [x.materialId, x])),
    blocksDone: new Set(b.filter((x) => x.completedAt).map((x) => x.materialId)),
    blocksStarted: new Set(b.map((x) => x.materialId)),
    testsDone: new Set(t.filter((x) => x.submittedAt).map((x) => x.materialId!)),
    testsStarted: new Set(t.map((x) => x.materialId!)),
  };
}

export interface ContinueTarget {
  item: SyllabusItem;
  topic: SyllabusTopic;
  resume: boolean;
}

/** Қайтып келген оқушының келесі қадамы: соңғы ашқан сабағы, ол біткен болса — одан кейінгісі. */
export async function getContinue(viewer: Viewer, syllabus: SyllabusTopic[]): Promise<ContinueTarget | null> {
  const flat = syllabus.flatMap((topic) => topic.items.map((item) => ({ topic, item })));
  if (flat.length === 0) return null;

  const recent = await db
    .select({ id: videoProgress.materialId, at: videoProgress.updatedAt })
    .from(videoProgress)
    .where(eq(videoProgress.userId, viewer.id))
    .orderBy(sql`${videoProgress.updatedAt} desc`)
    .limit(20);

  for (const r of recent) {
    const i = flat.findIndex((x) => x.item.id === r.id);
    if (i === -1) continue;
    if (!flat[i]!.item.done) return { ...flat[i]!, resume: flat[i]!.item.positionSeconds > 0 };
    const next = flat.slice(i + 1).find((x) => !x.item.done) ?? flat.find((x) => !x.item.done);
    return next ? { ...next, resume: next.item.kind === "video" && next.item.positionSeconds > 0 } : null;
  }
  const first = flat.find((x) => !x.item.done);
  return first ? { ...first, resume: false } : null;
}

export interface LoadedMaterial {
  id: string;
  kind: MaterialKind;
  title: string;
  topicId: string;
  topicTitle: string;
  isDraft: boolean;
  version: typeof materialVersions.$inferSelect | null;
}

async function queryMaterial(viewer: Viewer, id: string, kind: MaterialKind): Promise<LoadedMaterial | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({ m: materials, t: topics, v: materialVersions })
    .from(materials)
    .innerJoin(topics, eq(topics.id, materials.topicId))
    .leftJoin(materialVersions, eq(materialVersions.id, materials.currentVersionId))
    .where(and(eq(materials.id, id), eq(materials.kind, kind), isNull(materials.deletedAt), isNull(topics.deletedAt)))
    .limit(1);
  if (!row) return null;
  const published = row.m.isPublished && row.t.isPublished;
  if (!published && !canSeeDrafts(viewer)) return null;
  return {
    id: row.m.id,
    kind: row.m.kind,
    title: row.m.title,
    topicId: row.t.id,
    topicTitle: row.t.title,
    isDraft: !published,
    version: row.v?.status === "ready" ? row.v : null,
  };
}

/** Бет үшін: табылмаса — 404. Шақырмас бұрын requireCourse() міндетті. */
export async function getMaterial(viewer: Viewer, id: string, kind: MaterialKind): Promise<LoadedMaterial> {
  return (await queryMaterial(viewer, id, kind)) ?? notFound();
}

/** API үшін: табылмаса — HttpError 404. */
export async function apiMaterial(viewer: Viewer, id: string, kind: MaterialKind): Promise<LoadedMaterial> {
  const m = await queryMaterial(viewer, id, kind);
  if (!m) throw new HttpError(404, "Материал табылмады");
  return m;
}

export async function getSettings(): Promise<{ contactUrl: string }> {
  const rows = await db.select().from(settings).where(inArray(settings.key, ["contactUrl"]));
  return { contactUrl: rows.find((r) => r.key === "contactUrl")?.value ?? "" };
}

export function materialHref(kind: MaterialKind, id: string): string {
  return kind === "video" ? `/sabaq/${id}` : kind === "block" ? `/blok/${id}` : `/test/${id}`;
}
