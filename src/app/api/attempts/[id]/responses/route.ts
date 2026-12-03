import { z } from "zod";
import { apiCourse, HttpError, route } from "@/lib/access";
import { ResponseSchema } from "@/lib/assess/schemas";
import { saveResponse } from "@/lib/assess/student";

const Body = z.object({ questionId: z.uuid(), response: ResponseSchema, seq: z.number().int().min(0) });

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const viewer = await apiCourse();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Сұраныс қате");
  await saveResponse(viewer, id, parsed.data.questionId, parsed.data.response, parsed.data.seq);
  return Response.json({ ok: true });
});
