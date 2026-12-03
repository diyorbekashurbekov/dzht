import { and, eq } from "drizzle-orm";
import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MaterialRows } from "@/components/MaterialRows";
import { NavBar } from "@/components/NavBar";
import { BACK, FORWARD, Screen } from "@/components/Screen";
import { VideoPlayer } from "@/components/VideoPlayer";
import { requireCourse } from "@/lib/access";
import { safeNext } from "@/lib/auth/flow";
import { clampPosition, getMaterial, getSyllabus, materialHref } from "@/lib/course";
import { db } from "@/lib/db";
import { materialVersions, videoProgress } from "@/lib/db/schema";
import { formatDuration } from "@/lib/format";
import { placeOf } from "@/lib/place";

export const metadata: Metadata = { title: "Сабақ" };

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string; qaitu?: string; v?: string }>;
}

const NEXT_LABEL = { video: "Келесі сабақ", block: "Блокты оқу", test: "Тестті бастау" } as const;

export default async function LessonPage({ params, searchParams }: Props) {
  const viewer = await requireCourse();
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const lesson = await getMaterial(viewer, id, "video");

  // Админ жаңа файлды қолданбай тұрып қарай алады.
  let version = lesson.version;
  const previewing = viewer.isAdmin && Boolean(q.v) && q.v !== version?.id;
  if (previewing && /^[0-9a-f-]{36}$/i.test(q.v!)) {
    const [v] = await db
      .select()
      .from(materialVersions)
      .where(and(eq(materialVersions.id, q.v!), eq(materialVersions.materialId, id), eq(materialVersions.status, "ready")));
    version = v ?? version;
  }

  const [progress] = await db
    .select()
    .from(videoProgress)
    .where(and(eq(videoProgress.userId, viewer.id), eq(videoProgress.materialId, id)));

  const topic = (await getSyllabus(viewer)).find((t) => t.id === lesson.topicId);
  const index = topic?.items.findIndex((i) => i.id === id) ?? -1;
  const next = index >= 0 ? topic!.items[index + 1] : undefined;

  const at = q.t !== undefined && /^\d{1,5}$/.test(q.t) ? Number(q.t) : null;
  const backTo = q.qaitu ? safeNext(q.qaitu) : null;

  const now = topic?.items[index];

  return (
    <Screen>
      <main className="lesson">
        <NavBar back={{ href: backTo ?? (topic ? `/taqyryp/${lesson.topicId}` : "/"), label: backTo ? "Тестке оралу" : lesson.topicTitle }} title={lesson.topicTitle} fixed />
        <div className="lesson__stage">
          {version ? (
            <VideoPlayer
              key={`${id}-${version.id}`}
              materialId={id}
              versionId={version.id}
              title={lesson.title}
              email={viewer.email}
              duration={version.durationSeconds}
              camera={version.cameraZone}
              saved={{
                t: clampPosition(progress?.positionSeconds ?? 0, version.durationSeconds),
                at: progress?.updatedAt.getTime() ?? 0,
              }}
              reviewAt={at}
              track={!previewing}
              place={placeOf(lesson.topicTitle)}
            />
          ) : (
            <p className="empty">Бұл сабақтың видеосы әлі жүктелмеген.</p>
          )}
        </div>
        <div className="lesson__body">
          <h1>{lesson.title}</h1>
          <p className="lesson__meta num">
            {[topic && index >= 0 ? `${index + 1}-қадам, барлығы ${topic.items.length}` : "", formatDuration(version?.durationSeconds), now?.done ? "көрілген" : ""].filter(Boolean).join(", ")}
          </p>
          {lesson.isDraft && <p className="note">Бұл сабақ жарияланбаған. Оқушылар оны көрмейді.</p>}
          {backTo ? (
            <Link className="btn btn--primary btn--large" href={backTo} transitionTypes={BACK}>
              Тестке оралу
            </Link>
          ) : (
            next && (
              <>
                <p className="lesson__next">
                  Сабақтан кейін: <b>{next.title}</b>
                </p>
                <Link className="btn btn--primary btn--large" href={materialHref(next.kind, next.id)} transitionTypes={FORWARD}>
                  {NEXT_LABEL[next.kind]}
                  <ArrowRight size={20} strokeWidth={2.4} aria-hidden="true" />
                </Link>
              </>
            )
          )}
        </div>
        {topic && !backTo && (
          <section className="lesson__list">
            <h2>Осы тақырыпта</h2>
            <MaterialRows items={topic.items} locked={false} currentId={id} />
          </section>
        )}
      </main>
    </Screen>
  );
}
