import { MocksManager } from "@/components/admin/MocksManager";
import { requireAdmin } from "@/lib/access";
import { adminMocks } from "@/lib/admin/queries";

export default async function AdminMocksPage() {
  await requireAdmin();
  return <MocksManager mocks={await adminMocks()} />;
}
