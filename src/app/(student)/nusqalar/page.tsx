import { ChevronRight, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AnswerSheet } from "@/components/AnswerSheet";
import { LockedHead } from "@/components/LockedHead";
import { Ring } from "@/components/Ring";
import { FORWARD, Screen } from "@/components/Screen";
import { requireViewer } from "@/lib/access";
import { listMocks } from "@/lib/assess/student";
import { getSettings } from "@/lib/course";

export const metadata: Metadata = { title: "ДЖТ нұсқалары" };

export default async function MocksPage() {
  const viewer = await requireViewer();
  const mocks = await listMocks(viewer);
  const locked = !viewer.hasAccess;
  // Бастап қойған нұсқасы, болмаса әлі тапсырмағанының біріншісі
  const next = locked ? undefined : (mocks.find((m) => m.open) ?? mocks.find((m) => m.score === null));
  return (
    <Screen>
      <div>
        <header className="page-head">
          <h1>ДЖТ нұсқалары</h1>
        </header>
        {next && (
          <section className="hero hero--exam">
            <AnswerSheet className="hero__sheet" />
            <div className="hero__body">
              <p className="hero__topic num">{next.open ? "Аяқталмаған нұсқа" : `${next.count} сұрақ`}</p>
              <h2>{next.title}</h2>
              <Link className="btn btn--light btn--large" href={`/synaq/${next.id}`} transitionTypes={FORWARD}>
                {next.open ? "Жалғастыру" : "Жұмысты бастау"}
              </Link>
            </div>
          </section>
        )}
        {mocks.length === 0 ? (
          <div className="soon">
            <AnswerSheet className="soon__sheet" />
            <h2>Нұсқалар жақында шығады</h2>
            <p>Мұғалім алғашқы нұсқаны ашқан сәтте осы бетте көрінеді.</p>
          </div>
        ) : (
          <ul className="mocks">
            {mocks.map((m, i) => {
              const share = m.score !== null && m.maxScore ? m.score / m.maxScore : 0;
              const body = (
                <>
                  <span className="mock__ring num" aria-hidden="true">
                    <Ring value={locked ? 0 : share} size={60} width={5} />
                    <b>{m.score !== null && !locked ? `${Math.round(share * 100)}%` : i + 1}</b>
                  </span>
                  <span className="mock__text">
                    <span className="row__title">{m.title}</span>
                    <span className="row__meta num">
                      {m.open
                        ? "Аяқталмаған, жалғастыруға болады"
                        : m.score !== null
                          ? `Соңғы нәтиже: ${m.score} / ${m.maxScore}`
                          : `${m.count} сұрақ`}
                    </span>
                  </span>
                  {locked ? <Lock className="chev" size={18} aria-label="Жабық" /> : <ChevronRight className="chev" size={20} strokeWidth={2.4} aria-hidden="true" />}
                </>
              );
              return (
                <li key={m.id}>
                  {locked ? (
                    <div className="mock">{body}</div>
                  ) : (
                    <Link className="mock" href={`/synaq/${m.id}`} data-open={m.open} transitionTypes={FORWARD}>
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
      </div>
    </Screen>
  );
}
