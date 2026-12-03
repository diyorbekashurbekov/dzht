import { z } from "zod";
import { apiCourse, HttpError, route } from "@/lib/access";
import { ResponseSchema } from "@/lib/assess/schemas";
import { checkAnswer } from "@/lib/assess/student";

const Body = z.object({ questionId: z.uuid(), response: ResponseSchema });

export const POST = route<{ id: string }>(async (req, { id }) => {
  const viewer = await apiCourse();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Сұраныс қате");
  return Response.json(await checkAnswer(viewer, id, parsed.data.questionId, parsed.data.response));
});
