import type { AnswerKey, AnswerResponse, QuestionType } from "./types";

/** ҰБТ бағалауы: бір жауапты — 1 балл, көп жауапты және сәйкестендіру — 2 балл. */
export function maxPoints(type: QuestionType): number {
  return type === "single" ? 1 : 2;
}

export interface Grade {
  isCorrect: boolean;
  points: number;
  maxPoints: number;
}

/**
 * Көп жауапты және сәйкестендіру: қатесіз — 2, бір қате — 1, одан көп — 0.
 * Қате деп артық белгіленген немесе белгіленбей қалған әр жауап есептеледі.
 */
export function grade(type: QuestionType, key: AnswerKey, response: AnswerResponse | null): Grade {
  const max = maxPoints(type);

  if (type === "matching") {
    const pairs = key.pairs ?? {};
    const given = response?.pairs ?? {};
    const lefts = Object.keys(pairs);
    const right = lefts.filter((l) => given[l] === pairs[l]).length;
    const mistakes = lefts.length - right;
    if (lefts.length === 0) return { isCorrect: false, points: 0, maxPoints: max };
    const points = mistakes === 0 ? max : mistakes === 1 && right > 0 ? 1 : 0;
    return { isCorrect: mistakes === 0, points, maxPoints: max };
  }

  const correct = new Set(key.correct ?? []);
  const selected = new Set(response?.selected ?? []);
  if (correct.size === 0) return { isCorrect: false, points: 0, maxPoints: max };

  const hit = [...selected].filter((id) => correct.has(id)).length;
  const extra = selected.size - hit;
  const missed = correct.size - hit;
  const exact = extra === 0 && missed === 0;

  if (type === "single") return { isCorrect: exact, points: exact ? max : 0, maxPoints: max };

  const mistakes = extra + missed;
  const points = exact ? max : mistakes === 1 && hit > 0 ? 1 : 0;
  return { isCorrect: exact, points, maxPoints: max };
}

/** Жауап берілген бе (емтихандағы «жауапсыз» белгісі үшін). */
export function isAnswered(type: QuestionType, leftCount: number, r: AnswerResponse | null | undefined): boolean {
  if (!r) return false;
  if (type === "matching") return Object.keys(r.pairs ?? {}).length === leftCount && leftCount > 0;
  return (r.selected ?? []).length > 0;
}
