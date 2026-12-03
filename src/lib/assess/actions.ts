"use server";

import { redirect } from "next/navigation";
import { requireCourse } from "../access";
import { loadTest, openAttempt } from "./student";

/** Тестті бастайды немесе аяқталмаған жұмысын ашады. */
export async function startTest(testId: string) {
  const viewer = await requireCourse();
  const test = await loadTest(viewer, { testId });
  if (!test) redirect("/");
  await openAttempt(viewer, test.id);
  redirect(test.kind === "topic" ? `/test/${test.materialId}` : `/synaq/${test.id}`);
}
