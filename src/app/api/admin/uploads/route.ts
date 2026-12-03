import { z } from "zod";
import { apiAdmin, HttpError, route } from "@/lib/access";
import { startUpload } from "@/lib/admin/uploads";

const Body = z.object({
  purpose: z.enum(["video", "block", "import"]),
  targetId: z.uuid(),
  fileName: z.string().min(1).max(300),
  size: z.number().int().positive(),
});

export const POST = route(async (req) => {
  await apiAdmin();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Файл бос немесе атауы қате");
  return Response.json(await startUpload(parsed.data));
});
