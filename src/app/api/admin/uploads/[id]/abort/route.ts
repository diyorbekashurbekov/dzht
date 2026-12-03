import { apiAdmin, route } from "@/lib/access";
import { abortUpload } from "@/lib/admin/uploads";

export const POST = route<{ id: string }>(async (_req, { id }) => {
  await apiAdmin();
  await abortUpload(id);
  return Response.json({ ok: true });
});
