import { sql } from "drizzle-orm";
import { z } from "zod";
import { apiCourse, HttpError, route } from "@/lib/access";
import { apiMaterial } from "@/lib/course";
import { db } from "@/lib/db";
import { blockProgress } from "@/lib/db/schema";

const Body = z.object({ materialId: z.uuid(), page: z.number().int().min(1) });

export const POST = route(async (req) => {
  const viewer = await apiCourse();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Сұраныс қате");
  const { materialId } = parsed.data;
  const m = await apiMaterial(viewer, materialId, "block");
  const pages = m.version?.pageCount ?? 0;
  const page = Math.min(parsed.data.page, Math.max(1, pages));
  const done = pages > 0 && page >= pages;

  await db
    .insert(blockProgress)
    .values({ userId: viewer.id, materialId, pageNo: page, completedAt: done ? new Date() : null })
    .onConflictDoUpdate({
      target: [blockProgress.userId, blockProgress.materialId],
      set: {
        pageNo: page,
        completedAt: done ? sql`coalesce(${blockProgress.completedAt}, now())` : blockProgress.completedAt,
        updatedAt: new Date(),
      },
    });
  return Response.json({ ok: true });
});
