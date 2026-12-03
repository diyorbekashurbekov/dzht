import { asc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { MaterialEditor, type VersionInfo } from "@/components/admin/MaterialEditor";
import { requireAdmin } from "@/lib/access";
import { stalledUpload } from "@/lib/admin/uploads";
import { adminMaterial } from "@/lib/admin/queries";
import { db } from "@/lib/db";
import { documentPages, tests, type materialVersions } from "@/lib/db/schema";

async function info(v: typeof materialVersions.$inferSelect | undefined, withPages: boolean): Promise<VersionInfo | null> {
  if (!v) return null;
  const pages = withPages
    ? (
        await db
          .select({ html: documentPages.html })
          .from(documentPages)
          .where(eq(documentPages.versionId, v.id))
          .orderBy(asc(documentPages.pageNo))
      ).map((p) => p.html)
    : [];
  return {
    id: v.id,
    name: v.originalName,
    sizeBytes: v.sizeBytes,
    durationSeconds: v.durationSeconds,
    cameraZone: v.cameraZone ?? null,
    warnings: v.warnings,
    pages,
  };
}

export default async function AdminMaterialPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireAdmin();
  const data = await adminMaterial((await params).id);
  if (!data) notFound();
  const { material, topic, versions } = data;

  if (material.kind === "test") {
    const [t] = await db.select({ id: tests.id }).from(tests).where(eq(tests.materialId, material.id));
    if (!t) notFound();
    redirect(`/admin/test/${t.id}`);
  }

  const current = versions.find((v) => v.id === material.currentVersionId);
  const newest = versions.find((v) => v.status === "ready");
  const pending = newest && current && newest.id !== current.id && newest.createdAt > current.createdAt ? newest : undefined;
  const failed = versions[0]?.status === "failed" ? versions[0].error : null;
  const isBlock = material.kind === "block";

  return (
    <MaterialEditor
      key={`${material.id}-${current?.id}-${pending?.id}`}
      material={{ id: material.id, kind: material.kind, title: material.title, isPublished: material.isPublished }}
      topic={{ id: topic.id, title: topic.title }}
      email={viewer.email}
      current={await info(current, isBlock)}
      pending={await info(pending, isBlock)}
      failed={failed}
      stalled={await stalledUpload(material.id)}
    />
  );
}
