import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MockExam } from "@/components/MockExam";
import { Results } from "@/components/Results";
import { TestIntro } from "@/components/TestIntro";
import { requireCourse } from "@/lib/access";
import { attemptResults, latestAttempt, loadTest, questionCount, viewAttempt } from "@/lib/assess/student";

export const metadata: Metadata = { title: "ДЖТ нұсқасы" };

export default async function MockPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCourse();
  const { id } = await params;
  const test = await loadTest(viewer, { testId: id });
  if (!test || test.kind !== "mock") notFound();

  const back = { href: "/nusqalar", label: "ДЖТ нұсқалары" };
  const last = await latestAttempt(viewer, test.id);
  const view = last ? await viewAttempt(viewer, last.id) : null;

  if (!view || view.questions.length === 0) {
    return (
      <TestIntro
        testId={test.id}
        title={test.title}
        count={await questionCount(test.id)}
        note="Жауаптар өзі сақталады. Балл мен қателер жұмысты тапсырғаннан кейін ашылады."
        back={back}
      />
    );
  }

  if (!view.submittedAt) {
    return (
      <MockExam
        key={view.id}
        attemptId={view.id}
        title={test.title}
        questions={view.questions}
        passages={view.passages}
        answers={Object.fromEntries(Object.entries(view.answers).map(([k, a]) => [k, { response: a.response, seq: a.seq }]))}
      />
    );
  }

  return <Results title={test.title} back={back} selfHref={`/synaq/${id}`} next={null} view={view} rows={await attemptResults(viewer, view)} />;
}
