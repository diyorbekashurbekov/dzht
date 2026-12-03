import { Check, ChevronRight, Lock } from "lucide-react";
import { eq, and } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LockedHead } from "@/components/LockedHead";
import { ResumeButton } from "@/components/ResumeButton";
import { requireViewer } from "@/lib/access";
import { getContinue, getSettings, getSyllabus, materialHref, type SyllabusTopic } from "@/lib/course";
import { db } from "@/lib/db";
import { videoProgress } from "@/lib/db/schema";

const START_LABEL = { video: "Сабақты бастау", block: "Блокты оқу", test: "Тестті бастау" } as const;

export default async function TopicsPage() {
  const viewer = await requireViewer();
  if (viewer.isAdmin && !viewer.preview) redirect("/admin");

  const syllabus = await getSyllabus(viewer);
  const target = viewer.hasAccess ? await getContinue(viewer, syllabus) : null;
  const all = syllabus.flatMap((t) => t.items);
  const finished = viewer.hasAccess && all.length > 0 && all.every((i) => i.done);

  let savedAt = 0;
  if (target?.resume) {
    const [p] = await db
      .select({ at: videoProgress.updatedAt })
      .from(videoProgress)
      .where(and(eq(videoProgress.userId, viewer.id), eq(videoProgress.materialId, target.item.id)));
    savedAt = p?.at.getTime() ?? 0;
  }

  return (
    <>
      {!viewer.hasAccess && <LockedHead email={viewer.email} contactUrl={(await getSettings()).contactUrl} />}

      {target && (
        <section className="resume">
          <p className="resume__topic">{target.topic.title}</p>
          <h1>{target.item.title}</h1>
          {target.resume ? (
            <ResumeButton id={target.item.id} saved={{ t: target.item.positionSeconds, at: savedAt }} />
          ) : (
            <Link className="btn btn--primary" href={materialHref(target.item.kind, target.item.id)}>
              {START_LABEL[target.item.kind]}
            </Link>
          )}
        </section>
      )}

      {finished && (
        <section className="resume">
          <h1>Барлық тақырып аяқталды</h1>
          <Link className="btn btn--primary" href="/nusqalar">
            ДЖТ нұсқаларына өту
          </Link>
        </section>
      )}

      <h2 className={target || finished || !viewer.hasAccess ? undefined : "sr-only"}>Тақырыптар</h2>
      {syllabus.length === 0 ? (
        <p className="empty">Тақырыптар әлі жарияланбаған. Мұғалім қосқан бойда осы жерде шығады.</p>
      ) : (
        <ol className="spine">
          {syllabus.map((t) => (
            <TopicItem key={t.id} topic={t} locked={!viewer.hasAccess} />
          ))}
        </ol>
      )}
    </>
  );
}

function TopicItem({ topic, locked }: { topic: SyllabusTopic; locked: boolean }) {
  const total = topic.items.length;
  const started = topic.doneCount > 0 || topic.items.some((i) => i.started);
  const state = locked ? "locked" : total > 0 && topic.doneCount === total ? "done" : started ? "part" : "new";
  const percent = total > 0 ? Math.max(8, Math.round((topic.doneCount / total) * 100)) : 0;
  const meta = [topic.period, !locked && started && state !== "done" ? `${topic.doneCount} / ${total} аяқталды` : ""].filter(Boolean);

  return (
    <li className="spine__item" data-state={state} style={{ "--p": percent } as React.CSSProperties}>
      <span className="spine__node" aria-hidden="true">
        {state === "done" && <Check size={15} strokeWidth={3} />}
        {state === "locked" && <Lock size={12} strokeWidth={2.4} />}
      </span>
      <div>
        <Link href={`/taqyryp/${topic.id}`} className="spine__title">
          {topic.title}
        </Link>
        {meta.map((m) => (
          <p key={m} className="spine__meta num">
            {m}
          </p>
        ))}
        {state === "done" && <span className="sr-only">Аяқталған</span>}
      </div>
      <ChevronRight className="spine__go" size={20} aria-hidden="true" />
    </li>
  );
}
