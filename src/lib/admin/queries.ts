import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import {
  accessGrants,
  attempts,
  materials,
  materialVersions,
  questionKeys,
  questions,
  passages,
  tests,
  topics,
  uploads,
  users,
  videoProgress,
  type MaterialKind,
} from "../db/schema";
import { emailKey } from "../email";
import { env } from "../env";
import { isMatching, type EditorItem, type EditorQuestion, type EditorTest } from "../assess/types";

/** Тесттегі сұрақ саны және кілті толық емес сұрақтардың нөмірлері. */
export async function testReadiness(testId: string): Promise<{ total: number; incomplete: number[] }> {
  if (!/^[0-9a-f-]{36}$/i.test(testId)) return { total: 0, incomplete: [] };
  const rows = await db
    .select({ ok: questions.isComplete })
    .from(questions)
    .where(and(eq(questions.testId, testId), isNull(questions.deletedAt)))
    .orderBy(asc(questions.position));
  return { total: rows.length, incomplete: rows.flatMap((r, i) => (r.ok ? [] : [i + 1])) };
}

export interface AdminTopicRow {
  id: string;
  title: string;
  period: string;
  isPublished: boolean;
  videos: number;
  blocks: number;
  tests: number;
  drafts: number;
  /** Файлы әлі жүктелмеген материалдар. */
  empty: number;
}

export async function adminTopics(): Promise<AdminTopicRow[]> {
  return db
    .select({
      id: topics.id,
      title: topics.title,
      period: topics.period,
      isPublished: topics.isPublished,
      videos: sql<number>`count(*) filter (where ${materials.kind} = 'video')::int`,
      blocks: sql<number>`count(*) filter (where ${materials.kind} = 'block')::int`,
      tests: sql<number>`count(*) filter (where ${materials.kind} = 'test')::int`,
      drafts: sql<number>`count(*) filter (where ${materials.id} is not null and not ${materials.isPublished})::int`,
      empty: sql<number>`count(*) filter (where ${materials.kind} in ('video', 'block') and ${materials.currentVersionId} is null)::int`,
    })
    .from(topics)
    .leftJoin(materials, and(eq(materials.topicId, topics.id), isNull(materials.deletedAt)))
    .where(isNull(topics.deletedAt))
    .groupBy(topics.id)
    .orderBy(asc(topics.position), asc(topics.createdAt));
}

export interface AdminOverview {
  seconds: number;
  videos: number;
  blocks: number;
  questions: number;
  bytes: number;
}

/** Курстың қазіргі көлемі. Қойма көлеміне ауыстырылған ескі файлдар да кіреді. */
export async function adminOverview(): Promise<AdminOverview> {
  const alive = and(isNull(materials.deletedAt), isNull(topics.deletedAt));
  const [[m], [q], [b]] = await Promise.all([
    db
      .select({
        videos: sql<number>`count(*) filter (where ${materials.kind} = 'video')::int`,
        blocks: sql<number>`count(*) filter (where ${materials.kind} = 'block')::int`,
        seconds: sql<number>`coalesce(sum(${materialVersions.durationSeconds}) filter (where ${materials.kind} = 'video'), 0)::float`,
      })
      .from(materials)
      .innerJoin(topics, eq(topics.id, materials.topicId))
      .innerJoin(materialVersions, and(eq(materialVersions.id, materials.currentVersionId), eq(materialVersions.status, "ready")))
      .where(alive),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(questions)
      .innerJoin(tests, eq(tests.id, questions.testId))
      .leftJoin(materials, eq(materials.id, tests.materialId))
      .leftJoin(topics, eq(topics.id, materials.topicId))
      .where(and(isNull(questions.deletedAt), isNull(tests.deletedAt), alive)),
    db
      .select({ n: sql<number>`coalesce(sum(${materialVersions.sizeBytes}), 0)::float` })
      .from(materialVersions)
      .where(eq(materialVersions.status, "ready")),
  ]);
  return { seconds: m?.seconds ?? 0, videos: m?.videos ?? 0, blocks: m?.blocks ?? 0, questions: q?.n ?? 0, bytes: b?.n ?? 0 };
}

export interface AdminMaterialRow {
  id: string;
  kind: MaterialKind;
  title: string;
  isPublished: boolean;
  testId: string | null;
  ready: boolean;
  /** Жүктеуі жарты жолда қалған. */
  stalled: boolean;
  detail: { durationSeconds: number | null; pageCount: number; questionCount: number; incomplete: number; sizeBytes: number };
}

export async function adminTopic(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [topic] = await db
    .select()
    .from(topics)
    .where(and(eq(topics.id, id), isNull(topics.deletedAt)))
    .limit(1);
  if (!topic) return null;
  const rows = await db
    .select({
      id: materials.id,
      kind: materials.kind,
      title: materials.title,
      isPublished: materials.isPublished,
      testId: tests.id,
      status: materialVersions.status,
      durationSeconds: materialVersions.durationSeconds,
      pageCount: materialVersions.pageCount,
      sizeBytes: materialVersions.sizeBytes,
      questionCount: sql<number>`(select count(*)::int from ${questions} q where q.test_id = ${tests.id} and q.deleted_at is null)`,
      incomplete: sql<number>`(select count(*)::int from ${questions} q where q.test_id = ${tests.id} and q.deleted_at is null and not q.is_complete)`,
      stalled: sql<boolean>`exists (
        select 1 from ${uploads} u join ${materialVersions} uv on uv.id = u.version_id
        where uv.material_id = ${materials.id} and u.completed_at is null and uv.status = 'uploading' and u.created_at > now() - interval '6 days'
      )`,
    })
    .from(materials)
    .leftJoin(tests, eq(tests.materialId, materials.id))
    .leftJoin(materialVersions, eq(materialVersions.id, materials.currentVersionId))
    .where(and(eq(materials.topicId, id), isNull(materials.deletedAt)))
    .orderBy(asc(materials.position), asc(materials.createdAt));
  const items: AdminMaterialRow[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    isPublished: r.isPublished,
    testId: r.testId,
    ready: r.kind === "test" ? r.questionCount > 0 : r.status === "ready",
    stalled: r.stalled,
    detail: {
      durationSeconds: r.durationSeconds,
      pageCount: r.pageCount ?? 0,
      questionCount: r.questionCount ?? 0,
      incomplete: r.incomplete ?? 0,
      sizeBytes: r.sizeBytes ?? 0,
    },
  }));
  return { topic, items };
}

export async function adminMaterial(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({ m: materials, t: topics })
    .from(materials)
    .innerJoin(topics, eq(topics.id, materials.topicId))
    .where(and(eq(materials.id, id), isNull(materials.deletedAt)))
    .limit(1);
  if (!row) return null;
  const versions = await db
    .select()
    .from(materialVersions)
    .where(eq(materialVersions.materialId, id))
    .orderBy(desc(materialVersions.createdAt));
  return { material: row.m, topic: row.t, versions };
}

export async function adminMocks() {
  return db
    .select({
      id: tests.id,
      title: tests.title,
      isPublished: tests.isPublished,
      total: sql<number>`count(${questions.id})::int`,
      incomplete: sql<number>`count(*) filter (where ${questions.id} is not null and not ${questions.isComplete})::int`,
    })
    .from(tests)
    .leftJoin(questions, and(eq(questions.testId, tests.id), isNull(questions.deletedAt)))
    .where(and(eq(tests.kind, "mock"), isNull(tests.deletedAt)))
    .groupBy(tests.id)
    .orderBy(asc(tests.position), asc(tests.createdAt));
}

/** Редакторға арналған тест: кілттерімен. Тек админ бетінен шақырылады. */
export async function editorTest(testId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(testId)) return null;
  const [row] = await db
    .select({ test: tests, material: materials, topic: topics })
    .from(tests)
    .leftJoin(materials, eq(materials.id, tests.materialId))
    .leftJoin(topics, eq(topics.id, materials.topicId))
    .where(and(eq(tests.id, testId), isNull(tests.deletedAt)))
    .limit(1);
  if (!row) return null;
  const [qs, ps] = await Promise.all([
    db
      .select({ q: questions, k: questionKeys })
      .from(questions)
      .leftJoin(questionKeys, eq(questionKeys.questionId, questions.id))
      .where(and(eq(questions.testId, testId), isNull(questions.deletedAt)))
      .orderBy(asc(questions.position)),
    db
      .select()
      .from(passages)
      .where(and(eq(passages.testId, testId), isNull(passages.deletedAt))),
  ]);
  const bodies = new Map(ps.map((p) => [p.id, p.body]));
  const items: EditorItem[] = [];
  for (const { q, k } of qs) {
    const c = q.content;
    const eq_: EditorQuestion = {
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      imageId: q.imageId,
      options: isMatching(c) ? [] : c.options,
      left: isMatching(c) ? c.left : [],
      right: isMatching(c) ? c.right : [],
      correct: k?.key.correct ?? [],
      pairs: k?.key.pairs ?? {},
      explanation: k?.explanation ?? "",
      lessonId: k?.lessonId ?? null,
      lessonSeconds: k?.lessonSeconds ?? null,
    };
    if (q.passageId && bodies.has(q.passageId)) {
      const last = items[items.length - 1];
      if (last?.kind === "passage" && last.id === q.passageId) last.questions.push(eq_);
      else items.push({ kind: "passage", id: q.passageId, body: bodies.get(q.passageId)!, questions: [eq_] });
    } else {
      items.push({ kind: "question", question: eq_ });
    }
  }
  const test: EditorTest = {
    id: row.test.id,
    title: row.material?.title ?? row.test.title,
    kind: row.test.kind,
    revision: row.test.revision,
    items,
  };
  return {
    test,
    topic: row.topic ? { id: row.topic.id, title: row.topic.title } : null,
    materialId: row.test.materialId,
    isPublished: row.material ? row.material.isPublished : row.test.isPublished,
  };
}

/** Сұраққа байлауға болатын видео сабақтар. */
export async function lessonChoices() {
  return db
    .select({
      id: materials.id,
      title: materials.title,
      topicTitle: topics.title,
      durationSeconds: materialVersions.durationSeconds,
    })
    .from(materials)
    .innerJoin(topics, eq(topics.id, materials.topicId))
    .leftJoin(materialVersions, eq(materialVersions.id, materials.currentVersionId))
    .where(and(eq(materials.kind, "video"), isNull(materials.deletedAt), isNull(topics.deletedAt)))
    .orderBy(asc(topics.position), asc(materials.position));
}

export interface StudentRow {
  email: string;
  name: string;
  note: string;
  open: boolean;
  grantedAt: Date | null;
  lastSeenAt: Date | null;
  lessonsDone: number;
  testsDone: number;
}

/** Жүйеге кіргендер мен алдын ала рұқсат алғандардың ортақ тізімі. */
export async function adminStudents(): Promise<StudentRow[]> {
  const [us, gs] = await Promise.all([
    db
      .select({
        email: users.email,
        key: users.emailKey,
        name: users.name,
        lastSeenAt: users.lastSeenAt,
        // Бір кестелік сұраныста ${users.id} жалаң "id" болып шығады, сондықтан кесте аты қолмен жазылған.
        lessonsDone: sql<number>`(select count(*)::int from ${videoProgress} v where v.user_id = users.id and v.completed_at is not null)`,
        testsDone: sql<number>`(select count(distinct a.test_id)::int from ${attempts} a where a.user_id = users.id and a.submitted_at is not null)`,
      })
      .from(users)
      .orderBy(desc(users.lastSeenAt)),
    db.select().from(accessGrants).orderBy(desc(accessGrants.grantedAt)),
  ]);
  const grants = new Map(gs.map((g) => [g.emailKey, g]));
  const seen = new Set<string>();
  const out: StudentRow[] = [];
  for (const u of us) {
    if (u.key === env.adminEmailKey || seen.has(u.key)) continue;
    seen.add(u.key);
    const g = grants.get(u.key);
    out.push({
      email: u.email,
      name: u.name,
      note: g?.note ?? "",
      open: Boolean(g && !g.revokedAt),
      grantedAt: g && !g.revokedAt ? g.grantedAt : null,
      lastSeenAt: u.lastSeenAt,
      lessonsDone: u.lessonsDone,
      testsDone: u.testsDone,
    });
  }
  for (const g of gs) {
    if (seen.has(emailKey(g.email))) continue;
    out.push({
      email: g.email,
      name: "",
      note: g.note,
      open: !g.revokedAt,
      grantedAt: g.revokedAt ? null : g.grantedAt,
      lastSeenAt: null,
      lessonsDone: 0,
      testsDone: 0,
    });
  }
  return out;
}
