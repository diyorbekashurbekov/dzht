import { useSyncExternalStore } from "react";
import { discardUpload, probeVideo, uploadFile, type UploadResult } from "./upload";

/**
 * Жүктеу кезегі беттен тыс тұрады: мұғалім админнің басқа бетіне өтсе де, жүктеу тоқтамайды.
 * Видеолар бірінен кейін бірі жүктеледі, Word файлдары бірден.
 */

export type JobState = "queued" | "checking" | "uploading" | "offline" | "paused" | "finishing" | "done" | "error";

export interface Job {
  id: string;
  purpose: "video" | "block" | "import";
  targetId: string;
  title: string;
  /** Осы файлдың админдегі беті. */
  href: string;
  /** Файл тұрған тақырып беті: онда бұл жүктеу тізімнің өзінде көрінеді. */
  parent: string;
  name: string;
  size: number;
  state: JobState;
  sent: number;
  /** Секундына байт. Әлі белгісіз болса — 0. */
  speed: number;
  error: string | null;
}

interface Running {
  file: File;
  abort: AbortController | null;
  uploadId: string | null;
  samples: [number, number][];
  probe: { durationSeconds: number; hevc: boolean } | null;
}

const EMPTY: Job[] = [];
let jobs: Job[] = EMPTY;
const inner = new Map<string, Running>();
const listeners = new Set<() => void>();
const finishers = new Set<(job: Job, result: UploadResult) => void>();

const ACTIVE: JobState[] = ["checking", "uploading", "offline", "finishing"];
export const isBusy = (j: Job) => j.state === "queued" || ACTIVE.includes(j.state);

function emit() {
  for (const l of listeners) l();
}
function patch(id: string, p: Partial<Job>) {
  let changed = false;
  jobs = jobs.map((j) => {
    if (j.id !== id) return j;
    changed = true;
    return { ...j, ...p };
  });
  if (changed) emit();
}

/* ── Экран сөніп, компьютер ұйықтап кетпеуі үшін ── */

let lock: { release(): Promise<void> } | null = null;
const warn = (e: BeforeUnloadEvent) => e.preventDefault();

async function keepAwake() {
  const busy = jobs.some(isBusy);
  window.removeEventListener("beforeunload", warn);
  if (busy) window.addEventListener("beforeunload", warn);
  if (busy && !lock && document.visibilityState === "visible" && "wakeLock" in navigator) {
    const got = await navigator.wakeLock.request("screen").catch(() => null);
    if (!got) return;
    got.addEventListener("release", () => (lock = null));
    lock = got;
    if (!jobs.some(isBusy)) void got.release();
  } else if (!busy && lock) {
    void lock.release();
    lock = null;
  }
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => void keepAwake());

/* ── Жүргізу ── */

/** Соңғы 12 секундтағы жылдамдық: бір сәттік секірістен сан билемейді. */
function measure(r: Running, sent: number): number {
  const now = performance.now();
  r.samples.push([now, sent]);
  while (r.samples.length > 2 && now - r.samples[0]![0] > 12_000) r.samples.shift();
  const [t0, s0] = r.samples[0]!;
  return now - t0 > 1500 ? Math.max(0, ((sent - s0) / (now - t0)) * 1000) : 0;
}

async function run(id: string) {
  const job = jobs.find((j) => j.id === id);
  const r = inner.get(id);
  if (!job || !r) return;
  const abort = new AbortController();
  r.abort = abort;
  r.samples = [];
  let shown = 0;
  patch(id, { state: job.purpose === "video" && !r.probe ? "checking" : "uploading", error: null, speed: 0 });
  void keepAwake();
  try {
    if (job.purpose === "video") r.probe ??= await probeVideo(r.file);
    if (abort.signal.aborted) return;
    patch(id, { state: "uploading" });
    const result = await uploadFile({
      file: r.file,
      purpose: job.purpose,
      targetId: job.targetId,
      durationSeconds: r.probe?.durationSeconds ?? null,
      hevc: r.probe?.hevc,
      signal: abort.signal,
      onStart: (uploadId) => (r.uploadId = uploadId),
      onOffline: (off) => {
        const now = jobs.find((j) => j.id === id)?.state;
        if (off && now === "uploading") {
          r.samples = [];
          patch(id, { state: "offline", speed: 0 });
        } else if (!off && now === "offline") patch(id, { state: "uploading" });
      },
      onProgress: (sent) => {
        if (sent >= job.size) return patch(id, { sent: job.size, state: "finishing", speed: 0 });
        const now = performance.now();
        if (now - shown < 250) return;
        shown = now;
        patch(id, { sent, speed: measure(r, sent) });
      },
    });
    patch(id, { state: "done", sent: job.size });
    inner.delete(id);
    const last = jobs.find((j) => j.id === id);
    if (last) for (const f of finishers) f(last, result);
    if (job.purpose !== "video") dismissJob(id);
  } catch (e) {
    // Кідірту мен бас тартуда күйді басқан батырманың өзі қойып қойған.
    if (!abort.signal.aborted) patch(id, { state: "error", error: e instanceof Error ? e.message : "Файл жүктелмеді" });
  } finally {
    void keepAwake();
    pump();
  }
}

function pump() {
  if (jobs.some((j) => j.purpose === "video" && ACTIVE.includes(j.state))) return;
  const next = jobs.find((j) => j.purpose === "video" && j.state === "queued");
  if (next) void run(next.id);
}

export interface NewJob {
  file: File;
  purpose: Job["purpose"];
  targetId: string;
  title: string;
  href: string;
  parent: string;
}

export function enqueue({ file, purpose, targetId, title, href, parent }: NewJob) {
  const old = jobs.find((j) => j.targetId === targetId);
  if (old && (isBusy(old) || old.state === "paused")) return;
  if (old) dismissJob(old.id);
  const id = crypto.randomUUID();
  inner.set(id, { file, abort: null, uploadId: null, samples: [], probe: null });
  jobs = [...jobs, { id, purpose, targetId, title, href, parent, name: file.name, size: file.size, state: "queued", sent: 0, speed: 0, error: null }];
  emit();
  if (purpose === "video") pump();
  else void run(id);
}

export function pauseJob(id: string) {
  patch(id, { state: "paused", speed: 0 });
  inner.get(id)?.abort?.abort();
  void keepAwake();
}

/** Кідіртілген не қатемен тоқтаған жүктеуді жалғастырады: жеткен бөліктер қайта жіберілмейді. */
export function resumeJob(id: string) {
  patch(id, { state: "queued", error: null });
  const job = jobs.find((j) => j.id === id);
  if (job?.purpose === "video") pump();
  else void run(id);
}

/** Біржола тоқтатады, қоймадағы жартысын өшіреді. */
export async function cancelJob(id: string) {
  const r = inner.get(id);
  r?.abort?.abort();
  dismissJob(id);
  if (r?.uploadId) await discardUpload(r.uploadId);
}

export function dismissJob(id: string) {
  inner.delete(id);
  jobs = jobs.filter((j) => j.id !== id);
  emit();
  void keepAwake();
  pump();
}

export function onFinished(f: (job: Job, result: UploadResult) => void): () => void {
  finishers.add(f);
  return () => void finishers.delete(f);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export function useUploads(): Job[] {
  return useSyncExternalStore(subscribe, () => jobs, () => EMPTY);
}

/* ── Мұғалімге көрінетін мәтін ── */

function left(seconds: number): string {
  if (seconds < 60) return "Бір минуттан аз қалды";
  const m = Math.ceil(seconds / 60);
  if (m < 60) return `Шамамен ${m} мин қалды`;
  const h = Math.floor(m / 60);
  return m % 60 ? `Шамамен ${h} сағ ${m % 60} мин қалды` : `Шамамен ${h} сағ қалды`;
}

export function percentOf(j: Job): number {
  return j.size > 0 ? Math.min(100, Math.floor((j.sent / j.size) * 100)) : 0;
}

export function jobStatus(j: Job): string {
  switch (j.state) {
    case "queued":
      return "Кезекте тұр";
    case "checking":
      return "Видео тексерілуде…";
    case "uploading":
      return j.speed > 0 ? left((j.size - j.sent) / j.speed) : "Жүктелуде…";
    case "offline":
      return "Интернет жоқ. Қосылғанда өзі жалғасады";
    case "paused":
      return "Кідіртілді";
    case "finishing":
      return j.purpose === "video" ? "Сақталуда…" : "Word файлы оқылуда…";
    case "done":
      return "Жүктелді";
    case "error":
      return j.error ?? "Файл жүктелмеді";
  }
}
