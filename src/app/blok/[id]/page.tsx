import { and, desc, eq, inArray } from "drizzle-orm";
import type { Metadata } from "next";
import { NavBar } from "@/components/NavBar";
import { Reader } from "@/components/Reader";
import { requireCourse } from "@/lib/access";
import { clampPosition, getMaterial, getSyllabus, materialHref } from "@/lib/course";
import { db } from "@/lib/db";
import { blockProgress, documentPages, materialVersions, videoProgress } from "@/lib/db/schema";

export const metadata: Metadata = { title: "Блок" };

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ bet?: string; v?: string }>;
}

const NEXT_LABEL = { video: "Келесі сабақ", block: "Келесі блок", test: "Тестті бастау" } as const;

export default async function BlockPage({ params, searchParams }: Props) {
  const viewer = await requireCourse();
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const block = await getMaterial(viewer, id, "block");

  let version = block.version;
  const previewing = viewer.isAdmin && Boolean(q.v) && q.v !== version?.id;
  if (previewing && /^[0-9a-f-]{36}$/i.test(q.v!)) {
    const [v] = await db
      .select()
      .from(materialVersions)
      .where(and(eq(materialVersions.id, q.v!), eq(materialVersions.materialId, id), eq(materialVersions.status, "ready")));
    version = v ?? version;
  }
  if (!version) {
    return (
      <main className="page">
        <NavBar back={{ href: `/taqyryp/${block.topicId}`, label: block.topicTitle }} title={block.topicTitle} fixed />
        <p className="empty">Бұл блоктың файлы әлі жүктелмеген.</p>
      </main>
    );
  }

  const [progress] = await db
    .select()
    .from(blockProgress)
    .where(and(eq(blockProgress.userId, viewer.id), eq(blockProgress.materialId, id)));
  const asked = q.bet && /^\d{1,4}$/.test(q.bet) ? Number(q.bet) : progress && !progress.completedAt ? progress.pageNo : 1;
  const page = Math.min(Math.max(1, asked), Math.max(1, version.pageCount));
  const [content] = await db
    .select({ html: documentPages.html })
    .from(documentPages)
    .where(and(eq(documentPages.versionId, version.id), eq(documentPages.pageNo, page)));

  const topic = (await getSyllabus(viewer)).find((t) => t.id === block.topicId);
  const items = topic?.items ?? [];
  const next = items[items.findIndex((i) => i.id === id) + 1];

  // Оқушы блокқа қай видеодан келсе, сол видеоның тоқтаған жеріне қайтады.
  const videos = items.filter((i) => i.kind === "video");
  const [recent] = videos.length
    ? await db
        .select()
        .from(videoProgress)
        .where(and(eq(videoProgress.userId, viewer.id), inArray(videoProgress.materialId, videos.map((v) => v.id))))
        .orderBy(desc(videoProgress.updatedAt))
        .limit(1)
    : [];
  const video = videos.find((v) => v.id === recent?.materialId) ?? null;

  return (
    <Reader
      key={version.id}
      materialId={id}
      title={block.title}
      email={viewer.email}
      html={content?.html ?? ""}
      page={page}
      pageCount={Math.max(1, version.pageCount)}
      track={!previewing}
      video={
        video && recent
          ? {
              id: video.id,
              saved: { t: clampPosition(recent.positionSeconds, video.durationSeconds), at: recent.updatedAt.getTime() },
            }
          : null
      }
      backHref={video ? `/sabaq/${video.id}` : topic ? `/taqyryp/${block.topicId}` : "/"}
      next={
        next
          ? { href: materialHref(next.kind, next.id), label: NEXT_LABEL[next.kind] }
          : { href: topic ? `/taqyryp/${block.topicId}` : "/", label: "Тақырыпқа оралу" }
      }
    />
  );
}
