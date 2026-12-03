import "server-only";
import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import type { z } from "zod";
import { HttpError } from "../access";
import { flattenItems, questionProblems } from "../assess/complete";
import type { TestSchema } from "../assess/schemas";
import { regradeQuestions } from "../assess/student";
import type { AnswerKey, EditorQuestion, QuestionContent } from "../assess/types";
import { db } from "../db";
import { assets, materials, passages, questionKeys, questions, tests } from "../db/schema";

type Payload = z.infer<typeof TestSchema>;

function splitQuestion(q: EditorQuestion): { content: QuestionContent; key: AnswerKey } {
  if (q.type === "matching") {
    const right = new Set(q.right.map((r) => r.id));
    const pairs = Object.fromEntries(q.left.flatMap((l) => (right.has(q.pairs[l.id] ?? "") ? [[l.id, q.pairs[l.id]!]] : [])));
    return { content: { left: q.left, right: q.right }, key: { pairs } };
  }
  const ids = new Set(q.options.map((o) => o.id));
  return { content: { options: q.options }, key: { correct: q.correct.filter((c) => ids.has(c)) } };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function sameKey(a: AnswerKey | undefined, b: AnswerKey): boolean {
  if (!a) return false;
  const pairs = (p: Record<string, string> = {}) => Object.entries(p).sort(([x], [y]) => x.localeCompare(y));
  return same([...(a.correct ?? [])].sort(), [...(b.correct ?? [])].sort()) && same(pairs(a.pairs), pairs(b.pairs));
}

/**
 * Тестті сақтайды. Сұрақтардың id-і өзгермейді, өшірілген сұрақ тек жасырылады,
 * сондықтан оқушылардың бұрынғы жұмыстары бүлінбейді. Кілт түзетілсе, балл қайта есептеледі.
 */
export async function saveTest(testId: string, payload: Payload): Promise<{ revision: number; regraded: number }> {
  if (!/^[0-9a-f-]{36}$/i.test(testId)) throw new HttpError(404, "Тест табылмады");
  return db.transaction(async (tx) => {
    const [test] = await tx
      .select()
      .from(tests)
      .where(and(eq(tests.id, testId), isNull(tests.deletedAt)))
      .for("update")
      .limit(1);
    if (!test) throw new HttpError(404, "Тест табылмады");
    if (test.revision !== payload.revision) {
      throw new HttpError(409, "Бұл тест басқа терезеде өзгертілген. Бетті жаңартыңыз.", { conflict: true });
    }

    const flat = flattenItems(payload.items);
    const qIds = flat.map((f) => f.question.id);
    if (new Set(qIds).size !== qIds.length) throw new HttpError(400, "Сұрақ нөмірі қайталанған");
    const passageItems = payload.items.filter((i) => i.kind === "passage");
    const pIds = passageItems.map((p) => p.id);

    // Басқа тесттің сұрағын не мәтінін осы тестке көшіріп алуға жол берілмейді.
    if (qIds.length) {
      const foreign = await tx.select({ t: questions.testId }).from(questions).where(inArray(questions.id, qIds));
      if (foreign.some((f) => f.t !== testId)) throw new HttpError(400, "Сұрақ басқа тестке тиесілі");
    }
    if (pIds.length) {
      const foreign = await tx.select({ t: passages.testId }).from(passages).where(inArray(passages.id, pIds));
      if (foreign.some((f) => f.t !== testId)) throw new HttpError(400, "Мәтін басқа тестке тиесілі");
    }

    const lessonIds = [...new Set(flat.map((f) => f.question.lessonId).filter((x): x is string => x !== null))];
    const imageIds = [...new Set(flat.map((f) => f.question.imageId).filter((x): x is string => x !== null))];
    const lessons = new Set(
      lessonIds.length
        ? (
            await tx
              .select({ id: materials.id })
              .from(materials)
              .where(and(inArray(materials.id, lessonIds), eq(materials.kind, "video")))
          ).map((r) => r.id)
        : [],
    );
    const images = new Set(
      imageIds.length
        ? (
            await tx
              .select({ id: assets.id })
              .from(assets)
              .where(and(inArray(assets.id, imageIds), eq(assets.testId, testId)))
          ).map((r) => r.id)
        : [],
    );
    const oldKeys = new Map(
      qIds.length
        ? (await tx.select().from(questionKeys).where(inArray(questionKeys.questionId, qIds))).map((k) => [k.questionId, k.key])
        : [],
    );

    for (const p of passageItems) {
      await tx
        .insert(passages)
        .values({ id: p.id, testId, body: p.body })
        .onConflictDoUpdate({ target: passages.id, set: { body: p.body, deletedAt: null } });
    }

    const changed: string[] = [];
    for (const [i, { question: q, passageId }] of flat.entries()) {
      const { content, key } = splitQuestion(q);
      const isComplete = questionProblems(q).length === 0;
      const row = {
        testId,
        passageId,
        type: q.type,
        prompt: q.prompt,
        imageId: q.imageId && images.has(q.imageId) ? q.imageId : null,
        content,
        position: i + 1,
        isComplete,
        deletedAt: null,
      };
      await tx
        .insert(questions)
        .values({ id: q.id, ...row })
        .onConflictDoUpdate({ target: questions.id, set: row });
      const keyRow = {
        key,
        explanation: q.explanation,
        lessonId: q.lessonId && lessons.has(q.lessonId) ? q.lessonId : null,
        lessonSeconds: q.lessonId ? q.lessonSeconds : null,
      };
      await tx
        .insert(questionKeys)
        .values({ questionId: q.id, ...keyRow })
        .onConflictDoUpdate({ target: questionKeys.questionId, set: keyRow });
      if (isComplete && oldKeys.has(q.id) && !sameKey(oldKeys.get(q.id), key)) changed.push(q.id);
    }

    await tx
      .update(questions)
      .set({ deletedAt: new Date() })
      .where(
        and(eq(questions.testId, testId), isNull(questions.deletedAt), qIds.length ? notInArray(questions.id, qIds) : undefined),
      );
    await tx
      .update(passages)
      .set({ deletedAt: new Date() })
      .where(
        and(eq(passages.testId, testId), isNull(passages.deletedAt), pIds.length ? notInArray(passages.id, pIds) : undefined),
      );

    const revision = test.revision + 1;
    await tx.update(tests).set({ revision, title: payload.title }).where(eq(tests.id, testId));
    if (test.materialId) await tx.update(materials).set({ title: payload.title }).where(eq(materials.id, test.materialId));
    return { revision, regraded: await regradeQuestions(tx, changed) };
  });
}
