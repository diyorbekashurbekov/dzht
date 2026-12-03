import { setPreview } from "@/lib/admin/actions";
import { getViewer } from "@/lib/auth/session";

/** Мұғалім «Оқушы ретінде көру» режимінде тұрғанда ғана шығады. */
export async function PreviewBar() {
  const viewer = await getViewer();
  if (!viewer?.preview) return null;
  return (
    <div className="preview-bar" role="region" aria-label="Оқушы ретінде көру">
      <span>Оқушы ретінде көріп тұрсыз</span>
      <form>
        <button aria-pressed={viewer.preview === "open"} formAction={setPreview.bind(null, "open", "/")}>
          Рұқсаты бар
        </button>
        <button aria-pressed={viewer.preview === "locked"} formAction={setPreview.bind(null, "locked", "/")}>
          Рұқсаты жоқ
        </button>
      </form>
      <span className="admin__spacer" />
      <form>
        <button formAction={setPreview.bind(null, "off", "/admin")}>Админге оралу</button>
      </form>
    </div>
  );
}
