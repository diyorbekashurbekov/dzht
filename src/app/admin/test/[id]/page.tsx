import { notFound } from "next/navigation";
import { TestEditor } from "@/components/admin/TestEditor";
import { requireAdmin } from "@/lib/access";
import { editorTest, lessonChoices } from "@/lib/admin/queries";

export default async function AdminTestPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [data, lessons] = await Promise.all([editorTest(id), lessonChoices()]);
  if (!data) notFound();
  return (
    <TestEditor
      key={data.test.id}
      test={data.test}
      isPublished={data.isPublished}
      materialId={data.materialId}
      back={data.topic ? { href: `/admin/taqyryp/${data.topic.id}`, label: data.topic.title } : { href: "/admin/nusqalar", label: "ДЖТ нұсқалары" }}
      previewHref={data.materialId ? `/test/${data.materialId}` : `/synaq/${data.test.id}`}
      lessons={lessons}
    />
  );
}
