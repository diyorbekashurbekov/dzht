"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAnswered } from "@/lib/assess/grade";
import type { AnswerResponse, Feedback, StudentPassage, StudentQuestion } from "@/lib/assess/types";
import { api, ApiError } from "@/lib/client";
import { FeedbackNote } from "./FeedbackNote";
import { QuestionView } from "./QuestionView";
import { BACK } from "./Screen";

interface Props {
  attemptId: string;
  title: string;
  backHref: string;
  selfHref: string;
  questions: StudentQuestion[];
  passages: StudentPassage[];
  answered: Record<string, { response: AnswerResponse; feedback: Feedback }>;
}

/** Тақырып тесті: әр жауаптан кейін бірден тексеріледі. */
export function TopicQuiz({ attemptId, title, backHref, selfHref, questions, passages, answered }: Props) {
  const router = useRouter();
  const [done, setDone] = useState(answered);
  const [index, setIndex] = useState(() => Math.max(0, questions.findIndex((q) => !answered[q.id])));
  const [draft, setDraft] = useState<AnswerResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = questions[index]!;
  const result = done[q.id];
  const response = result?.response ?? draft;
  const ready = isAnswered(q.type, q.left.length, response);
  const last = index === questions.length - 1;
  const checkedCount = Object.keys(done).length;
  const number = index + 1;

  async function check() {
    if (!draft || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ response: AnswerResponse; feedback: Feedback }>(`/api/attempts/${attemptId}/check`, "POST", {
        questionId: q.id,
        response: draft,
      });
      setDone((d) => ({ ...d, [q.id]: { response: r.response, feedback: r.feedback } }));
    } catch (e) {
      if (e instanceof ApiError && e.data.submitted) router.refresh();
      else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) location.assign("/jabyq");
      else setError(e instanceof ApiError ? e.message : "Тексерілмеді. Қайта басып көріңіз.");
    } finally {
      setBusy(false);
    }
  }

  function go() {
    setDraft(null);
    setError(null);
    const next = questions.findIndex((x, i) => i > index && !done[x.id]);
    const any = next === -1 ? questions.findIndex((x) => !done[x.id]) : next;
    if (any === -1) router.refresh();
    else {
      setIndex(any);
      window.scrollTo(0, 0);
    }
  }

  return (
    <main className="quiz">
      <div>
        <div className="quiz__bar">
          <Link className="navbar__back" href={backHref} transitionTypes={BACK} aria-label={title}>
            <X size={22} strokeWidth={2.2} />
          </Link>
          <div className="quiz__segs" aria-hidden="true">
            {questions.map((x, i) => (
              <i key={x.id} data-now={i === index} data-ok={done[x.id] ? done[x.id]!.feedback.isCorrect : undefined} data-part={done[x.id] && !done[x.id]!.feedback.isCorrect && done[x.id]!.feedback.points > 0 ? true : undefined} />
            ))}
          </div>
          <span className="quiz__count num">
            {number} / {questions.length}
          </span>
        </div>
      </div>

      <div className="quiz__body" key={q.id}>
        <QuestionView
          key={q.id}
          question={q}
          passage={passages.find((p) => p.id === q.passageId)}
          response={response}
          onChange={result || busy ? undefined : setDraft}
          answerKey={result?.feedback.key}
        />
        {result && <FeedbackNote feedback={result.feedback} returnTo={selfHref} />}
        {error && (
          <p className="note note--error" style={{ marginTop: 18 }} role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="quiz__foot">
        {result ? (
          <button className="btn btn--primary btn--large" onClick={go}>
            {last || checkedCount === questions.length ? "Нәтижені көру" : "Келесі сұрақ"}
          </button>
        ) : (
          <button className="btn btn--primary btn--large" onClick={check} disabled={!ready || busy}>
            {busy ? "Тексерілуде…" : "Тексеру"}
          </button>
        )}
      </div>
    </main>
  );
}
