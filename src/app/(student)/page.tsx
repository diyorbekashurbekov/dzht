import { Check, ChevronRight, Lock, Play } from "lucide-react";
import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Globe } from "@/components/Globe";
import { LockedHead } from "@/components/LockedHead";
import { ResumeButton } from "@/components/ResumeButton";
import { Ring } from "@/components/Ring";
import { FORWARD, Screen } from "@/components/Screen";
import { requireViewer } from "@/lib/access";
import { getContinue, getSettings, getSyllabus, materialHref, type SyllabusTopic } from "@/lib/course";
import { db } from "@/lib/db";
import { videoProgress } from "@/lib/db/schema";
import { placeOf } from "@/lib/place";

const START_LABEL = { video: "Сабақты бастау", block: "Блокты оқу", test: "Тестті бастау" } as const;

export default async function TopicsPage() {
  const viewer = await requireViewer();
  if (viewer.isAdmin && !viewer.preview) redirect("/admin");

  const syllabus = await getSyllabus(viewer);
  const target = viewer.hasAccess ? await getContinue(viewer, syllabus) : null;
  const all = syllabus.flatMap((t) => t.items);
  const doneCount = all.filter((i) => i.done).length;
  const finished = viewer.hasAccess && all.length > 0 && doneCount === all.length;

  let savedAt = 0;
  if (target?.resume) {
    const [p] = await db
      .select({ at: videoProgress.updatedAt })
      .from(videoProgress)
      .where(and(eq(videoProgress.userId, viewer.id), eq(videoProgress.materialId, target.item.id)));
    savedAt = p?.at.getTime() ?? 0;
  }

  return (
    <Screen>
      <div>
        {!viewer.hasAccess && <LockedHead email={viewer.email} contactUrl={(await getSettings()).contactUrl} />}

        {target && (
          <section className="hero">
            <Globe className="hero__globe" night place={placeOf(target.topic.title)} />
            <div className="hero__body">
              <p className="hero__topic">{target.topic.title}</p>
              <h1>{target.item.title}</h1>
              {target.resume ? (
                <ResumeButton id={target.item.id} saved={{ t: target.item.positionSeconds, at: savedAt }} duration={target.item.durationSeconds} />
              ) : (
                <Link className="btn btn--light btn--large" href={materialHref(target.item.kind, target.item.id)} transitionTypes={FORWARD}>
                  {target.item.kind === "video" && <Play size={20} fill="currentColor" aria-hidden="true" />}
                  {START_LABEL[target.item.kind]}
                </Link>
              )}
            </div>
          </section>
        )}

        {finished && (
          <section className="hero">
            <Globe className="hero__globe" night />
            <div className="hero__body">
              <h1>Барлық тақырып аяқталды</h1>
              <Link className="btn btn--light btn--large" href="/nusqalar">
                ДЖТ нұсқаларына өту
              </Link>
            </div>
          </section>
        )}

        <div className="list-head" hidden={syllabus.length === 0}>
          <h2>Тақырыптар</h2>
          {viewer.hasAccess && all.length > 0 && (
            <p className="list-head__sum num">
              <Ring value={doneCount / all.length} size={22} width={3.5} />
              {doneCount} / {all.length}
              <span className="sr-only"> материал аяқталған</span>
            </p>
          )}
        </div>
        {syllabus.length === 0 ? (
          <div className="soon">
            {viewer.hasAccess && <Globe lon={62} />}
            <h2>Сабақтар жақында шығады</h2>
            <p>Мұғалім алғашқы тақырыпты ашқан сәтте осы бетте көрінеді.</p>
          </div>
        ) : (
          <ol className="topics">
            {syllabus.map((t, i) => (
              <TopicItem key={t.id} topic={t} locked={!viewer.hasAccess} index={i} now={t.id === target?.topic.id} />
            ))}
          </ol>
        )}
      </div>
    </Screen>
  );
}

function TopicItem({ topic, locked, index, now }: { topic: SyllabusTopic; locked: boolean; index: number; now: boolean }) {
  const total = topic.items.length;
  const started = topic.doneCount > 0 || topic.items.some((i) => i.started);
  const state = locked ? "locked" : total > 0 && topic.doneCount === total ? "done" : started ? "part" : "new";
  const count = (kind: string, name: string) => {
    const n = topic.items.filter((i) => i.kind === kind).length;
    return n ? `${n} ${name}` : "";
  };
  const contents = [count("video", "видео"), count("block", "блок"), count("test", "тест")].filter(Boolean).join(", ");

  return (
    <li className="topic" data-state={state} style={{ "--i": index } as React.CSSProperties}>
      <span className="topic__globe" aria-hidden="true">
        <Globe still place={placeOf(topic.title)} lon={30 + index * 47} />
        {!locked && <Ring value={state === "done" ? 1 : state === "part" ? Math.max(0.06, topic.doneCount / total) : 0} size={76} width={4} />}
        {state === "done" && (
          <i className="topic__badge">
            <Check size={14} strokeWidth={3.4} />
          </i>
        )}
        {locked && (
          <i className="topic__badge topic__badge--lock">
            <Lock size={12} strokeWidth={2.6} />
          </i>
        )}
      </span>
      <div className="topic__text">
        {topic.period && <p className="topic__period num">{topic.period}</p>}
        <Link href={`/taqyryp/${topic.id}`} className="topic__title" transitionTypes={FORWARD}>
          {topic.title}
        </Link>
        <p className="topic__meta num" data-now={now && started}>
          {now && started ? `Осы жерде тоқтадыңыз, ${topic.doneCount} / ${total} қадам` : state === "part" ? `${topic.doneCount} / ${total} қадам аяқталды` : contents}
        </p>
        {state === "done" && <span className="sr-only">Аяқталған</span>}
      </div>
      <ChevronRight className="chev" size={20} strokeWidth={2.4} aria-hidden="true" />
    </li>
  );
}
