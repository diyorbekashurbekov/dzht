import { notFound } from "next/navigation";
import { TopicEditor } from "@/components/admin/TopicEditor";
import { requireAdmin } from "@/lib/access";
import { adminTopic } from "@/lib/admin/queries";

export default async function AdminTopicPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const data = await adminTopic((await params).id);
  if (!data) notFound();
  const { topic, items } = data;
  return (
    <TopicEditor
      key={topic.id}
      topic={{ id: topic.id, title: topic.title, period: topic.period, isPublished: topic.isPublished }}
      items={items}
    />
  );
}
