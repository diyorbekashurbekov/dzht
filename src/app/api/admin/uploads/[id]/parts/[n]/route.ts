import { apiAdmin, HttpError, route } from "@/lib/access";
import { loadUpload, partUrl } from "@/lib/admin/uploads";
import { storage } from "@/lib/storage";
import { LocalStorage } from "@/lib/storage/local";

type P = { id: string; n: string };

/** Бөлікті қоймаға тікелей жүктейтін мекенжай береді. */
export const GET = route<P>(async (_req, { id, n }) => {
  await apiAdmin();
  return Response.json({ url: await partUrl(id, Number(n)) });
});

/** Тек жергілікті қойма үшін: бөлік осы серверге түседі. */
export const PUT = route<P>(async (req, { id, n }) => {
  await apiAdmin();
  const s = storage();
  if (!(s instanceof LocalStorage) || !req.body) throw new HttpError(404, "Табылмады");
  const u = await loadUpload(id);
  if (u.completedAt) throw new HttpError(409, "Жүктеу аяқталған");
  await s.writePart(u.multipartId, Number(n), req.body);
  return Response.json({ ok: true });
});
