import type { ChoiceItem, EditorItem, EditorQuestion } from "../assess/types";
import type { DocBlock, DocLine } from "./lines";

/**
 * Word-тағы тестті сұрақтарға бөледі. Нәтиже тікелей сақталмайды:
 * мұғалім алдымен редакторда көріп, түзетіп алады.
 */

// Кирилл және латын әріптері бірдей көрінеді, сондықтан екеуін де бір белгіге келтіреміз.
const LETTER_MAP: Record<string, string> = {
  А: "A", В: "B", С: "C", Д: "D", Е: "E", Ғ: "F", Г: "G", Н: "H", Ә: "B", Б: "B",
};
const L = "A-HАВСДЕГНa-hавсдегн";
const QUESTION = /^(\d{1,3})\s*[.)]\s*(.*)$/s;
const OPTION = new RegExp(`^([*+✓✔]?)\\s*([${L}])\\s*[).:]\\s*(.+)$`, "s");
const INLINE_OPTION = new RegExp(`\\s+(?=[*+✓✔]?\\s?[${L}]\\)\\s*\\S)`);
const LEFT = /^(\d{1,2})\s*\)\s*(.+)$/s;
const ANSWER = /^(?:дұрыс\s+)?жауа(?:бы|п|птары|птар)\s*[:–—-]\s*(.+)$/i;
const KEY_HEADER = /^(?:жауаптар(?:ы)?|жауап\s+кілті|дұрыс\s+жауаптар|кілт(?:і|тер|тері)?)\s*:?\s*$/i;
const EXPLANATION = /^(?:түсіндірме|түсініктеме|түсіндіру)(?:сі)?\s*[:–—-]\s*(.*)$/i;
const PASSAGE = /^(?:мәтін|контекст|үзінді)(?:\s*№?\s*\d+)?\s*(?:[:.]|$)\s*(.*)$/i;
const PASSAGE_RANGE = /мәтін[^\d]{0,60}?(\d{1,3})\s*[-–—]\s*(\d{1,3})|^(\d{1,3})\s*[-–—]\s*(\d{1,3})[^\d]{0,60}мәтін/i;
const PASSAGE_END = /^(?:мәтін(?:нің)?\s+соңы|[-–—=]{3,})\s*\.?$/i;
const MATCHING = /сәйкест/i;
const MULTIPLE = /бірнеше|(?:екі|үш|2|3)\s+(?:дұрыс\s+)?жауап|барлық\s+дұрыс/i;
const PAIR = /^(.+?)\s*(?:=|→|↔|\s[–—]\s)\s*(.+)$/s;

interface Draft {
  number: number | null;
  prompt: string[];
  loose: DocLine[];
  options: { letter: string; text: string; mark: "strong" | "bold" | null }[];
  left: string[];
  right: { letter: string; text: string }[];
  explicitPairs: [number, number][];
  answer: string | null;
  explanation: string[];
  imageRef: string | null;
  matching: boolean;
}

export interface ParsedItem {
  item: EditorItem;
  imageRefs: Record<string, string>;
}

const uid = () => crypto.randomUUID();
const sid = () => crypto.randomUUID().slice(0, 8);
const norm = (ch: string) => {
  const up = ch.toUpperCase();
  return LETTER_MAP[up] ?? up;
};

function draft(number: number | null, prompt: string): Draft {
  return {
    number,
    prompt: prompt ? [prompt] : [],
    loose: [],
    options: [],
    left: [],
    right: [],
    explicitPairs: [],
    answer: null,
    explanation: [],
    imageRef: null,
    matching: MATCHING.test(prompt),
  };
}

function stripMark(text: string): { text: string; marked: boolean } {
  let marked = false;
  let t = text.trim();
  const lead = /^[*+✓✔]\s*/.exec(t);
  if (lead) {
    marked = true;
    t = t.slice(lead[0].length);
  }
  const tail = /\s*(?:[*✓✔]|\((?:дұрыс|\+)\))\s*$/i.exec(t);
  if (tail) {
    marked = true;
    t = t.slice(0, tail.index);
  }
  return { text: t.trim(), marked };
}

function letters(raw: string): string[] {
  return [...raw.matchAll(new RegExp(`(?<![\\p{L}])([${L}])(?![\\p{L}])`, "gu"))].map((m) => norm(m[1]!));
}

function pairsFrom(raw: string): [number, string][] {
  return [...raw.matchAll(new RegExp(`(\\d{1,2})\\s*[-–—=.):]\\s*([${L}])(?![\\p{L}])`, "gu"))].map((m) => [
    Number(m[1]),
    norm(m[2]!),
  ]);
}

export function parseQuestions(blocks: DocBlock[]): { items: EditorItem[]; imageRefs: Record<string, string> } {
  const entries: { draft: Draft; passage: PassageDraft | null }[] = [];
  let cur: Draft | null = null;
  let passage: PassageDraft | null = null;
  let inPassageText = false;
  let inKey = false;
  const key = new Map<number, string>();

  const start = (d: Draft) => {
    if (passage?.range && d.number !== null && (d.number < passage.range[0] || d.number > passage.range[1])) passage = null;
    cur = d;
    inPassageText = false;
    entries.push({ draft: d, passage });
  };

  const addOption = (text: string, letterRaw: string | null, mark: DocLine["mark"]) => {
    if (!cur) return;
    const s = stripMark(text);
    const l = letterRaw ? norm(letterRaw) : String.fromCharCode(65 + (cur.matching ? cur.right.length : cur.options.length));
    if (cur.matching) cur.right.push({ letter: l, text: s.text });
    else cur.options.push({ letter: l, text: s.text, mark: s.marked ? "strong" : mark });
  };

  const handle = (line: DocLine) => {
    const text = line.text;

    if (KEY_HEADER.test(text)) {
      inKey = true;
      return;
    }
    if (inKey) {
      for (const m of text.matchAll(new RegExp(`(\\d{1,3})\\s*[-–—.):]?\\s*((?:[${L}]\\s*,?\\s*)*[${L}])(?![\\p{L}])`, "gu"))) {
        key.set(Number(m[1]), m[2]!);
      }
      return;
    }

    if (PASSAGE_END.test(text)) {
      passage = null;
      inPassageText = false;
      cur = null;
      return;
    }
    const range = PASSAGE_RANGE.exec(text);
    const p = PASSAGE.exec(text);
    if ((p || range) && !QUESTION.test(text)) {
      passage = { id: uid(), body: [], range: range ? [Number(range[1] ?? range[3]), Number(range[2] ?? range[4])] : null };
      if (p && p[1] && !range) passage.body.push(p[1]);
      inPassageText = true;
      cur = null;
      return;
    }

    if (cur) {
      const ans = ANSWER.exec(text);
      if (ans) {
        cur.answer = ans[1]!.trim();
        return;
      }
      const ex = EXPLANATION.exec(text);
      if (ex) {
        cur.explanation.push(ex[1]!.trim());
        return;
      }
    }

    const opt = OPTION.exec(text);
    if (cur && opt && line.list !== "question") {
      // Бір жолда тұрған жауаптар: A) ... B) ... C) ...
      for (const part of text.split(INLINE_OPTION)) {
        const m = OPTION.exec(part.trim());
        if (m) addOption(`${m[1]}${m[3]}`, m[2]!, line.mark);
      }
      return;
    }

    if (cur?.matching && cur.right.length === 0) {
      const left = LEFT.exec(text);
      if (left && Number(left[1]) === cur.left.length + 1) {
        // «1) Наполеон   A) Франция» бір жолда тұруы мүмкін
        const [l, ...rights] = left[2]!.split(INLINE_OPTION);
        cur.left.push(l!.trim());
        for (const r of rights) {
          const m = OPTION.exec(r.trim());
          if (m) addOption(m[3]!, m[2]!, null);
        }
        return;
      }
      const pair = PAIR.exec(text);
      if (pair && !QUESTION.test(text) && line.list !== "question") {
        cur.left.push(stripMark(pair[1]!).text);
        cur.right.push({ letter: String.fromCharCode(65 + cur.right.length), text: pair[2]!.trim() });
        cur.explicitPairs.push([cur.left.length - 1, cur.right.length - 1]);
        return;
      }
    } else if (cur?.matching && cur.explicitPairs.length > 0) {
      const pair = PAIR.exec(text);
      if (pair && !QUESTION.test(text) && line.list !== "question") {
        cur.left.push(stripMark(pair[1]!).text);
        cur.right.push({ letter: String.fromCharCode(65 + cur.right.length), text: pair[2]!.trim() });
        cur.explicitPairs.push([cur.left.length - 1, cur.right.length - 1]);
        return;
      }
    } else if (cur?.matching) {
      const left = LEFT.exec(text);
      if (left && Number(left[1]) === cur.left.length + 1 && cur.left.length === cur.right.length) {
        const [l, ...rights] = left[2]!.split(INLINE_OPTION);
        if (rights.length) {
          cur.left.push(l!.trim());
          for (const r of rights) {
            const m = OPTION.exec(r.trim());
            if (m) addOption(m[3]!, m[2]!, null);
          }
          return;
        }
      }
    }

    const q = QUESTION.exec(text);
    if (line.list === "question" || (q && line.list === null)) {
      const prompt = q ? q[2]! : text;
      const [head, ...inline] = prompt.split(INLINE_OPTION);
      start(draft(q ? Number(q[1]) : null, head!.trim()));
      for (const part of inline) {
        const m = OPTION.exec(part.trim());
        if (m) addOption(`${m[1]}${m[3]}`, m[2]!, null);
      }
      if (line.images[0]) cur!.imageRef = line.images[0];
      return;
    }

    if (cur && line.list === "option") {
      addOption(text, null, line.mark);
      return;
    }

    if (line.images[0] && cur && !cur.imageRef) cur.imageRef = line.images[0];
    if (!text) return;

    if (inPassageText && passage) {
      passage.body.push(text);
      return;
    }
    if (!cur) return;
    if (cur.explanation.length) cur.explanation.push(text);
    else if (cur.options.length === 0 && cur.right.length === 0) cur.loose.push(line);
    else if (cur.options.length) cur.options[cur.options.length - 1]!.text += ` ${text}`;
    else cur.right[cur.right.length - 1]!.text += ` ${text}`;
  };

  for (const b of blocks) {
    if (b.kind === "line") {
      handle(b.line);
      continue;
    }
    // Екі бағанды кесте — сәйкестендіру. Жауабы «Жауабы:» жолынан алынады, әйтпесе белгіленбей қалады.
    const open = cur as Draft | null;
    const twoCols = b.rows.every((r) => r.length >= 2);
    if (open && twoCols && open.options.length === 0 && (open.matching || b.rows.length >= 2) && !inKey) {
      open.matching = true;
      for (const r of b.rows) {
        const l = r[0]!.replace(/^\d{1,2}\s*[.)]\s*/, "").trim();
        const rightCell = r[r.length - 1]!;
        const m = OPTION.exec(rightCell);
        const right = (m ? m[3]! : rightCell).trim();
        if (l) open.left.push(l);
        if (right) open.right.push({ letter: m ? norm(m[2]!) : String.fromCharCode(65 + open.right.length), text: right });
      }
      continue;
    }
    for (const r of b.rows) {
      for (const cell of r) if (cell) handle({ text: cell, list: null, mark: null, images: [] });
    }
  }

  const imageRefs: Record<string, string> = {};
  const items: EditorItem[] = [];
  entries.forEach(({ draft: d, passage: p }, i) => {
    const q = build(d, d.answer ?? key.get(d.number ?? i + 1) ?? null);
    if (d.imageRef) imageRefs[q.id] = d.imageRef;
    if (!p) {
      items.push({ kind: "question", question: q });
      return;
    }
    const last = items[items.length - 1];
    if (last?.kind === "passage" && last.id === p.id) last.questions.push(q);
    else items.push({ kind: "passage", id: p.id, body: p.body.join("\n\n"), questions: [q] });
  });
  return { items, imageRefs };
}

interface PassageDraft {
  id: string;
  body: string[];
  range: [number, number] | null;
}

function build(d: Draft, answer: string | null): EditorQuestion {
  let prompt = d.prompt;
  let opts = d.options;

  if (!d.matching && opts.length === 0 && d.loose.length >= 2) {
    // Жауаптар әріпсіз жазылған: сұрақтан кейінгі жолдардың бәрі — жауап.
    const rows = prompt.length ? d.loose : d.loose.slice(1);
    if (!prompt.length) prompt = [d.loose[0]!.text];
    opts = rows.map((l, i) => {
      const s = stripMark(l.text);
      return { letter: String.fromCharCode(65 + i), text: s.text, mark: s.marked ? "strong" : l.mark };
    });
  } else {
    prompt = [...prompt, ...d.loose.map((l) => l.text)];
  }

  const base: EditorQuestion = {
    id: uid(),
    type: "single",
    prompt: prompt.join("\n").trim(),
    imageId: null,
    options: [],
    left: [],
    right: [],
    correct: [],
    pairs: {},
    explanation: d.explanation.join("\n").trim(),
    lessonId: null,
    lessonSeconds: null,
  };

  if (d.matching) {
    const left: ChoiceItem[] = d.left.map((text) => ({ id: sid(), text }));
    const right = d.right.map((r) => ({ id: sid(), text: r.text, letter: r.letter }));
    const pairs: Record<string, string> = {};
    if (answer) {
      for (const [n, l] of pairsFrom(answer)) {
        const lft = left[n - 1];
        const rgt = right.find((r) => r.letter === l);
        if (lft && rgt) pairs[lft.id] = rgt.id;
      }
    }
    for (const [li, ri] of d.explicitPairs) pairs[left[li]!.id] ??= right[ri]!.id;
    return { ...base, type: "matching", left, right: right.map(({ id, text }) => ({ id, text })), pairs };
  }

  const options = opts.map((o) => ({ id: sid(), text: o.text, letter: o.letter, mark: o.mark }));
  let correct: string[] = [];
  if (answer) {
    const ls = new Set(letters(answer));
    correct = options.filter((o) => ls.has(o.letter)).map((o) => o.id);
  }
  if (correct.length === 0) correct = options.filter((o) => o.mark === "strong").map((o) => o.id);
  if (correct.length === 0) {
    const bold = options.filter((o) => o.mark === "bold");
    if (bold.length > 0 && bold.length < options.length) correct = bold.map((o) => o.id);
  }
  const multiple = correct.length > 1 || MULTIPLE.test(base.prompt);
  return {
    ...base,
    type: multiple ? "multiple" : "single",
    options: options.map(({ id, text }) => ({ id, text })),
    correct,
  };
}
