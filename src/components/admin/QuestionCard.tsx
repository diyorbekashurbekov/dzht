"use client";

import { ArrowDown, ArrowUp, ChevronDown, ImagePlus, Trash2 } from "lucide-react";
import { memo, useRef, useState } from "react";
import { questionProblems } from "@/lib/assess/complete";
import type { ChoiceItem, EditorQuestion, QuestionType } from "@/lib/assess/types";
import { formatTime, letter, parseTime } from "@/lib/format";
import { OptionRow } from "./OptionRow";
import { useToast } from "./useAct";

export interface LessonChoice {
  id: string;
  title: string;
  topicTitle: string;
  durationSeconds: number | null;
}

interface Props {
  q: EditorQuestion;
  number: number;
  testId: string;
  lessons: LessonChoice[];
  onChange: (id: string, fn: (q: EditorQuestion) => EditorQuestion) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
}

const TYPES: { value: QuestionType; label: string }[] = [
  { value: "single", label: "Бір жауап" },
  { value: "multiple", label: "Көп жауап" },
  { value: "matching", label: "Сәйкестендіру" },
];

const sid = () => crypto.randomUUID().slice(0, 8);
export const blankItem = (): ChoiceItem => ({ id: sid(), text: "" });

export function blankQuestion(): EditorQuestion {
  return {
    id: crypto.randomUUID(),
    type: "single",
    prompt: "",
    imageId: null,
    options: [blankItem(), blankItem(), blankItem(), blankItem()],
    left: [],
    right: [],
    correct: [],
    pairs: {},
    explanation: "",
    lessonId: null,
    lessonSeconds: null,
  };
}

/** Түрін ауыстырғанда жазылған мәтін жоғалмайды. */
function changeType(q: EditorQuestion, type: QuestionType): EditorQuestion {
  if (type === q.type) return q;
  if (type === "matching") {
    return {
      ...q,
      type,
      left: q.left.length ? q.left : [blankItem(), blankItem()],
      right: q.right.length ? q.right : q.options.length ? q.options.map((o) => ({ ...o, id: sid() })) : [blankItem(), blankItem(), blankItem(), blankItem()],
    };
  }
  const options = q.options.length ? q.options : q.right.map((r) => ({ ...r, id: sid() }));
  return { ...q, type, options, correct: type === "single" ? q.correct.slice(0, 1) : q.correct };
}

async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Сурет оқылмады"))), "image/jpeg", 0.88));
}

export const QuestionCard = memo(function QuestionCard({ q, number, testId, lessons, onChange, onRemove, onMove }: Props) {
  const toast = useToast();
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [activeLeft, setActiveLeft] = useState<string | null>(null);
  const [time, setTime] = useState(q.lessonSeconds === null ? "" : formatTime(q.lessonSeconds));
  const file = useRef<HTMLInputElement>(null);
  const problems = questionProblems(q);
  const set = (fn: (q: EditorQuestion) => EditorQuestion) => onChange(q.id, fn);
  const timeBad = time.trim() !== "" && parseTime(time) === null;

  function mark(optionId: string) {
    set((x) => ({
      ...x,
      correct:
        x.type === "single"
          ? x.correct.length === 1 && x.correct[0] === optionId
            ? []
            : [optionId]
          : x.correct.includes(optionId)
            ? x.correct.filter((c) => c !== optionId)
            : [...x.correct, optionId],
    }));
  }

  function addTo(list: "options" | "left" | "right", after?: string, lines?: string[]) {
    const fresh = (lines ?? [""]).map((text) => ({ id: sid(), text }));
    setLastAdded(fresh[fresh.length - 1]!.id);
    set((x) => {
      const i = after ? x[list].findIndex((o) => o.id === after) : x[list].length - 1;
      const keep = lines && after && !x[list][i]?.text.trim() ? x[list].filter((o) => o.id !== after) : x[list];
      const at = keep === x[list] ? i + 1 : i;
      let next = [...keep.slice(0, at), ...fresh, ...keep.slice(at)];
      // Қойылған жолдар дайын тұрған бос жолдардың орнын басады.
      if (lines) next = next.filter((o) => o.text.trim() !== "" || fresh.includes(o));
      return { ...x, [list]: next.slice(0, 12) };
    });
  }

  function removeFrom(list: "options" | "left" | "right", id: string) {
    set((x) => ({
      ...x,
      [list]: x[list].filter((o) => o.id !== id),
      correct: x.correct.filter((c) => c !== id),
      pairs: Object.fromEntries(Object.entries(x.pairs).filter(([l, r]) => l !== id && r !== id)),
    }));
  }

  function setText(list: "options" | "left" | "right", id: string, text: string) {
    set((x) => ({ ...x, [list]: x[list].map((o) => (o.id === id ? { ...o, text } : o)) }));
  }

  /* ── Сәйкестендіру: сол жолды, сосын оның жұбын басады ── */
  const firstOpen = q.left.find((l) => !q.pairs[l.id])?.id ?? null;
  const active = activeLeft && q.left.some((l) => l.id === activeLeft) ? activeLeft : firstOpen;

  function pair(rightId: string) {
    if (!active) return;
    set((x) => {
      const next = Object.fromEntries(Object.entries(x.pairs).filter(([l, r]) => l !== active && r !== rightId));
      if (x.pairs[active] !== rightId) next[active] = rightId;
      return { ...x, pairs: next };
    });
    setActiveLeft(null);
  }

  async function addImage(f: File | undefined) {
    if (!f) return;
    try {
      const res = await fetch(`/api/admin/tests/${testId}/image`, { method: "POST", body: await shrink(f) });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? "Сурет жүктелмеді");
      set((x) => ({ ...x, imageId: data.id! }));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Сурет жүктелмеді", true);
    } finally {
      if (file.current) file.current.value = "";
    }
  }

  return (
    <article className="qcard" id={`q-${q.id}`} data-flag={problems.length > 0} data-testid="question">
      <div className="qcard__head">
        <span className="qcard__num num">{number}</span>
        <div className="seg" role="group" aria-label="Сұрақ түрі">
          {TYPES.map((t) => (
            <button key={t.value} type="button" aria-pressed={q.type === t.value} onClick={() => set((x) => changeType(x, t.value))}>
              {t.label}
            </button>
          ))}
        </div>
        <span className="admin__spacer" />
        <button type="button" className="icon-btn" aria-label="Сурет қосу" onClick={() => file.current?.click()}>
          <ImagePlus size={20} />
        </button>
        <button type="button" className="icon-btn" aria-label="Жоғары жылжыту" onClick={() => onMove(q.id, -1)}>
          <ArrowUp size={20} />
        </button>
        <button type="button" className="icon-btn" aria-label="Төмен жылжыту" onClick={() => onMove(q.id, 1)}>
          <ArrowDown size={20} />
        </button>
        <button type="button" className="icon-btn" aria-label={`${number}-сұрақты өшіру`} onClick={() => onRemove(q.id)}>
          <Trash2 size={19} />
        </button>
        <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void addImage(e.target.files?.[0])} />
      </div>

      <textarea
        className="textarea"
        style={{ minHeight: 58 }}
        value={q.prompt}
        aria-label={`${number}-сұрақтың мәтіні`}
        placeholder="Сұрақ мәтіні"
        onChange={(e) => set((x) => ({ ...x, prompt: e.target.value }))}
      />
      {q.imageId && (
        <div style={{ display: "flex", alignItems: "end", gap: 12 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="q-image" style={{ maxHeight: 160 }} src={`/api/media/asset/${q.imageId}`} alt="" />
          <button type="button" className="btn btn--small" onClick={() => set((x) => ({ ...x, imageId: null }))}>
            Суретті алып тастау
          </button>
        </div>
      )}

      {q.type === "matching" ? (
        <div className="pair-grid" style={{ marginTop: 16 }}>
          <div>
            <p className="field-label">Сол жақ: жолды басып таңдаңыз</p>
            {q.left.map((l, i) => {
              const r = q.right.findIndex((x) => x.id === q.pairs[l.id]);
              return (
                <OptionRow
                  key={l.id}
                  badge={String(i + 1)}
                  text={l.text}
                  on={r !== -1}
                  active={active === l.id}
                  role="button"
                  pairText={r !== -1 ? `${letter(r)}. ${q.right[r]!.text}` : null}
                  placeholder={`${i + 1}-жол`}
                  autoEdit={lastAdded === l.id}
                  onMark={() => setActiveLeft(l.id)}
                  onText={(t) => setText("left", l.id, t)}
                  onRemove={q.left.length > 2 ? () => removeFrom("left", l.id) : null}
                  onEnter={i === q.left.length - 1 ? () => addTo("left", l.id) : undefined}
                  onPasteLines={(lines) => addTo("left", l.id, lines)}
                />
              );
            })}
            <button type="button" className="btn btn--small btn--quiet" onClick={() => addTo("left")}>
              Жол қосу
            </button>
          </div>
          <div>
            <p className="field-label">Оң жақ: соның сәйкесін басыңыз</p>
            {q.right.map((r, i) => {
              const l = q.left.findIndex((x) => q.pairs[x.id] === r.id);
              return (
                <OptionRow
                  key={r.id}
                  badge={letter(i)}
                  text={r.text}
                  on={l !== -1}
                  role="button"
                  pairText={l !== -1 ? `${l + 1}-жолдың сәйкесі` : null}
                  placeholder={`${letter(i)} жауабы`}
                  autoEdit={lastAdded === r.id}
                  onMark={() => pair(r.id)}
                  onText={(t) => setText("right", r.id, t)}
                  onRemove={q.right.length > 2 ? () => removeFrom("right", r.id) : null}
                  onEnter={i === q.right.length - 1 ? () => addTo("right", r.id) : undefined}
                  onPasteLines={(lines) => addTo("right", r.id, lines)}
                />
              );
            })}
            <button type="button" className="btn btn--small btn--quiet" onClick={() => addTo("right")}>
              Жауап қосу
            </button>
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 16 }} role={q.type === "single" ? "radiogroup" : "group"} aria-label={`${number}-сұрақтың жауаптары`}>
          {q.options.map((o, i) => (
            <OptionRow
              key={o.id}
              badge={letter(i)}
              text={o.text}
              on={q.correct.includes(o.id)}
              role={q.type === "single" ? "radio" : "checkbox"}
              placeholder={`${letter(i)} жауабы`}
              autoEdit={lastAdded === o.id}
              onMark={() => mark(o.id)}
              onText={(t) => setText("options", o.id, t)}
              onRemove={q.options.length > 2 ? () => removeFrom("options", o.id) : null}
              onEnter={i === q.options.length - 1 && q.options.length < 12 ? () => addTo("options", o.id) : undefined}
              onPasteLines={(lines) => addTo("options", o.id, lines)}
            />
          ))}
          <button type="button" className="btn btn--small btn--quiet" onClick={() => addTo("options")} disabled={q.options.length >= 12}>
            Жауап қосу
          </button>
        </div>
      )}

      {problems.length > 0 && (
        <p className="qcard__problem" role="status">
          {problems.join(". ")}
        </p>
      )}

      <details className="extra" open={Boolean(q.explanation || q.lessonId) || undefined}>
        <summary>
          Түсіндірме және сабақ сілтемесі
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <div className="extra__grid">
          <label className="field">
            <span>Түсіндірме</span>
            <textarea className="textarea" style={{ minHeight: 58 }} value={q.explanation} onChange={(e) => set((x) => ({ ...x, explanation: e.target.value }))} />
          </label>
          <div className="extra__grid extra__grid--2">
            <label className="field">
              <span>Қай сабақта түсіндірілген</span>
              <select className="select" value={q.lessonId ?? ""} onChange={(e) => set((x) => ({ ...x, lessonId: e.target.value || null }))}>
                <option value="">Таңдалмаған</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.topicTitle}: {l.title}
                  </option>
                ))}
              </select>
            </label>
            {q.lessonId && (
              <label className="field">
                <span>Видеодағы уақыты</span>
                <input
                  className="input num"
                  inputMode="numeric"
                  placeholder="12:40"
                  value={time}
                  aria-invalid={timeBad}
                  onChange={(e) => {
                    setTime(e.target.value);
                    const s = parseTime(e.target.value);
                    if (s !== null || e.target.value.trim() === "") set((x) => ({ ...x, lessonSeconds: s }));
                  }}
                />
                {timeBad && <span className="hint">Мысалы: 12:40</span>}
              </label>
            )}
          </div>
        </div>
      </details>
    </article>
  );
});
