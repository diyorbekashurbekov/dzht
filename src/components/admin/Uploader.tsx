"use client";

import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatBytes } from "@/lib/format";
import { probeVideo, uploadFile, type UploadResult } from "@/lib/upload";

interface Props {
  purpose: "video" | "block" | "import";
  targetId: string;
  label: string;
  hint?: string;
  /** Тек батырма ретінде көрсету. */
  compact?: boolean;
  primary?: boolean;
  onDone: (r: UploadResult) => void;
}

const ACCEPT = {
  video: "video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm",
  block: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  import: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function Uploader({ purpose, targetId, label, hint, compact, primary, onDone }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController>(null);
  const [file, setFile] = useState<File | null>(null);
  const [share, setShare] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  useEffect(() => {
    if (!file) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [file]);

  async function start(f: File | undefined) {
    if (!f || file) return;
    setError(null);
    setFile(f);
    setShare(0);
    const c = new AbortController();
    abort.current = c;
    try {
      const durationSeconds = purpose === "video" ? await probeVideo(f) : null;
      const r = await uploadFile({ file: f, purpose, targetId, durationSeconds, onProgress: setShare, signal: c.signal });
      onDone(r);
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : "Файл жүктелмеді");
    } finally {
      setFile(null);
      if (input.current) input.current.value = "";
    }
  }

  const picker = (
    <input
      ref={input}
      type="file"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      accept={ACCEPT[purpose]}
      data-testid={`file-${purpose}`}
      onChange={(e) => void start(e.target.files?.[0])}
    />
  );

  if (file) {
    const percent = Math.round(share * 100);
    return (
      <div className="stack" role="status">
        <p className="num">
          {percent < 100 ? `Жүктелуде: ${percent}%` : purpose === "video" ? "Сақталуда…" : "Word файлы оқылуда…"}
          <span className="muted"> {file.name}, {formatBytes(file.size)}</span>
        </p>
        <div className="progress">
          <i style={{ width: `${percent}%` }} />
        </div>
        {percent < 100 && (
          <button type="button" className="btn btn--small" onClick={() => abort.current?.abort()}>
            Тоқтату
          </button>
        )}
      </div>
    );
  }

  const button = (
    <button type="button" className={`btn ${primary ? "btn--primary" : ""} ${compact ? "btn--small" : ""}`} onClick={() => input.current?.click()}>
      <Upload size={19} />
      {label}
    </button>
  );
  const problem = error && (
    <p className="note note--error" role="alert">
      {error}
    </p>
  );

  if (compact) {
    return (
      <>
        {picker}
        {button}
        {problem}
      </>
    );
  }
  return (
    <div
      className="drop"
      data-over={over}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void start(e.dataTransfer.files[0]);
      }}
    >
      {picker}
      {button}
      {hint && <p className="hint">{hint}</p>}
      {problem}
    </div>
  );
}
