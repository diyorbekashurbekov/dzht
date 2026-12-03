"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import type { AnswerKey, AnswerResponse, StudentPassage, StudentQuestion } from "@/lib/assess/types";
import { letter } from "@/lib/format";

interface Props {
  question: StudentQuestion;
  passage?: StudentPassage | null;
  response: AnswerResponse | null;
  onChange?: (r: AnswerResponse) => void;
  /** Тексерілгеннен кейін ғана келеді. */
  answerKey?: AnswerKey | null;
}

const HINTS = {
  single: "Бір жауапты таңдаңыз",
  multiple: "Барлық дұрыс жауапты белгілеңіз",
  matching: "Алдымен жолды, сосын оның сәйкесін басыңыз",
} as const;

export function QuestionView({ question: q, passage, response, onChange, answerKey }: Props) {
  return (
    <div>
      {passage && <Passage body={passage.body} />}
      <h2 className="prompt">{q.prompt}</h2>
      {!answerKey && q.type !== "single" && <p className="prompt-hint">{HINTS[q.type]}</p>}
      {/* Жабық суретті Next оңтайландырушысы аша алмайды: ол оқушы cookie-ін жібермейді. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {q.imageId && <img className="q-image" src={`/api/media/asset/${q.imageId}`} alt="Сұраққа қатысты сурет" draggable={false} />}
      {q.type === "matching" ? (
        <Matching q={q} response={response} onChange={onChange} answerKey={answerKey} />
      ) : (
        <Choices q={q} response={response} onChange={onChange} answerKey={answerKey} />
      )}
    </div>
  );
}

function Passage({ body }: { body: string }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="passage" aria-label="Сұраққа қатысты мәтін">
      {open && <div className="passage__body">{body}</div>}
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Мәтінді жасыру" : "Мәтінді көрсету"}
      </button>
    </section>
  );
}

type PartProps = { q: StudentQuestion } & Pick<Props, "response" | "onChange" | "answerKey">;

function Choices({ q, response, onChange, answerKey }: PartProps) {
  const selected = response?.selected ?? [];
  const multi = q.type === "multiple";

  function pick(id: string) {
    if (!onChange) return;
    if (!multi) return onChange({ selected: [id] });
    onChange({ selected: selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id] });
  }

  return (
    <div className="answers" role={multi ? "group" : "radiogroup"} aria-label="Жауаптар">
      {q.options.map((o, i) => {
        const on = selected.includes(o.id);
        const right = answerKey?.correct?.includes(o.id) ?? false;
        const mark = answerKey ? (right ? "right" : on ? "wrong" : undefined) : undefined;
        return (
          <button
            key={o.id}
            type="button"
            role={multi ? "checkbox" : "radio"}
            aria-checked={on}
            className="answer"
            data-on={!answerKey && on}
            data-mark={mark}
            disabled={!onChange}
            onClick={() => pick(o.id)}
          >
            <span className={multi ? "answer__key answer__key--box" : "answer__key"}>
              {mark === "right" ? (
                <Check size={17} strokeWidth={3} />
              ) : mark === "wrong" ? (
                <X size={17} strokeWidth={3} />
              ) : (
                letter(i)
              )}
            </span>
            <span>{o.text}</span>
            <span className="answer__tag">
              {mark === "wrong" && "Сіздің жауабыңыз"}
              {mark === "right" && (on ? "Дұрыс белгіледіңіз" : "Дұрыс жауап")}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Matching({ q, response, onChange, answerKey }: PartProps) {
  const pairs = response?.pairs ?? {};
  const firstOpen = q.left.find((l) => !pairs[l.id])?.id ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const active = onChange ? (picked ?? firstOpen) : null;
  const textOf = (id: string | undefined) => q.right.find((r) => r.id === id)?.text;

  function assign(rightId: string) {
    if (!onChange || !active) return;
    const next = Object.fromEntries(Object.entries(pairs).filter(([l, r]) => l !== active && r !== rightId));
    next[active] = rightId;
    onChange({ pairs: next });
    setPicked(null);
  }

  return (
    <div className="answers">
      <div className="match-left">
        {q.left.map((l, i) => {
          const given = pairs[l.id];
          const right = answerKey?.pairs?.[l.id];
          const mark = answerKey ? (given === right ? "right" : "wrong") : undefined;
          const body = (
            <>
              <span className="answer__key">{mark === "right" ? <Check size={17} strokeWidth={3} /> : mark === "wrong" ? <X size={17} strokeWidth={3} /> : i + 1}</span>
              <span>{l.text}</span>
              <span className="match-slot">
                {given ? <b>{textOf(given)}</b> : answerKey ? "Жауап берілмеген" : "Сәйкесін таңдаңыз"}
                {mark === "wrong" && right && <> Дұрысы: {textOf(right)}</>}
              </span>
            </>
          );
          return onChange ? (
            <button key={l.id} type="button" data-active={active === l.id} aria-pressed={active === l.id} onClick={() => setPicked(l.id)}>
              {body}
            </button>
          ) : (
            <div key={l.id} data-mark={mark}>
              {body}
            </div>
          );
        })}
      </div>
      {onChange &&
        q.right.map((r, i) => {
          const used = Object.values(pairs).includes(r.id);
          return (
            <button key={r.id} type="button" className="answer" data-on={used} disabled={!active} onClick={() => assign(r.id)}>
              <span className="answer__key">{letter(i)}</span>
              <span>{r.text}</span>
              <span />
            </button>
          );
        })}
    </div>
  );
}
