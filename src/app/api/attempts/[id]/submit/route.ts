import { apiCourse, route } from "@/lib/access";
import { submitAttempt } from "@/lib/assess/student";

export const POST = route<{ id: string }>(async (_req, { id }) => {
  const viewer = await apiCourse();
  return Response.json(await submitAttempt(viewer, id));
});
