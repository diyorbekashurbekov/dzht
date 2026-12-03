import { revalidatePath } from "next/cache";
import { z } from "zod";
import { apiAdmin, HttpError, route } from "@/lib/access";
import { completeUpload } from "@/lib/admin/uploads";

export const maxDuration = 300;

const Body = z.object({ durationSeconds: z.number().positive().max(86_400).nullable(), hevc: z.boolean().optional() });

export const POST = route<{ id: string }>(async (req, { id }) => {
  await apiAdmin();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Сұраныс қате");
  const result = await completeUpload(id, parsed.data.durationSeconds, parsed.data.hevc);
  revalidatePath("/", "layout");
  return Response.json(result);
});
