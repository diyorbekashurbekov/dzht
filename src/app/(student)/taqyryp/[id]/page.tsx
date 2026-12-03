import { Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Globe } from "@/components/Globe";
import { LockedHead } from "@/components/LockedHead";
import { MaterialRows } from "@/components/MaterialRows";
import { NavBar } from "@/components/NavBar";
import { FORWARD, Screen } from "@/components/Screen";
import { requireViewer } from "@/lib/access";
import { getSettings, getSyllabus, materialHref, type SyllabusItem } from "@/lib/course";
import { formatTime } from "@/lib/format";
import { placeOf } from "@/lib/place";

export const metadata: Metadata = { title: "Тақырып" };

function nextLabel(i: SyllabusItem): string {
  if (i.kind === "video") return i.positionSeconds > 0 ? `Сабақты жалғастыру · ${formatTime(i.positionSeconds)}` : "Сабақты бастау";
  if (i.kind === "block") return i.started ? "Блокты жалғастыру" : "Блокты оқу";
  return i.started ? "Тестті жалғастыру" : "Тестті бастау";
}

export default async function TopicPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const syllabus = await getSyllabus(viewer);
  const index = syllabus.findIndex((t) => t.id === id);
  const topic = syllabus[index];
  if (!topic) notFound();
  const next = viewer.hasAccess ? topic.items.find((i) => !i.done) : undefined;

  return (
    <Screen>
      <div className="pushed">
        <NavBar back={{ href: "/", label: "Тақырыптар" }} title={topic.title} over />
        <header className="hero hero--page">
          <Globe className="hero__globe" night place={placeOf(topic.title)} lon={30 + index * 47} />
          <div className="hero__body">
            {topic.period && <p className="hero__topic num">{topic.period}</p>}
            <h1>{topic.title}</h1>
            {viewer.hasAccess && topic.items.length > 0 && (
              <>
                <div className="hero__steps" aria-hidden="true">
                  {topic.items.map((i) => (
                    <i key={i.id} data-done={i.done} data-started={i.started && !i.done} />
                  ))}
                </div>
                <p className="hero__count num">
                  {topic.doneCount === topic.items.length ? "Тақырып толық аяқталды" : `${topic.doneCount} / ${topic.items.length} қадам аяқталды`}
                </p>
              </>
            )}
            {next && (
              <Link className="btn btn--light btn--large num" href={materialHref(next.kind, next.id)} transitionTypes={FORWARD}>
                {next.kind === "video" && <Play size={20} fill="currentColor" aria-hidden="true" />}
                {nextLabel(next)}
              </Link>
            )}
          </div>
        </header>
        {topic.items.length === 0 ? (
          <p className="empty">Бұл тақырыптың материалдары әлі жарияланбаған.</p>
        ) : (
          <MaterialRows items={topic.items} locked={!viewer.hasAccess} nextId={next?.id} />
        )}
        {!viewer.hasAccess && (
          <div className="section">
            <LockedHead email={viewer.email} contactUrl={(await getSettings()).contactUrl} />
          </div>
        )}
      </div>
    </Screen>
  );
}
