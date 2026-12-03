import { TopicsManager } from "@/components/admin/TopicsManager";
import { requireAdmin } from "@/lib/access";
import { adminTopics } from "@/lib/admin/queries";

export default async function AdminTopicsPage() {
  await requireAdmin();
  return <TopicsManager topics={await adminTopics()} />;
}
