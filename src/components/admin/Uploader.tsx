"use client";

import { FileText, Film, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { UploadResult } from "@/lib/upload";
import { enqueue, onFinished, useUploads, type Job } from "@/lib/upload-queue";
import { JobView } from "./UploadDock";

export const ACCEPT: Record<Job["purpose"], string> = {
  video: "video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm",
  block: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  import: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** Файлды басып таңдау немесе үстіне сүйреп әкелу. */
export function useDrop(onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  return {
    "data-over": over,
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(false);
      onFiles([...e.dataTransfer.files]);
    },
  };
}

interface Props {
  purpose: Job["purpose"];
  targetId: string;
  title: string;
  /** Осы файлдың админдегі беті: жүктеу терезесінен осында оралады. */
  href: string;
  parent: string;
  label: string;
  facts?: string[];
  /** Тек батырма ретінде көрсету. */
  compact?: boolean;
  onDone?: (r: UploadResult) => void;
}

export function Uploader({ purpose, targetId, title, href, parent, label, facts = [], compact, onDone }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const job = useUploads().find((j) => j.targetId === targetId && j.purpose === purpose && j.state !== "done");

  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => onFinished((j, r) => j.targetId === targetId && done.current?.(r)), [targetId]);

  const start = (file: File | undefined) => {
    if (file) enqueue({ file, purpose, targetId, title, href, parent });
  };
  const drop = useDrop((files) => start(files[0]));

  const picker = (
    <input
      ref={input}
      type="file"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      accept={ACCEPT[purpose]}
      data-testid={`file-${purpose}`}
      onChange={(e) => {
        start(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );

  if (job) {
    return (
      <>
        {picker}
        <JobView job={job} size={compact ? "small" : "large"} />
      </>
    );
  }

  if (compact) {
    return (
      <>
        {picker}
        <button type="button" className="btn btn--small" onClick={() => input.current?.click()}>
          <Upload size={19} />
          {label}
        </button>
      </>
    );
  }

  const Icon = purpose === "video" ? Film : FileText;
  return (
    <div className="drop" {...drop}>
      {picker}
      <span className="drop__icon" data-kind={purpose === "video" ? "video" : "block"} aria-hidden="true">
        <Icon size={34} strokeWidth={1.7} />
      </span>
      <button type="button" className="btn btn--primary btn--large" onClick={() => input.current?.click()}>
        <Upload size={20} />
        {label}
      </button>
      <p className="drop__or">немесе файлды осы жерге сүйреп әкеліңіз</p>
      {facts.length > 0 && (
        <ul className="drop__facts">
          {facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
