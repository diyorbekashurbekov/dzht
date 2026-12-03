import { sql } from "drizzle-orm";
import { z } from "zod";
import { apiCourse, HttpError, route } from "@/lib/access";
import { apiMaterial } from "@/lib/course";
import { db } from "@/lib/db";
import { videoProgress } from "@/lib/db/schema";

const Body = z.object({ materialId: z.uuid(), position: z.number().min(0).max(86_400) });

/** Осы үлесін көрген сабақ аяқталған болып саналады. */
const DONE_SHARE = 0.92;

export const POST = route(async (req) => {
  const viewer = await apiCourse();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Сұраныс қате");
  const { materialId, position } = parsed.data;
  const m = await apiMaterial(viewer, materialId, "video");
  const duration = m.version?.durationSeconds ?? 0;
  const done = duration > 0 && position >= duration * DONE_SHARE;

  await db
    .insert(videoProgress)
    .values({ userId: viewer.id, materialId, positionSeconds: position, completedAt: done ? new Date() : null })
    .onConflictDoUpdate({
      target: [videoProgress.userId, videoProgress.materialId],
      set: {
        positionSeconds: position,
        completedAt: done ? sql`coalesce(${videoProgress.completedAt}, now())` : videoProgress.completedAt,
        updatedAt: new Date(),
      },
    });
  return Response.json({ ok: true });
});
