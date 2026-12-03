import { eq } from "drizzle-orm";
import { apiCourse, canSeeDrafts, HttpError, route } from "@/lib/access";
import { loadTest } from "@/lib/assess/student";
import { apiMaterial } from "@/lib/course";
import { db } from "@/lib/db";
import { assets, materialVersions } from "@/lib/db/schema";
import { storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const viewer = await apiCourse();
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Сурет табылмады");
  const [asset] = await db.select().from(assets).where(eq(assets.id, id)).limit(1);
  if (!asset) throw new HttpError(404, "Сурет табылмады");

  if (!canSeeDrafts(viewer)) {
    if (asset.versionId) {
      const [v] = await db
        .select({ materialId: materialVersions.materialId })
        .from(materialVersions)
        .where(eq(materialVersions.id, asset.versionId))
        .limit(1);
      const m = v ? await apiMaterial(viewer, v.materialId, "block") : null;
      if (m?.version?.id !== asset.versionId) throw new HttpError(404, "Сурет табылмады");
    } else if (!asset.testId || !(await loadTest(viewer, { testId: asset.testId }))) {
      throw new HttpError(404, "Сурет табылмады");
    }
  }

  const dest = req.headers.get("sec-fetch-dest");
  if (dest && dest !== "image") throw new HttpError(403, "Сурет тек сабақ ішінде ашылады");

  const data = await storage().get(asset.storageKey);
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": asset.contentType,
      "cache-control": "private, no-store",
      "cross-origin-resource-policy": "same-origin",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
});
