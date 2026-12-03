"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { positionKey, store, type SavedPosition } from "@/lib/client";
import { formatTime } from "@/lib/format";

/** Осы құрылғыда жаңа ғана тоқтатқан уақыт серверге жетіп үлгермесе де дұрыс көрсетеді. */
export function ResumeButton({ id, saved }: { id: string; saved: SavedPosition }) {
  const [t, setT] = useState(saved.t);
  useEffect(() => {
    const local = store.get<SavedPosition>(positionKey(id));
    setT(local && local.at > saved.at ? local.t : saved.t);
  }, [id, saved.t, saved.at]);
  return (
    <Link className="btn btn--primary num" href={`/sabaq/${id}`}>
      Сабақты жалғастыру · {formatTime(t)}
    </Link>
  );
}
