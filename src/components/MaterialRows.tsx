import { BookOpen, Check, ListChecks, Lock, Play } from "lucide-react";
import Link from "next/link";
import { materialHref, type SyllabusItem } from "@/lib/course";
import { formatDuration, formatTime } from "@/lib/format";

const ICONS = { video: Play, block: BookOpen, test: ListChecks } as const;

function meta(i: SyllabusItem, locked: boolean): string {
  if (i.kind === "video") {
    const len = formatDuration(i.durationSeconds);
    return !locked && !i.done && i.positionSeconds > 0 ? `${len}, ${formatTime(i.positionSeconds)} тұсында тоқтаған` : len;
  }
  if (i.kind === "block") return `Блок, ${i.count} бет`;
  return `Тест, ${i.count} сұрақ`;
}

export function MaterialRows({ items, locked, currentId }: { items: SyllabusItem[]; locked: boolean; currentId?: string }) {
  return (
    <ul className="rows">
      {items.map((i) => {
        const Icon = ICONS[i.kind];
        const body = (
          <>
            <Icon className="row__icon" size={22} strokeWidth={1.8} aria-hidden="true" />
            <span>
              <span className="row__title" style={{ display: "block" }}>
                {i.title}
              </span>
              <span className="row__meta num" style={{ display: "block" }}>
                {meta(i, locked)}
              </span>
            </span>
            {locked ? (
              <Lock size={18} className="row__icon" aria-label="Жабық" />
            ) : i.done ? (
              <Check size={22} strokeWidth={2.4} color="var(--green)" aria-label="Аяқталған" />
            ) : (
              <span />
            )}
          </>
        );
        return (
          <li key={i.id}>
            {locked ? (
              <div className="row">{body}</div>
            ) : (
              <Link className="row" href={materialHref(i.kind, i.id)} data-done={i.done} aria-current={i.id === currentId ? "true" : undefined}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
