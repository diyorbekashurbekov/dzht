import { revalidatePath } from "next/cache";
import { apiAdmin, HttpError, route } from "@/lib/access";
import { saveTest } from "@/lib/admin/save-test";
import { TestSchema } from "@/lib/assess/schemas";

export const PUT = route<{ id: string }>(async (req, { id }) => {
  await apiAdmin();
  const parsed = TestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Тест деректері қате");
  const result = await saveTest(id, parsed.data);
  revalidatePath("/", "layout");
  return Response.json(result);
});
