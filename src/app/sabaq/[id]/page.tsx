import { and, eq } from "drizzle-orm";
import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MaterialRows } from "@/components/MaterialRows";
import { VideoPlayer } from "@/components/VideoPlayer";
import { requireCourse } from "@/lib/access";
import { safeNext } from "@/lib/auth/flow";
import { clampPosition, getMaterial, getSyllabus, materialHref } from "@/lib/course";
import { db } from "@/lib/db";
import { materialVersions, videoProgress } from "@/lib/db/schema";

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

  return (
    <main className="lesson">
      <div className="lesson__bar">
        <Link className="backlink" href={backTo ?? (topic ? `/taqyryp/${lesson.topicId}` : "/")}>
          <ChevronLeft size={22} />
          {backTo ? "Тестке оралу" : lesson.topicTitle}
        </Link>
      </div>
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
        />
      ) : (
        <p className="empty" style={{ padding: "28px var(--gutter)" }}>
          Бұл сабақтың видеосы әлі жүктелмеген.
        </p>
      )}
      <div className="lesson__body">
        <h1>{lesson.title}</h1>
        {lesson.isDraft && <p className="note" style={{ marginTop: 14 }}>Бұл сабақ жарияланбаған. Оқушылар оны көрмейді.</p>}
        {backTo ? (
          <Link className="btn btn--primary" href={backTo}>
            Тестке оралу
          </Link>
        ) : (
          next && (
            <Link className="btn btn--primary" href={materialHref(next.kind, next.id)}>
              {NEXT_LABEL[next.kind]}
            </Link>
          )
        )}
        {topic && !backTo && (
          <section className="section">
            <h2>Осы тақырыпта</h2>
            <MaterialRows items={topic.items} locked={false} currentId={id} />
          </section>
        )}
      </div>
    </main>
  );
}
