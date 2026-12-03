import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { apiAdmin, HttpError, route } from "@/lib/access";
import { db } from "@/lib/db";
import { assets, tests } from "@/lib/db/schema";
import { sniffImage } from "@/lib/image";
import { storage } from "@/lib/storage";

/** Vercel бір сұраныста 4,5 МБ-тан артық қабылдамайды; браузер суретті алдын ала кішірейтеді. */
const MAX = 4 * 1024 * 1024;

export const POST = route<{ id: string }>(async (req, { id }) => {
  await apiAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Тест табылмады");
  const [test] = await db.select({ id: tests.id }).from(tests).where(eq(tests.id, id)).limit(1);
  if (!test) throw new HttpError(404, "Тест табылмады");

  const data = Buffer.from(await req.arrayBuffer());
  if (data.length === 0 || data.length > MAX) throw new HttpError(400, "Сурет 4 МБ-тан аспауы керек");
  const type = sniffImage(data);
  if (!type) throw new HttpError(400, "PNG, JPG, WEBP немесе GIF суретін таңдаңыз");

  const key = `tests/${id}/${randomUUID()}`;
  await storage().put(key, data, type);
  const [asset] = await db.insert(assets).values({ storageKey: key, contentType: type, testId: id }).returning({ id: assets.id });
  return Response.json({ id: asset!.id });
});
