import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LockedHead } from "@/components/LockedHead";
import { requireViewer } from "@/lib/access";
import { getSettings } from "@/lib/course";

export const metadata: Metadata = { title: "Курс жабық" };

export default async function LockedPage() {
  const viewer = await requireViewer();
  if (viewer.hasAccess) redirect("/");
  return <LockedHead email={viewer.email} contactUrl={(await getSettings()).contactUrl} />;
}
