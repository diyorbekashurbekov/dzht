import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MaterialRows } from "@/components/MaterialRows";
import { requireViewer } from "@/lib/access";
import { getSettings, getSyllabus, materialHref, type SyllabusItem } from "@/lib/course";
import { formatTime } from "@/lib/format";
import { LockedHead } from "@/components/LockedHead";

export const metadata: Metadata = { title: "Тақырып" };

function nextLabel(i: SyllabusItem): string {
  if (i.kind === "video") return i.positionSeconds > 0 ? `Сабақты жалғастыру · ${formatTime(i.positionSeconds)}` : "Сабақты бастау";
  if (i.kind === "block") return i.started ? "Блокты жалғастыру" : "Блокты оқу";
  return i.started ? "Тестті жалғастыру" : "Тестті бастау";
}

export default async function TopicPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const topic = (await getSyllabus(viewer)).find((t) => t.id === id);
  if (!topic) notFound();
  const next = viewer.hasAccess ? topic.items.find((i) => !i.done) : undefined;

  return (
    <>
      <Link className="backlink" href="/">
        <ChevronLeft size={22} />
        Тақырыптар
      </Link>
      <header className="page-head">
        <h1>{topic.title}</h1>
        {topic.period && <p>{topic.period}</p>}
        {next && (
          <Link className="btn btn--primary num" href={materialHref(next.kind, next.id)}>
            {nextLabel(next)}
          </Link>
        )}
      </header>
      {topic.items.length === 0 ? (
        <p className="empty">Бұл тақырыптың материалдары әлі жарияланбаған.</p>
      ) : (
        <MaterialRows items={topic.items} locked={!viewer.hasAccess} />
      )}
      {!viewer.hasAccess && (
        <div className="section">
          <LockedHead email={viewer.email} contactUrl={(await getSettings()).contactUrl} />
        </div>
      )}
    </>
  );
}
