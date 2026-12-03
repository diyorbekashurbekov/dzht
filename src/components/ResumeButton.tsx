"use client";

import { Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { positionKey, store, type SavedPosition } from "@/lib/client";
import { formatTime } from "@/lib/format";
import { FORWARD } from "./Screen";

/** Осы құрылғыда жаңа ғана тоқтатқан уақыт серверге жетіп үлгермесе де дұрыс көрсетеді. */
export function ResumeButton({ id, saved, duration }: { id: string; saved: SavedPosition; duration: number | null }) {
  const [t, setT] = useState(saved.t);
  useEffect(() => {
    const local = store.get<SavedPosition>(positionKey(id));
    setT(local && local.at > saved.at ? local.t : saved.t);
  }, [id, saved.t, saved.at]);
  return (
    <>
      {duration ? (
        <div className="hero__progress num" aria-hidden="true">
          <i>
            <b style={{ width: `${Math.min(100, (t / duration) * 100)}%` }} />
          </i>
          <span>{formatTime(duration)}</span>
        </div>
      ) : null}
      <Link className="btn btn--light btn--large num" href={`/sabaq/${id}`} transitionTypes={FORWARD}>
        <Play size={20} fill="currentColor" aria-hidden="true" />
        Сабақты жалғастыру · {formatTime(t)}
      </Link>
    </>
  );
}
