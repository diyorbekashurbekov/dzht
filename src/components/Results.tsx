import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { startTest } from "@/lib/assess/actions";
import type { AttemptView, ResultRow } from "@/lib/assess/student";
import { FeedbackNote } from "./FeedbackNote";
import { QuestionView } from "./QuestionView";

interface Props {
  title: string;
  back: { href: string; label: string };
  selfHref: string;
  next: { href: string; label: string } | null;
  view: AttemptView;
  rows: ResultRow[];
}

/** Тапсырылған жұмыстың нәтижесі: балл және әр сұрақтың талдауы. */
export function Results({ title, back, selfHref, next, view, rows }: Props) {
  const wrong = rows.filter((r) => !r.feedback.isCorrect);
  const score = rows.reduce((s, r) => s + r.feedback.points, 0);
  const max = rows.reduce((s, r) => s + r.feedback.maxPoints, 0);
  const restart = startTest.bind(null, view.testId);

  return (
    <main className="page">
      <Link className="backlink" href={back.href}>
        <ChevronLeft size={22} />
        {back.label}
      </Link>
      <p className="muted" style={{ marginTop: 8 }}>
        {title}
      </p>
      <div className="score">
        <b className="num">
          {score}
          <span> / {max}</span>
        </b>
        <p>
          {wrong.length === 0 ? "Барлық сұраққа дұрыс жауап бердіңіз." : `Толық дұрыс: ${rows.length - wrong.length} сұрақ, барлығы ${rows.length}.`}
        </p>
      </div>
      <form className="add-row" action={restart}>
        {next && (
          <Link className="btn btn--primary" href={next.href}>
            {next.label}
          </Link>
        )}
        <button className={next ? "btn" : "btn btn--primary"}>Қайта тапсыру</button>
      </form>
      <section>
        <h2 style={{ marginBottom: 14 }}>Жауаптарды талдау</h2>
        {rows.map((r, i) => (
          <article key={r.question.id} className="result-q">
            <p className="result-q__head num">
              <span>{i + 1}-сұрақ</span>
              <b data-ok={r.feedback.isCorrect}>
                {r.feedback.points} / {r.feedback.maxPoints} балл
              </b>
            </p>
            <QuestionView
              question={r.question}
              passage={
                r.question.passageId !== rows[i - 1]?.question.passageId
                  ? view.passages.find((p) => p.id === r.question.passageId)
                  : null
              }
              response={r.response}
              answerKey={r.feedback.key}
            />
            <FeedbackNote feedback={r.feedback} returnTo={selfHref} showVerdict={false} />
          </article>
        ))}
      </section>
    </main>
  );
}
