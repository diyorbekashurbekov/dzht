import { Check, Minus, Play, X } from "lucide-react";
import Link from "next/link";
import type { Feedback } from "@/lib/assess/types";
import { formatTime } from "@/lib/format";
import { FORWARD } from "./Screen";

/** Жауаптан кейінгі түсіндірме және сабақтың дәл сол жеріне сілтеме. */
export function FeedbackNote({ feedback: f, returnTo, showVerdict = true }: { feedback: Feedback; returnTo: string; showVerdict?: boolean }) {
  const partial = !f.isCorrect && f.points > 0;
  const href = f.lesson
    ? `/sabaq/${f.lesson.id}?${new URLSearchParams({ t: String(f.lesson.seconds ?? 0), qaitu: returnTo })}`
    : null;
  if (!showVerdict && !f.explanation && !(href && !f.isCorrect)) return null;
  return (
    <div className="feedback appear" data-ok={f.isCorrect} data-part={partial || undefined} role="status">
      {showVerdict && (
        <p className="feedback__verdict" style={{ marginTop: 0 }}>
          <i aria-hidden="true">{f.isCorrect ? <Check size={18} strokeWidth={3.2} /> : partial ? <Minus size={18} strokeWidth={3.2} /> : <X size={18} strokeWidth={3.2} />}</i>
          {f.isCorrect ? "Дұрыс" : partial ? `Жартылай дұрыс, ${f.points} / ${f.maxPoints} балл` : "Қате"}
        </p>
      )}
      {f.explanation && <p>{f.explanation}</p>}
      {href && !f.isCorrect && (
        <Link className="btn btn--small num" href={href} transitionTypes={FORWARD}>
          <Play size={15} fill="currentColor" aria-hidden="true" />
          {f.lesson!.seconds ? `Түсіндірмесін көру · ${formatTime(f.lesson!.seconds)}` : "Сабақты қайта көру"}
        </Link>
      )}
    </div>
  );
}
