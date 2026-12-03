import { StudentsManager } from "@/components/admin/StudentsManager";
import { requireAdmin } from "@/lib/access";
import { adminStudents } from "@/lib/admin/queries";
import { getSettings } from "@/lib/course";
import { formatDate } from "@/lib/format";

export default async function AdminStudentsPage() {
  await requireAdmin();
  const [students, settings] = await Promise.all([adminStudents(), getSettings()]);
  return (
    <StudentsManager
      contactUrl={settings.contactUrl}
      students={students.map((s) => ({
        email: s.email,
        name: s.name,
        note: s.note,
        open: s.open,
        seen: s.lastSeenAt !== null,
        meta: [
          s.lastSeenAt ? `Соңғы кіруі: ${formatDate(s.lastSeenAt, true)}` : "Әлі кірмеген",
          s.lessonsDone ? `${s.lessonsDone} сабақ аяқтаған` : "",
          s.testsDone ? `${s.testsDone} тест тапсырған` : "",
        ]
          .filter(Boolean)
          .join(", "),
      }))}
    />
  );
}
