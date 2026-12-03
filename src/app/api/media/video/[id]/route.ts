import { and, eq } from "drizzle-orm";
import { apiCourse, HttpError, route } from "@/lib/access";
import { apiMaterial, materialHref } from "@/lib/course";
import { db } from "@/lib/db";
import { materialVersions } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { storage } from "@/lib/storage";
import { videoTicketUrl } from "@/lib/video-gate";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Соңы көрсетілмеген сұранысқа осыншадан беріледі: әр бөлік сайын рұқсат қайта тексеріледі. */
const CHUNK = 4 * 1024 * 1024;

export const GET = route<{ id: string }>(async (req, { id }) => {
  const viewer = await apiCourse();
  const material = await apiMaterial(viewer, id, "video");

  // Видео мекенжайын жеке бетте ашса, су белгісі болмас еді. Сондықтан сабақ бетіне қайтарамыз.
  // Ойнатқыштың сұранысын браузерлер әртүрлі белгілейді, сондықтан тек бет ретінде ашуды ғана тоқтатамыз.
  const dest = req.headers.get("sec-fetch-dest") ?? "";
  const opened = ["document", "iframe", "frame", "embed", "object"].includes(dest) || req.headers.get("accept")?.includes("text/html");
  if (opened) {
    return new Response(null, { status: 303, headers: { location: `${env.appUrl}${materialHref("video", id)}` } });
  }

  let version = material.version;
  const wanted = new URL(req.url).searchParams.get("v");
  if (wanted && wanted !== version?.id) {
    if (viewer.isAdmin && /^[0-9a-f-]{36}$/i.test(wanted)) {
      const [v] = await db
        .select()
        .from(materialVersions)
        .where(and(eq(materialVersions.id, wanted), eq(materialVersions.materialId, id)))
        .limit(1);
      version = v?.status === "ready" ? v : null;
    }
  }
  if (!version) throw new HttpError(404, "Видео әлі жүктелмеген");

  // Рұқсат жоғарыда тексерілді. Қақпа бапталса, 2 ГБ видео Vercel арқылы өтпейді.
  const ticket = videoTicketUrl({ key: version.storageKey, size: version.sizeBytes, type: version.contentType || "video/mp4" });
  if (ticket) return new Response(null, { status: 307, headers: { location: ticket, "cache-control": "private, no-store" } });

  const total = version.sizeBytes;
  const header = req.headers.get("range");
  let start = 0;
  let end = total - 1;
  if (header) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
    if (!m || (m[1] === "" && m[2] === "")) return unsatisfiable(total);
    if (m[1] === "") {
      start = Math.max(0, total - Number(m[2]));
    } else {
      start = Number(m[1]);
      // Safari соңын нақты сұрайды: сұрағанын түгел береміз. Chrome соңын ашық қалдырады: бөлшектеп береміз.
      end = m[2] === "" ? Math.min(total - 1, start + CHUNK - 1) : Math.min(total - 1, Number(m[2]));
    }
    if (start >= total || end < start) return unsatisfiable(total);
  }

  const part = await storage().getRange(version.storageKey, start, end, total, req.signal);
  return new Response(part.body, {
    status: header ? 206 : 200,
    headers: {
      "content-type": version.contentType || "video/mp4",
      "content-length": String(end - start + 1),
      "accept-ranges": "bytes",
      ...(header ? { "content-range": `bytes ${start}-${end}/${total}` } : {}),
      "cache-control": "private, no-store",
      "content-disposition": "inline",
      "cross-origin-resource-policy": "same-origin",
      "x-content-type-options": "nosniff",
    },
  });
});

function unsatisfiable(total: number) {
  return new Response(null, { status: 416, headers: { "content-range": `bytes */${total}` } });
}
