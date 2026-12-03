"use client";

import { ChevronLeft, LayoutGrid, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { isAnswered } from "@/lib/assess/grade";
import type { AnswerResponse, StudentPassage, StudentQuestion } from "@/lib/assess/types";
import { api, ApiError, store } from "@/lib/client";
import { QuestionView } from "./QuestionView";
import { BACK } from "./Screen";

interface Saved {
  response: AnswerResponse;
  seq: number;
}
interface Props {
  attemptId: string;
  title: string;
  questions: StudentQuestion[];
  passages: StudentPassage[];
  answers: Record<string, Saved>;
}

/** ДЖТ нұсқасы: жауап өзі сақталады, дұрыс-бұрысы тапсырғаннан кейін ғана ашылады. */
export function MockExam({ attemptId, title, questions, passages, answers: initial }: Props) {
  const router = useRouter();
  const pendingKey = `dzht:exam:${attemptId}`;
  const [answers, setAnswers] = useState(initial);
  const [index, setIndex] = useState(0);
  const [view, setView] = useState<"question" | "review">("question");
  const [state, setState] = useState<"saved" | "saving" | "offline">("saved");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Серверге әлі жетпеген жауаптар. Бет жабылса да құрылғыда қалады.
  const pending = useRef<Record<string, Saved>>({});
  const flushing = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);

  const persist = useCallback(() => {
    if (Object.keys(pending.current).length === 0) store.remove(pendingKey, "local");
    else store.set(pendingKey, pending.current, "local");
  }, [pendingKey]);

  /** Кезектегі жауаптарды жібереді. Бәрі жетсе — true. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    flushing.current ??= (async () => {
      try {
        while (Object.keys(pending.current).length > 0) {
          setState("saving");
          const [questionId, item] = Object.entries(pending.current)[0]!;
          await api(`/api/attempts/${attemptId}/responses`, "PUT", { questionId, ...item });
          // Сақталып жатқанда оқушы жауабын өзгертсе, жаңасы кезекте қалады.
          if (pending.current[questionId]?.seq === item.seq) delete pending.current[questionId];
          persist();
        }
        setState("saved");
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.data.submitted) {
          pending.current = {};
          persist();
          router.refresh();
        } else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          location.assign("/jabyq");
        } else {
          setState("offline");
          timer.current = setTimeout(() => void flush(), 4000);
        }
        return false;
      } finally {
        flushing.current = null;
      }
    })();
    return flushing.current;
  }, [attemptId, persist, router]);

  useEffect(() => {
    const left = store.get<Record<string, Saved>>(pendingKey, "local") ?? {};
    const newer = Object.entries(left).filter(([id, s]) => s.seq > (initial[id]?.seq ?? 0));
    if (newer.length > 0) {
      pending.current = Object.fromEntries(newer);
      setAnswers((a) => ({ ...a, ...pending.current }));
      void flush();
    } else store.remove(pendingKey, "local");

    const online = () => void flush();
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      clearTimeout(timer.current);
    };
    // Бет ашылғанда бір рет қана: initial кейін өзгермейді.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, flush]);

  // Сақталмаған жауап тұрса, бетті жабардан бұрын ескертеміз.
  useEffect(() => {
    if (state === "saved") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);

  function change(questionId: string, response: AnswerResponse) {
    const item = { response, seq: Math.max(Date.now(), (answers[questionId]?.seq ?? 0) + 1) };
    setAnswers((a) => ({ ...a, [questionId]: item }));
    pending.current[questionId] = item;
    persist();
    setState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 350);
  }

  function open(i: number) {
    setIndex(i);
    setView("question");
    window.scrollTo(0, 0);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    if (!(await flush())) {
      setBusy(false);
      setError("Соңғы жауаптар сақталмады. Интернет қосылғанда қайта басыңыз.");
      return;
    }
    try {
      await api(`/api/attempts/${attemptId}/submit`, "POST", {});
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.data.submitted) return router.refresh();
      setBusy(false);
      setError(e instanceof ApiError ? e.message : "Тапсырылмады. Қайта басып көріңіз.");
    }
  }

  useEffect(() => {
    if (confirming) dialog.current?.showModal();
    else dialog.current?.close();
  }, [confirming]);

  const q = questions[index]!;
  const answeredIds = new Set(questions.filter((x) => isAnswered(x.type, x.left.length, answers[x.id]?.response)).map((x) => x.id));
  const empty = questions.length - answeredIds.size;
  const last = index === questions.length - 1;

  return (
    <main className="quiz">
      <div>
        <div className="quiz__bar">
          {view === "review" ? (
            <button className="navbar__back" onClick={() => setView("question")} aria-label="Сұраққа оралу">
              <ChevronLeft size={25} strokeWidth={2.2} />
            </button>
          ) : (
            <Link className="navbar__back" href="/nusqalar" transitionTypes={BACK} aria-label="ДЖТ нұсқалары">
              <X size={22} strokeWidth={2.2} />
            </Link>
          )}
          <span className="quiz__title">{title}</span>
          <span className="save-state" data-bad={state === "offline"} role="status">
            {state === "saved" ? "Сақталды" : state === "saving" ? "Сақталуда…" : "Интернет жоқ, жауап құрылғыда тұр"}
          </span>
        </div>
        <div className="quiz__progress" aria-hidden="true">
          <i style={{ width: `${(answeredIds.size / questions.length) * 100}%` }} />
        </div>
      </div>

      <div className="quiz__body" key={view === "question" ? q.id : "review"}>
        {view === "question" ? (
          <>
            <p className="quiz__no num">
              {index + 1}-сұрақ, барлығы {questions.length}
            </p>
            <QuestionView
              key={q.id}
              question={q}
              passage={passages.find((p) => p.id === q.passageId)}
              response={answers[q.id]?.response ?? null}
              onChange={(r) => change(q.id, r)}
            />
          </>
        ) : (
          <>
            <h1>Тапсырар алдында тексеріңіз</h1>
            <p className="muted" style={{ margin: "8px 0 22px" }}>
              {empty === 0 ? "Барлық сұраққа жауап берілді." : `${empty} сұрақ жауапсыз қалды. Нөмірін басып, сұраққа оралыңыз.`}
            </p>
            <div className="grid-nums">
              {questions.map((x, i) => (
                <button
                  key={x.id}
                  className="num"
                  data-on={answeredIds.has(x.id)}
                  aria-label={`${i + 1}-сұрақ, ${answeredIds.has(x.id) ? "жауап берілген" : "жауапсыз"}`}
                  onClick={() => open(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            {error && (
              <p className="note note--error" style={{ marginTop: 20 }} role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </div>

      <div className="quiz__foot">
        {view === "question" ? (
          <>
            <button className="btn btn--round" onClick={() => open(index - 1)} disabled={index === 0} aria-label="Алдыңғы сұрақ">
              <ChevronLeft size={24} />
            </button>
            <button className="btn btn--round" onClick={() => setView("review")} aria-label="Барлық сұрақ">
              <LayoutGrid size={22} />
            </button>
            <button className="btn btn--primary btn--large" onClick={() => (last ? setView("review") : open(index + 1))}>
              {last ? "Жауаптарды тексеру" : "Келесі сұрақ"}
            </button>
          </>
        ) : (
          <button className="btn btn--primary btn--large" onClick={() => setConfirming(true)} disabled={busy}>
            {busy ? "Тапсырылуда…" : "Жұмысты тапсыру"}
          </button>
        )}
      </div>

      <dialog ref={dialog} className="sheet" onClose={() => setConfirming(false)}>
        <h2>Жұмысты тапсырасыз ба?</h2>
        <p>{empty > 0 ? `${empty} сұрақ жауапсыз. ` : ""}Тапсырғаннан кейін жауаптарды өзгертуге болмайды.</p>
        <div className="dialog-actions">
          <button className="btn" onClick={() => setConfirming(false)}>
            Оралу
          </button>
          <button
            className="btn btn--primary"
            onClick={() => {
              setConfirming(false);
              void submit();
            }}
          >
            Тапсыру
          </button>
        </div>
      </dialog>
    </main>
  );
}
