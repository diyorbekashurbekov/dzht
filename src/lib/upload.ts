import type { EditorItem } from "./assess/types";
import { api, ApiError } from "./client";

export type UploadResult =
  | { kind: "video"; versionId: string }
  | { kind: "block"; versionId: string; pageCount: number; warnings: string[] }
  | { kind: "import"; items: EditorItem[] };

interface Options {
  file: File;
  purpose: "video" | "block" | "import";
  targetId: string;
  durationSeconds?: number | null;
  onProgress: (share: number) => void;
  signal: AbortSignal;
}

function putPart(url: string, blob: Blob, onBytes: (n: number) => void, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    const stop = () => x.abort();
    signal.addEventListener("abort", stop, { once: true });
    x.open("PUT", url);
    x.upload.onprogress = (e) => onBytes(e.loaded);
    x.onload = () => {
      signal.removeEventListener("abort", stop);
      if (x.status >= 200 && x.status < 300) resolve();
      else reject(new Error(`Бөлік жүктелмеді (${x.status})`));
    };
    x.onerror = () => reject(new Error("Байланыс үзілді"));
    x.onabort = () => reject(new DOMException("Тоқтатылды", "AbortError"));
    x.send(blob);
  });
}

/** Үлкен файлды 8 МБ бөліктермен тікелей жабық қоймаға жүктейді; үзілген бөлігін қайталайды. */
export async function uploadFile({ file, purpose, targetId, durationSeconds = null, onProgress, signal }: Options): Promise<UploadResult> {
  const start = await api<{ uploadId: string; partSize: number; partCount: number }>("/api/admin/uploads", "POST", {
    purpose,
    targetId,
    fileName: file.name,
    size: file.size,
  });
  const loaded = new Array<number>(start.partCount).fill(0);
  const report = () => onProgress(Math.min(1, loaded.reduce((a, b) => a + b, 0) / file.size));

  async function one(n: number) {
    const blob = file.slice((n - 1) * start.partSize, n * start.partSize);
    for (let attempt = 1; ; attempt++) {
      try {
        const { url } = await api<{ url: string }>(`/api/admin/uploads/${start.uploadId}/parts/${n}`);
        await putPart(url, blob, (b) => {
          loaded[n - 1] = b;
          report();
        }, signal);
        loaded[n - 1] = blob.size;
        report();
        return;
      } catch (e) {
        if (signal.aborted) throw e;
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) throw e;
        if (attempt >= 6) throw new Error("Файл жүктелмеді. Интернетті тексеріп, қайта жүктеңіз.");
        await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
      }
    }
  }

  try {
    let next = 1;
    await Promise.all(
      Array.from({ length: Math.min(3, start.partCount) }, async () => {
        while (next <= start.partCount) await one(next++);
      }),
    );
  } catch (e) {
    await api(`/api/admin/uploads/${start.uploadId}/abort`, "POST", {}).catch(() => {});
    throw e;
  }
  return api<UploadResult>(`/api/admin/uploads/${start.uploadId}/complete`, "POST", { durationSeconds });
}

/** Видеоның ұзақтығын біледі және браузер аша алатынын тексереді. */
export function probeVideo(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    const done = (fn: () => void) => {
      URL.revokeObjectURL(url);
      v.removeAttribute("src");
      fn();
    };
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      const d = v.duration;
      done(() =>
        v.videoWidth > 0 && Number.isFinite(d) && d > 0
          ? resolve(d)
          : reject(new Error("Бұл видеоны браузер аша алмайды. MP4 (H.264) форматында сақтап, қайта жүктеңіз.")),
      );
    };
    v.onerror = () => done(() => reject(new Error("Бұл видеоны браузер аша алмайды. MP4 (H.264) форматында сақтап, қайта жүктеңіз.")));
    v.src = url;
  });
}
