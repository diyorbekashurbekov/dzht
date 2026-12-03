import { TopicsManager } from "@/components/admin/TopicsManager";
import { requireAdmin } from "@/lib/access";
import { adminOverview, adminStudents, adminTopics } from "@/lib/admin/queries";

export default async function AdminTopicsPage() {
  await requireAdmin();
  const [topics, overview, students] = await Promise.all([adminTopics(), adminOverview(), adminStudents()]);
  return <TopicsManager topics={topics} overview={overview} waiting={students.filter((s) => !s.open).length} />;
}
