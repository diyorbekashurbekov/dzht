import { CircleCheck, CircleX } from "lucide-react";
import Link from "next/link";
import type { Feedback } from "@/lib/assess/types";
import { formatTime } from "@/lib/format";

/** Жауаптан кейінгі түсіндірме және сабақтың дәл сол жеріне сілтеме. */
export function FeedbackNote({ feedback: f, returnTo, showVerdict = true }: { feedback: Feedback; returnTo: string; showVerdict?: boolean }) {
  const partial = !f.isCorrect && f.points > 0;
  const href = f.lesson
    ? `/sabaq/${f.lesson.id}?${new URLSearchParams({ t: String(f.lesson.seconds ?? 0), qaitu: returnTo })}`
    : null;
  if (!showVerdict && !f.explanation && !(href && !f.isCorrect)) return null;
  return (
    <div className="feedback appear" data-ok={f.isCorrect} role="status">
      {showVerdict && (
        <p className="feedback__verdict" style={{ marginTop: 0 }}>
          {f.isCorrect ? <CircleCheck size={24} /> : <CircleX size={24} />}
          {f.isCorrect ? "Дұрыс" : partial ? `Жартылай дұрыс, ${f.points} / ${f.maxPoints} балл` : "Қате"}
        </p>
      )}
      {f.explanation && <p>{f.explanation}</p>}
      {href && !f.isCorrect && (
        <Link className="btn btn--small num" href={href}>
          {f.lesson!.seconds ? `Түсіндірмесін көру · ${formatTime(f.lesson!.seconds)}` : "Сабақты қайта көру"}
        </Link>
      )}
    </div>
  );
}
