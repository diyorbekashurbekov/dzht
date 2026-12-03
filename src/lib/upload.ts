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
  hevc?: boolean;
  /** Қоймаға жеткен байт. */
  onProgress: (bytes: number) => void;
  /** true — интернет жоқ, қосылуын күтіп тұр. */
  onOffline: (offline: boolean) => void;
  onStart: (uploadId: string) => void;
  signal: AbortSignal;
}

interface Started {
  uploadId: string;
  partSize: number;
  partCount: number;
  /** Бұрынғы әрекеттен қалған, қайта жүктеудің керегі жоқ бөліктер. */
  done: number[];
}

/** Осыдан ұзақ бірде-бір байт жүрмесе, байланыс «тірі өлік» күйде: бөлікті қайта бастаймыз. */
const STALL_MS = 45_000;

class PartError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function putPart(url: string, blob: Blob, onBytes: (n: number) => void, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    const stop = () => x.abort();
    let stalled = false;
    let timer: ReturnType<typeof setTimeout>;
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        stalled = true;
        x.abort();
      }, STALL_MS);
    };
    const end = (fn: () => void) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      fn();
    };
    signal.addEventListener("abort", stop, { once: true });
    x.open("PUT", url);
    x.upload.onprogress = (e) => {
      alive();
      onBytes(e.loaded);
    };
    x.onload = () =>
      end(() => (x.status >= 200 && x.status < 300 ? resolve() : reject(new PartError(x.status, `Бөлік жүктелмеді (${x.status})`))));
    x.onerror = () => end(() => reject(new PartError(0, "Байланыс үзілді")));
    x.onabort = () => end(() => reject(stalled ? new PartError(0, "Байланыс үзілді") : new DOMException("Тоқтатылды", "AbortError")));
    alive();
    x.send(blob);
  });
}

/** Күтеді; интернет қосыла салса не жүктеу тоқтатылса, бірден оянады. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener("online", done);
    signal.addEventListener("abort", done);
  });
}

/** Уақытша ақау: күтіп, қайталаған дұрыс. */
function temporary(e: unknown): boolean {
  if (e instanceof ApiError || e instanceof PartError) return e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
  return false;
}

/**
 * Файлды 8 МБ бөліктермен тікелей жабық қоймаға жүктейді.
 * Интернет үзілсе, қосылғанша күтеді. Бет жабылып қалса, сол файл қайта таңдалғанда қалған бөліктерінен жалғасады.
 */
export async function uploadFile({ file, purpose, targetId, durationSeconds = null, hevc, onProgress, onOffline, onStart, signal }: Options): Promise<UploadResult> {
  const stop = () => {
    if (signal.aborted) throw new DOMException("Тоқтатылды", "AbortError");
  };

  /** Байланыс қатесінде шексіз, сервер қатесінде 8 рет қайталайды. */
  async function persist<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 1, server = 0; ; attempt++) {
      stop();
      try {
        const r = await fn();
        onOffline(false);
        return r;
      } catch (e) {
        stop();
        // Қол қойылған мекенжайдың мерзімі өтсе, қойма 403 береді: жаңасын сұраймыз.
        const again = temporary(e) || (e instanceof PartError && e.status === 403 && attempt < 4);
        if (!again) throw e;
        const network = (e as { status: number }).status === 0;
        if (!network && ++server >= 8) throw new Error("Қойма жауап бермей тұр. Кейінірек сол файлды қайта таңдаңыз, жүктеу жалғасады.");
        if (network) onOffline(true);
        await pause(Math.min(20_000, 1000 * 2 ** Math.min(attempt, 5)), signal);
      }
    }
  }

  const start = await persist(() =>
    api<Started>("/api/admin/uploads", "POST", { purpose, targetId, fileName: file.name, size: file.size }),
  );
  onStart(start.uploadId);
  const length = (n: number) => Math.min(start.partSize, file.size - (n - 1) * start.partSize);
  const loaded = new Array<number>(start.partCount).fill(0);
  for (const n of start.done) loaded[n - 1] = length(n);
  const report = () => onProgress(Math.min(file.size, loaded.reduce((a, b) => a + b, 0)));
  report();

  const skip = new Set(start.done);
  const queue = Array.from({ length: start.partCount }, (_, i) => i + 1).filter((n) => !skip.has(n));

  async function one(n: number) {
    const blob = file.slice((n - 1) * start.partSize, n * start.partSize);
    await persist(async () => {
      const { url } = await api<{ url: string }>(`/api/admin/uploads/${start.uploadId}/parts/${n}`);
      await putPart(
        url,
        blob,
        (b) => {
          loaded[n - 1] = b;
          onOffline(false);
          report();
        },
        signal,
      ).catch((e: unknown) => {
        loaded[n - 1] = 0;
        throw e;
      });
    });
    loaded[n - 1] = blob.size;
    report();
  }

  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let n = queue.shift(); n !== undefined; n = queue.shift()) await one(n);
    }),
  );
  // Word файлын оқу қайталанбайды: сервер қатесі файлдың өзінде болуы мүмкін.
  const finish = () => api<UploadResult>(`/api/admin/uploads/${start.uploadId}/complete`, "POST", { durationSeconds, hevc });
  return purpose === "video" ? persist(finish) : finish();
}

/** Жүктеуді біржола тоқтатып, қоймадағы жартысын өшіреді. */
export async function discardUpload(uploadId: string): Promise<void> {
  await api(`/api/admin/uploads/${uploadId}/abort`, "POST", {}).catch(() => {});
}

const CANNOT_OPEN = "Бұл видеоны браузер аша алмайды. MP4 (H.264) форматында сақтап, қайта жүктеңіз.";

/** Видеоның ұзақтығын біледі және браузер аша алатынын тексереді. Файл түгел оқылмайды, тек басы. */
export async function probeVideo(file: File): Promise<{ durationSeconds: number; hevc: boolean }> {
  const durationSeconds = await new Promise<number>((resolve, reject) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    const done = (fn: () => void) => {
      clearTimeout(timer);
      v.onloadedmetadata = v.onerror = null;
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      fn();
    };
    const timer = setTimeout(() => done(() => reject(new Error(CANNOT_OPEN))), 60_000);
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => {
      // Өлшемдер файл жабылмай тұрып оқылады: жабылған соң браузер оларды нөл етіп қояды.
      const d = v.duration;
      const ok = v.videoWidth > 0 && Number.isFinite(d) && d > 0;
      done(() => (ok ? resolve(d) : reject(new Error(CANNOT_OPEN))));
    };
    v.onerror = () => done(() => reject(new Error(CANNOT_OPEN)));
    v.src = url;
  });
  return { durationSeconds, hevc: await isHevc(file).catch(() => false) };
}

/** MP4 ішіндегі «moov» бөлімінен видеоның қай кодекпен сығылғанын оқиды. */
export async function isHevc(file: Blob): Promise<boolean> {
  for (let at = 0, i = 0; at + 8 <= file.size && i < 64; i++) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer());
    const type = String.fromCharCode(head.getUint8(4), head.getUint8(5), head.getUint8(6), head.getUint8(7));
    let size = head.getUint32(0);
    if (size === 1 && head.byteLength >= 16) size = Number(head.getBigUint64(8));
    if (size === 0) size = file.size - at;
    if (size < 8) return false;
    if (type === "moov") {
      if (size > 64 * 1024 * 1024) return false;
      const text = new TextDecoder("latin1").decode(await file.slice(at, at + size).arrayBuffer());
      return /hvc1|hev1|dvh1|dvhe/.test(text);
    }
    at += size;
  }
  return false;
}
