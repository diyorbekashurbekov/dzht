import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { canSeeDrafts, HttpError } from "../access";
import type { Viewer } from "../auth/session";
import { db, type Tx } from "../db";
import {
  attemptAnswers,
  attempts,
  materials,
  passages,
  questionKeys,
  questions,
  tests,
  topics,
} from "../db/schema";
import { grade, maxPoints } from "./grade";
import {
  isMatching,
  type AnswerKey,
  type AnswerResponse,
  type Feedback,
  type StudentPassage,
  type StudentQuestion,
  type TestKind,
} from "./types";

const UUID = /^[0-9a-f-]{36}$/i;

export interface StudentTest {
  id: string;
  kind: TestKind;
  title: string;
  materialId: string | null;
  topicId: string | null;
}

/** Оқушы көре алатын тест. Жарияланбағанын тек админ көреді. */
export async function loadTest(viewer: Viewer, where: { testId: string } | { materialId: string }): Promise<StudentTest | null> {
  const id = "testId" in where ? where.testId : where.materialId;
  if (!UUID.test(id)) return null;
  const [row] = await db
    .select({ test: tests, material: materials, topic: topics })
    .from(tests)
    .leftJoin(materials, eq(materials.id, tests.materialId))
    .leftJoin(topics, eq(topics.id, materials.topicId))
    .where(and("testId" in where ? eq(tests.id, id) : eq(tests.materialId, id), isNull(tests.deletedAt)))
    .limit(1);
  if (!row) return null;
  if (row.material?.deletedAt || row.topic?.deletedAt) return null;
  const published =
    row.test.kind === "topic" ? Boolean(row.material?.isPublished && row.topic?.isPublished) : row.test.isPublished;
  if (!published && !canSeeDrafts(viewer)) return null;
  return {
    id: row.test.id,
    kind: row.test.kind,
    title: row.material?.title ?? row.test.title,
    materialId: row.test.materialId,
    topicId: row.topic?.id ?? null,
  };
}

/** Сәйкестендірудің оң бағанын тұрақты түрде араластырады: жауап қатар тұрып, көрініп қалмайды. */
function seededShuffle<T>(list: T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9;
    const j = (h >>> 0) % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function toStudent(q: typeof questions.$inferSelect): StudentQuestion {
  const c = q.content;
  return {
    id: q.id,
    type: q.type,
    prompt: q.prompt,
    imageId: q.imageId,
    passageId: q.passageId,
    options: isMatching(c) ? [] : c.options,
    left: isMatching(c) ? c.left : [],
    right: isMatching(c) ? seededShuffle(c.right, q.id) : [],
    maxPoints: maxPoints(q.type),
  };
}

export interface AttemptView {
  id: string;
  testId: string;
  submittedAt: Date | null;
  score: number | null;
  maxScore: number | null;
  questions: StudentQuestion[];
  passages: StudentPassage[];
  answers: Record<string, { response: AnswerResponse; seq: number; checked: boolean }>;
}

/** Оқушыға көрсетілетін сұрақ саны. */
export async function questionCount(testId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(questions)
    .where(and(eq(questions.testId, testId), isNull(questions.deletedAt), eq(questions.isComplete, true)));
  return row?.n ?? 0;
}

export interface MockRow {
  id: string;
  title: string;
  count: number;
  open: boolean;
  score: number | null;
  maxScore: number | null;
}

/** Жарияланған ДЖТ нұсқалары. Сұрақтардың өзі мұнда жоқ, сондықтан жабық аккаунт та көре алады. */
export async function listMocks(viewer: Viewer): Promise<MockRow[]> {
  const rows = await db
    .select({
      id: tests.id,
      title: tests.title,
      // Бір кестелік сұраныста drizzle ${tests.id}-ді жалаң "id" етіп жазады да, q.id болып кетеді. Сондықтан қолмен жазылған.
      count: sql<number>`(select count(*)::int from ${questions} q where q.test_id = tests.id and q.deleted_at is null and q.is_complete)`,
    })
    .from(tests)
    .where(and(eq(tests.kind, "mock"), eq(tests.isPublished, true), isNull(tests.deletedAt)))
    .orderBy(asc(tests.position), asc(tests.createdAt));
  const mine =
    viewer.hasAccess && rows.length
      ? await db
          .select()
          .from(attempts)
          .where(and(eq(attempts.userId, viewer.id), inArray(attempts.testId, rows.map((r) => r.id))))
          .orderBy(desc(attempts.startedAt))
      : [];
  return rows
    .filter((r) => r.count > 0)
    .map((r) => {
      const own = mine.filter((a) => a.testId === r.id);
      const done = own.find((a) => a.submittedAt);
      return { ...r, open: own.some((a) => !a.submittedAt), score: done?.score ?? null, maxScore: done?.maxScore ?? null };
    });
}

/** Ашық талпыныс болса соны қайтарады, болмаса жаңасын бастайды. */
export async function openAttempt(viewer: Viewer, testId: string): Promise<string | null> {
  const open = await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.userId, viewer.id), eq(attempts.testId, testId), isNull(attempts.submittedAt)))
    .limit(1);
  if (open[0]) return open[0].id;

  const qs = await db
    .select({ id: questions.id })
    .from(questions)
    .where(and(eq(questions.testId, testId), isNull(questions.deletedAt), eq(questions.isComplete, true)))
    .orderBy(asc(questions.position));
  if (qs.length === 0) return null;

  // Екі рет басылса да бір ғана талпыныс ашылады (attempts_open_key индексі).
  await db
    .insert(attempts)
    .values({ userId: viewer.id, testId, questionIds: qs.map((q) => q.id) })
    .onConflictDoNothing();
  const [created] = await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.userId, viewer.id), eq(attempts.testId, testId), isNull(attempts.submittedAt)))
    .limit(1);
  return created?.id ?? null;
}

export async function latestAttempt(viewer: Viewer, testId: string) {
  const [row] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, viewer.id), eq(attempts.testId, testId)))
    .orderBy(desc(attempts.startedAt))
    .limit(1);
  return row ?? null;
}

/** Талпыныс иесі өзі екенін тексеріп, кілтсіз сұрақтарды береді. */
export async function viewAttempt(viewer: Viewer, attemptId: string): Promise<AttemptView | null> {
  if (!UUID.test(attemptId)) return null;
  const [a] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.id, attemptId), eq(attempts.userId, viewer.id)))
    .limit(1);
  if (!a) return null;

  const [qs, ans] = await Promise.all([
    db.select().from(questions).where(inArray(questions.id, a.questionIds)),
    db.select().from(attemptAnswers).where(eq(attemptAnswers.attemptId, a.id)),
  ]);
  const byId = new Map(qs.map((q) => [q.id, q]));
  const ordered = a.questionIds.map((id) => byId.get(id)).filter((q) => q !== undefined);
  const passageIds = [...new Set(ordered.map((q) => q.passageId).filter((x): x is string => x !== null))];
  const ps = passageIds.length
    ? await db
        .select({ id: passages.id, body: passages.body })
        .from(passages)
        .where(inArray(passages.id, passageIds))
    : [];

  return {
    id: a.id,
    testId: a.testId,
    submittedAt: a.submittedAt,
    score: a.score,
    maxScore: a.maxScore,
    questions: ordered.map(toStudent),
    passages: ps,
    answers: Object.fromEntries(
      ans.map((x) => [x.questionId, { response: x.response, seq: x.seq, checked: x.checkedAt !== null }]),
    ),
  };
}

async function ownOpenAttempt(tx: Tx, viewer: Viewer, attemptId: string) {
  if (!UUID.test(attemptId)) throw new HttpError(404, "Талпыныс табылмады");
  const [row] = await tx
    .select({ a: attempts, kind: tests.kind })
    .from(attempts)
    .innerJoin(tests, eq(tests.id, attempts.testId))
    .where(and(eq(attempts.id, attemptId), eq(attempts.userId, viewer.id)))
    .for("update", { of: attempts })
    .limit(1);
  if (!row) throw new HttpError(404, "Талпыныс табылмады");
  if (row.a.submittedAt) throw new HttpError(409, "Бұл жұмыс тапсырылған", { submitted: true });
  return row;
}

/** Тек сол сұрақта бар нұсқаларды қалдырады. */
function cleanResponse(q: typeof questions.$inferSelect, r: AnswerResponse): AnswerResponse {
  const c = q.content;
  if (isMatching(c)) {
    const left = new Set(c.left.map((x) => x.id));
    const right = new Set(c.right.map((x) => x.id));
    return {
      pairs: Object.fromEntries(Object.entries(r.pairs ?? {}).filter(([l, v]) => left.has(l) && right.has(v))),
    };
  }
  const ids = new Set(c.options.map((o) => o.id));
  const selected = [...new Set(r.selected ?? [])].filter((id) => ids.has(id));
  return { selected: q.type === "single" ? selected.slice(0, 1) : selected };
}

async function attemptQuestion(tx: Tx, a: typeof attempts.$inferSelect, questionId: string) {
  if (!a.questionIds.includes(questionId)) throw new HttpError(404, "Сұрақ табылмады");
  const [q] = await tx.select().from(questions).where(eq(questions.id, questionId)).limit(1);
  if (!q) throw new HttpError(404, "Сұрақ табылмады");
  return q;
}

/** ДЖТ нұсқасы: жауапты сақтайды, дұрыс-бұрысы туралы ештеңе қайтармайды. */
export async function saveResponse(viewer: Viewer, attemptId: string, questionId: string, response: AnswerResponse, seq: number) {
  await db.transaction(async (tx) => {
    const { a, kind } = await ownOpenAttempt(tx, viewer, attemptId);
    if (kind !== "mock") throw new HttpError(400, "Бұл тестте жауап бірден тексеріледі");
    const q = await attemptQuestion(tx, a, questionId);
    const clean = cleanResponse(q, response);
    await tx
      .insert(attemptAnswers)
      .values({ attemptId, questionId, response: clean, seq })
      .onConflictDoUpdate({
        target: [attemptAnswers.attemptId, attemptAnswers.questionId],
        set: { response: clean, seq, updatedAt: new Date() },
        setWhere: sql`${attemptAnswers.seq} < ${seq}`,
      });
  });
}

async function loadKeys(tx: Tx | typeof db, ids: string[]) {
  if (ids.length === 0) return new Map<string, Omit<Feedback, "isCorrect" | "points" | "maxPoints">>();
  const rows = await tx
    .select({
      questionId: questionKeys.questionId,
      key: questionKeys.key,
      explanation: questionKeys.explanation,
      seconds: questionKeys.lessonSeconds,
      lessonId: materials.id,
      lessonTitle: materials.title,
    })
    .from(questionKeys)
    .leftJoin(
      materials,
      and(
        eq(materials.id, questionKeys.lessonId),
        isNull(materials.deletedAt),
        eq(materials.isPublished, true),
        isNotNull(materials.currentVersionId),
      ),
    )
    .where(inArray(questionKeys.questionId, ids));
  return new Map(
    rows.map((r) => [
      r.questionId,
      {
        key: r.key,
        explanation: r.explanation,
        lesson: r.lessonId ? { id: r.lessonId, title: r.lessonTitle ?? "", seconds: r.seconds } : null,
      },
    ]),
  );
}

/** Тақырып тесті: жауапты тексеріп, бірден түсіндірмесін береді. Бірінші жауап есепке алынады. */
export async function checkAnswer(
  viewer: Viewer,
  attemptId: string,
  questionId: string,
  response: AnswerResponse,
): Promise<{ response: AnswerResponse; feedback: Feedback; finished: boolean }> {
  return db.transaction(async (tx) => {
    const { a, kind } = await ownOpenAttempt(tx, viewer, attemptId);
    if (kind !== "topic") throw new HttpError(400, "ДЖТ нұсқасының жауабы тапсырғаннан кейін ашылады");
    const q = await attemptQuestion(tx, a, questionId);
    const info = (await loadKeys(tx, [questionId])).get(questionId);
    if (!info) throw new HttpError(409, "Бұл сұрақтың кілті әлі дайын емес");

    const [existing] = await tx
      .select()
      .from(attemptAnswers)
      .where(and(eq(attemptAnswers.attemptId, attemptId), eq(attemptAnswers.questionId, questionId)))
      .limit(1);

    const final = existing?.checkedAt ? existing.response : cleanResponse(q, response);
    const g = grade(q.type, info.key, final);
    if (!existing?.checkedAt) {
      const empty = !final.selected?.length && Object.keys(final.pairs ?? {}).length === 0;
      if (empty) throw new HttpError(400, "Алдымен жауап таңдаңыз");
      await tx
        .insert(attemptAnswers)
        .values({ attemptId, questionId, response: final, checkedAt: new Date(), isCorrect: g.isCorrect, points: g.points })
        .onConflictDoNothing();
    }

    const [left] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(attemptAnswers)
      .where(and(eq(attemptAnswers.attemptId, attemptId), isNotNull(attemptAnswers.checkedAt)));
    const finished = (left?.n ?? 0) >= a.questionIds.length;
    if (finished) await finalize(tx, a);
    return { response: final, feedback: { ...g, ...info }, finished };
  });
}

async function finalize(tx: Tx, a: typeof attempts.$inferSelect) {
  const total = await scoreAttempt(tx, a);
  await tx
    .update(attempts)
    .set({ submittedAt: a.submittedAt ?? new Date(), ...total })
    .where(eq(attempts.id, a.id));
  return total;
}

/** Талпыныстың барлық жауабын қазіргі кілтпен есептеп шығады. */
async function scoreAttempt(tx: Tx, a: typeof attempts.$inferSelect) {
  const [qs, keys, ans] = await Promise.all([
    tx.select().from(questions).where(inArray(questions.id, a.questionIds)),
    loadKeys(tx, a.questionIds),
    tx.select().from(attemptAnswers).where(eq(attemptAnswers.attemptId, a.id)),
  ]);
  const byQ = new Map(ans.map((x) => [x.questionId, x]));
  let score = 0;
  let maxScore = 0;
  for (const q of qs) {
    const key: AnswerKey = keys.get(q.id)?.key ?? {};
    const given = byQ.get(q.id);
    const g = grade(q.type, key, given?.response ?? null);
    maxScore += g.maxPoints;
    score += g.points;
    if (given) {
      await tx
        .update(attemptAnswers)
        .set({ isCorrect: g.isCorrect, points: g.points, checkedAt: given.checkedAt ?? new Date() })
        .where(and(eq(attemptAnswers.attemptId, a.id), eq(attemptAnswers.questionId, q.id)));
    }
  }
  return { score, maxScore };
}

export async function submitAttempt(viewer: Viewer, attemptId: string) {
  return db.transaction(async (tx) => {
    const { a, kind } = await ownOpenAttempt(tx, viewer, attemptId);
    if (kind !== "mock") throw new HttpError(400, "Бұл тест соңғы сұрақтан кейін өзі аяқталады");
    return finalize(tx, a);
  });
}

/** Мұғалім кілтті түзеткенде, тапсырылған жұмыстардың балын қайта есептейді. */
export async function regradeQuestions(tx: Tx, questionIds: string[]): Promise<number> {
  if (questionIds.length === 0) return 0;
  const rows = await tx
    .selectDistinct({ id: attemptAnswers.attemptId })
    .from(attemptAnswers)
    .where(inArray(attemptAnswers.questionId, questionIds));
  if (rows.length === 0) return 0;
  const list = await tx
    .select()
    .from(attempts)
    .where(and(inArray(attempts.id, rows.map((r) => r.id)), isNotNull(attempts.submittedAt)));
  for (const a of list) {
    const total = await scoreAttempt(tx, a);
    await tx.update(attempts).set(total).where(eq(attempts.id, a.id));
  }
  return list.length;
}

export interface ResultRow {
  question: StudentQuestion;
  response: AnswerResponse | null;
  feedback: Feedback;
}

/** Кілттер тек тапсырылған жұмыс үшін беріледі. */
export async function attemptResults(viewer: Viewer, view: AttemptView): Promise<ResultRow[]> {
  if (!view.submittedAt) throw new HttpError(403, "Нәтиже тапсырғаннан кейін ашылады");
  const keys = await loadKeys(db, view.questions.map((q) => q.id));
  return view.questions.map((question) => {
    const response = view.answers[question.id]?.response ?? null;
    const info = keys.get(question.id) ?? { key: {}, explanation: "", lesson: null };
    return { question, response, feedback: { ...grade(question.type, info.key, response), ...info } };
  });
}

/** Тақырып тестінде бұрын тексерілген сұрақтардың түсіндірмесі (бет қайта ашылғанда). */
export async function checkedFeedback(view: AttemptView): Promise<Record<string, Feedback>> {
  const ids = view.questions.filter((q) => view.answers[q.id]?.checked).map((q) => q.id);
  const keys = await loadKeys(db, ids);
  return Object.fromEntries(
    view.questions
      .filter((q) => ids.includes(q.id) && keys.has(q.id))
      .map((q) => [q.id, { ...grade(q.type, keys.get(q.id)!.key, view.answers[q.id]!.response), ...keys.get(q.id)! }]),
  );
}
