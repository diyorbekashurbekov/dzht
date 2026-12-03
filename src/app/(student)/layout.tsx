import Link from "next/link";
import { AccountMenu } from "@/components/AccountMenu";
import { StudentNav } from "@/components/StudentNav";
import { requireViewer } from "@/lib/access";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/">
          <i className="brand__mark" aria-hidden="true" />
          Дүние жүзі тарихы
        </Link>
        <StudentNav kind="top" />
        <AccountMenu viewer={viewer} />
      </header>
      <main className="page page--tabs">{children}</main>
      <StudentNav kind="bottom" />
    </>
  );
}
