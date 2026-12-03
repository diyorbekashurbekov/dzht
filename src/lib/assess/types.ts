/** Сұрақ түрлері. Бұл файл браузерде де, серверде де қолданылады: мұнда құпия дерек жоқ. */

export type QuestionType = "single" | "multiple" | "matching";
export type TestKind = "topic" | "mock";

export interface ChoiceItem {
  id: string;
  text: string;
}

export interface ChoiceContent {
  options: ChoiceItem[];
}
export interface MatchingContent {
  left: ChoiceItem[];
  right: ChoiceItem[];
}
export type QuestionContent = ChoiceContent | MatchingContent;

/** Дұрыс жауап кілті. Оқушыға жауап бергеннен кейін ғана жіберіледі. */
export interface AnswerKey {
  correct?: string[];
  pairs?: Record<string, string>;
}

export interface AnswerResponse {
  selected?: string[];
  pairs?: Record<string, string>;
}

export function isMatching(c: QuestionContent): c is MatchingContent {
  return "left" in c;
}

/** Редактордағы сұрақ: мәтіні мен кілті бірге (тек админге). */
export interface EditorQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  imageId: string | null;
  options: ChoiceItem[];
  left: ChoiceItem[];
  right: ChoiceItem[];
  correct: string[];
  pairs: Record<string, string>;
  explanation: string;
  lessonId: string | null;
  lessonSeconds: number | null;
}

export type EditorItem =
  | { kind: "question"; question: EditorQuestion }
  | { kind: "passage"; id: string; body: string; questions: EditorQuestion[] };

export interface EditorTest {
  id: string;
  title: string;
  kind: TestKind;
  revision: number;
  items: EditorItem[];
}

/** Оқушыға жіберілетін сұрақ: кілтсіз. */
export interface StudentQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  imageId: string | null;
  passageId: string | null;
  options: ChoiceItem[];
  left: ChoiceItem[];
  right: ChoiceItem[];
  maxPoints: number;
}

export interface StudentPassage {
  id: string;
  body: string;
}

/** Жауап тексерілгеннен кейінгі түсіндірме. */
export interface Feedback {
  isCorrect: boolean;
  points: number;
  maxPoints: number;
  key: AnswerKey;
  explanation: string;
  lesson: { id: string; title: string; seconds: number | null } | null;
}
