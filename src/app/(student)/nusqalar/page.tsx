import { ChevronRight, FileCheck2, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LockedHead } from "@/components/LockedHead";
import { requireViewer } from "@/lib/access";
import { listMocks } from "@/lib/assess/student";
import { getSettings } from "@/lib/course";

export const metadata: Metadata = { title: "ДЖТ нұсқалары" };

export default async function MocksPage() {
  const viewer = await requireViewer();
  const mocks = await listMocks(viewer);
  const locked = !viewer.hasAccess;
  return (
    <>
      <header className="page-head">
        <h1>ДЖТ нұсқалары</h1>
      </header>
      {mocks.length === 0 ? (
        <p className="empty">Нұсқалар әлі жарияланбаған. Мұғалім қосқан бойда осы жерде шығады.</p>
      ) : (
        <ul className="rows">
          {mocks.map((m) => {
            const body = (
              <>
                <FileCheck2 className="row__icon" size={22} strokeWidth={1.8} aria-hidden="true" />
                <span>
                  <span className="row__title" style={{ display: "block" }}>
                    {m.title}
                  </span>
                  <span className="row__meta num" style={{ display: "block" }}>
                    {m.open
                      ? "Аяқталмаған, жалғастыруға болады"
                      : m.score !== null
                        ? `Соңғы нәтиже: ${m.score} / ${m.maxScore}`
                        : `${m.count} сұрақ`}
                  </span>
                </span>
                {locked ? (
                  <Lock className="row__icon" size={18} aria-label="Жабық" />
                ) : (
                  <ChevronRight size={20} color="var(--line-strong)" aria-hidden="true" />
                )}
              </>
            );
            return (
              <li key={m.id}>
                {locked ? (
                  <div className="row">{body}</div>
                ) : (
                  <Link className="row" href={`/synaq/${m.id}`} data-done={m.score !== null}>
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {locked && (
        <div className="section">
          <LockedHead email={viewer.email} contactUrl={(await getSettings()).contactUrl} />
        </div>
      )}
    </>
  );
}
