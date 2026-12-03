"use client";

import { useCallback } from "react";
import type { EditorItem, EditorQuestion } from "@/lib/assess/types";
import { blankQuestion, QuestionCard, type LessonChoice } from "./QuestionCard";

interface Props {
  items: EditorItem[];
  testId: string;
  lessons: LessonChoice[];
  setItems: (fn: (items: EditorItem[]) => EditorItem[]) => void;
}

const swap = <T,>(list: T[], i: number, j: number): T[] => {
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
};

/** Тақырып тесті, ДЖТ нұсқасы және Word импорты — үшеуі де осы редакторды қолданады. */
export function ItemsEditor({ items, testId, lessons, setItems }: Props) {
  const change = useCallback(
    (id: string, fn: (q: EditorQuestion) => EditorQuestion) =>
      setItems((list) =>
        list.map((it) => {
          if (it.kind === "question") return it.question.id === id ? { ...it, question: fn(it.question) } : it;
          return it.questions.some((q) => q.id === id) ? { ...it, questions: it.questions.map((q) => (q.id === id ? fn(q) : q)) } : it;
        }),
      ),
    [setItems],
  );

  const remove = useCallback(
    (id: string) =>
      setItems((list) =>
        list.flatMap((it): EditorItem[] => {
          if (it.kind === "question") return it.question.id === id ? [] : [it];
          const questions = it.questions.filter((q) => q.id !== id);
          return questions.length ? [{ ...it, questions }] : [];
        }),
      ),
    [setItems],
  );

  const move = useCallback(
    (id: string, dir: -1 | 1) =>
      setItems((list) => {
        const i = list.findIndex((it) => (it.kind === "question" ? it.question.id === id : it.questions.some((q) => q.id === id)));
        const it = list[i];
        if (!it) return list;
        if (it.kind === "question") return swap(list, i, i + dir);
        const j = it.questions.findIndex((q) => q.id === id);
        const inside = swap(it.questions, j, j + dir);
        // Мәтіннің шетіне жеткенде, мәтін бүкіл сұрақтарымен бірге жылжиды.
        if (inside === it.questions) return swap(list, i, i + dir);
        return list.map((x, k) => (k === i ? { ...it, questions: inside } : x));
      }),
    [setItems],
  );

  let n = 0;
  return (
    <div>
      {items.map((it) => {
        if (it.kind === "question") {
          return <QuestionCard key={it.question.id} q={it.question} number={++n} testId={testId} lessons={lessons} onChange={change} onRemove={remove} onMove={move} />;
        }
        return (
          <section key={it.id} className="passage-edit">
            <label className="field">
              <span>Ортақ мәтін ({it.questions.length} сұрақ)</span>
              <textarea
                className="textarea"
                value={it.body}
                placeholder="Бірнеше сұраққа ортақ мәтін"
                onChange={(e) => setItems((list) => list.map((x) => (x.kind === "passage" && x.id === it.id ? { ...x, body: e.target.value } : x)))}
              />
            </label>
            {it.questions.map((q) => (
              <QuestionCard key={q.id} q={q} number={++n} testId={testId} lessons={lessons} onChange={change} onRemove={remove} onMove={move} />
            ))}
            <button
              type="button"
              className="btn btn--small"
              style={{ marginTop: 14 }}
              onClick={() =>
                setItems((list) => list.map((x) => (x.kind === "passage" && x.id === it.id ? { ...x, questions: [...x.questions, blankQuestion()] } : x)))
              }
            >
              Осы мәтінге сұрақ қосу
            </button>
          </section>
        );
      })}
    </div>
  );
}
