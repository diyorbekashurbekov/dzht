import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Results } from "@/components/Results";
import { TestIntro } from "@/components/TestIntro";
import { TopicQuiz } from "@/components/TopicQuiz";
import { requireCourse } from "@/lib/access";
import { attemptResults, checkedFeedback, latestAttempt, loadTest, questionCount, viewAttempt } from "@/lib/assess/student";
import { getSyllabus, materialHref } from "@/lib/course";

export const metadata: Metadata = { title: "Тест" };

export default async function TopicTestPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCourse();
  const { id } = await params;
  const test = await loadTest(viewer, { materialId: id });
  if (!test || test.kind !== "topic") notFound();

  const self = `/test/${id}`;
  const back = { href: `/taqyryp/${test.topicId}`, label: "Тақырып" };
  const last = await latestAttempt(viewer, test.id);
  const view = last ? await viewAttempt(viewer, last.id) : null;

  if (!view || view.questions.length === 0) {
    return (
      <TestIntro
        testId={test.id}
        title={test.title}
        count={await questionCount(test.id)}
        note="Әр жауаптан кейін дұрыс-бұрысы бірден көрсетіледі."
        back={back}
      />
    );
  }

  if (!view.submittedAt) {
    const feedback = await checkedFeedback(view);
    return (
      <TopicQuiz
        key={view.id}
        attemptId={view.id}
        title={test.title}
        backHref={back.href}
        selfHref={self}
        questions={view.questions}
        passages={view.passages}
        answered={Object.fromEntries(
          Object.entries(feedback).map(([qid, f]) => [qid, { response: view.answers[qid]!.response, feedback: f }]),
        )}
      />
    );
  }

  const syllabus = await getSyllabus(viewer);
  const flat = syllabus.flatMap((t) => t.items);
  const nextItem = flat.slice(flat.findIndex((i) => i.id === id) + 1).find((i) => !i.done);
  return (
    <Results
      title={test.title}
      back={back}
      selfHref={self}
      view={view}
      rows={await attemptResults(viewer, view)}
      next={nextItem ? { href: materialHref(nextItem.kind, nextItem.id), label: `Келесі: ${nextItem.title}` } : null}
    />
  );
}
