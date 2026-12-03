import { BookOpen, Check, ChevronRight, ListChecks, Lock, Play } from "lucide-react";
import Link from "next/link";
import { materialHref, type SyllabusItem } from "@/lib/course";
import { formatDuration, formatTime } from "@/lib/format";
import { FORWARD } from "./Screen";

const ICONS = { video: Play, block: BookOpen, test: ListChecks } as const;

function meta(i: SyllabusItem, locked: boolean): string {
  if (i.kind === "video") {
    const len = ["Видео", formatDuration(i.durationSeconds)].filter(Boolean).join(", ");
    return !locked && !i.done && i.positionSeconds > 0 ? `Видео, ${formatTime(i.positionSeconds)} тұсында тоқтадыңыз` : len;
  }
  if (i.kind === "block") return `Блок, ${i.count} бет`;
  return `Тест, ${i.count} сұрақ`;
}

interface Props {
  items: SyllabusItem[];
  locked: boolean;
  /** Қазір ашық тұрған материал. */
  currentId?: string;
  /** Оқушының келесі қадамы: тізімде ерекше көрінеді. */
  nextId?: string;
}

export function MaterialRows({ items, locked, currentId, nextId }: Props) {
  return (
    <ul className="rows">
      {items.map((i) => {
        const Icon = ICONS[i.kind];
        const now = i.id === currentId;
        const body = (
          <>
            <span className="tile" data-kind={i.kind} aria-hidden="true">
              {now ? (
                <span className="eq">
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <Icon size={20} strokeWidth={2} fill={i.kind === "video" ? "currentColor" : "none"} />
              )}
            </span>
            <span className="row__main">
              {i.id === nextId && <span className="row__next">Келесі қадам</span>}
              <span className="row__title">{i.title}</span>
              <span className="row__meta num">{meta(i, locked)}</span>
              {i.kind === "video" && !locked && !i.done && i.positionSeconds > 0 && i.durationSeconds ? (
                <span className="row__bar" aria-hidden="true">
                  <i style={{ width: `${Math.min(100, (i.positionSeconds / i.durationSeconds) * 100)}%` }} />
                </span>
              ) : null}
            </span>
            {locked ? (
              <Lock size={18} className="chev" aria-label="Жабық" />
            ) : i.done ? (
              <span className="done-mark" role="img" aria-label="Аяқталған">
                <Check size={15} strokeWidth={3.2} />
              </span>
            ) : (
              <ChevronRight className="chev" size={20} strokeWidth={2.4} aria-hidden="true" />
            )}
          </>
        );
        return (
          <li key={i.id}>
            {locked ? (
              <div className="row">{body}</div>
            ) : (
              <Link className="row" href={materialHref(i.kind, i.id)} data-done={i.done} data-next={i.id === nextId} aria-current={now ? "true" : undefined} transitionTypes={FORWARD}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
