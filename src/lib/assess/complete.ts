import type { EditorItem, EditorQuestion } from "./types";

/** Сұрақта не жетіспейтінін дәл айтады. Бос тізім — сұрақ дайын. */
export function questionProblems(q: EditorQuestion): string[] {
  const out: string[] = [];
  if (!q.prompt.trim() && !q.imageId) out.push("Сұрақ мәтіні жазылмаған");

  if (q.type === "matching") {
    if (q.left.length < 2) out.push("Сол жақта кемінде 2 жол болуы керек");
    if (q.right.length < q.left.length) out.push("Оң жақтағы жауаптар жетіспейді");
    if ([...q.left, ...q.right].some((o) => !o.text.trim())) out.push("Бос жол бар");
    const rightIds = new Set(q.right.map((r) => r.id));
    const unpaired = q.left.filter((l) => !q.pairs[l.id] || !rightIds.has(q.pairs[l.id]!)).length;
    if (q.left.length > 0 && unpaired > 0) out.push(`${unpaired} жолдың сәйкесі белгіленбеген`);
    return out;
  }

  if (q.options.length < 2) out.push("Кемінде 2 жауап болуы керек");
  if (q.options.some((o) => !o.text.trim())) out.push("Бос жауап бар");
  const ids = new Set(q.options.map((o) => o.id));
  const marked = q.correct.filter((c) => ids.has(c)).length;
  if (marked === 0) out.push("Дұрыс жауап белгіленбеген");
  else if (q.type === "single" && marked > 1) out.push("Бір ғана дұрыс жауап болуы керек");
  return out;
}

/** Сұрақтарды нөмірлеу ретімен бір тізімге жинайды. */
export function flattenItems(items: EditorItem[]): { question: EditorQuestion; passageId: string | null }[] {
  return items.flatMap((it): { question: EditorQuestion; passageId: string | null }[] =>
    it.kind === "question"
      ? [{ question: it.question, passageId: null }]
      : it.questions.map((question) => ({ question, passageId: it.id })),
  );
}

export interface Flag {
  questionId: string;
  number: number;
  problems: string[];
}

export function testFlags(items: EditorItem[]): Flag[] {
  return flattenItems(items)
    .map(({ question }, i) => ({ questionId: question.id, number: i + 1, problems: questionProblems(question) }))
    .filter((f) => f.problems.length > 0);
}
