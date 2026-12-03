import { Eye } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AccountMenu } from "@/components/AccountMenu";
import { AdminNav } from "@/components/admin/AdminNav";
import { UploadDock } from "@/components/admin/UploadDock";
import { ToastProvider } from "@/components/admin/useAct";
import { requireAdmin } from "@/lib/access";
import { setPreview } from "@/lib/admin/actions";
import { adminStudents } from "@/lib/admin/queries";

export const metadata: Metadata = { title: "Админ" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireAdmin();
  const waiting = (await adminStudents()).filter((s) => !s.open).length;
  return (
    <div className="admin">
      <header className="admin__bar">
        <Link className="brand" href="/admin">
          <i className="brand__mark" aria-hidden="true" />
          Дүние жүзі тарихы
        </Link>
        <AdminNav kind="top" waiting={waiting} />
        <span className="admin__spacer" />
        <form action={setPreview.bind(null, "open", "/")}>
          <button className="btn btn--small btn--quiet">
            <Eye size={19} />
            Оқушы ретінде көру
          </button>
        </form>
        <AccountMenu viewer={viewer} />
      </header>
      <ToastProvider>
        {children}
        <UploadDock />
      </ToastProvider>
      <AdminNav kind="bottom" waiting={waiting} />
    </div>
  );
}
