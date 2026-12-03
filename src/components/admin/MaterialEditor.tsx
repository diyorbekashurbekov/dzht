"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { applyVersion, publishMaterial, renameMaterial } from "@/lib/admin/actions";
import type { Zone } from "@/lib/db/schema";
import { formatBytes, formatDuration } from "@/lib/format";
import { useUploads } from "@/lib/upload-queue";
import { VideoPlayer } from "../VideoPlayer";
import { CameraZone } from "./CameraZone";
import { PublishSwitch } from "./parts";
import { Uploader } from "./Uploader";
import { useAct, useToast } from "./useAct";

export interface VersionInfo {
  id: string;
  name: string;
  sizeBytes: number;
  durationSeconds: number | null;
  cameraZone: Zone | null;
  warnings: string[];
  pages: string[];
}

interface Props {
  material: { id: string; kind: "video" | "block"; title: string; isPublished: boolean };
  topic: { id: string; title: string };
  email: string;
  current: VersionInfo | null;
  pending: VersionInfo | null;
  failed: string | null;
  /** Жарты жолда қалған жүктеу. */
  stalled: { name: string; percent: number } | null;
}

const FACTS = {
  video: ["Бір видео ең көбі 10 ГБ", "MP4 немесе MOV", "Интернет үзілсе, тоқтаған жерінен жалғасады"],
  block: ["Тек .docx, ең көбі 60 МБ", "Кестелер мен суреттер сақталады", "Түпнұсқа файл оқушыға берілмейді"],
};

export function MaterialEditor({ material, topic, email, current, pending, failed, stalled }: Props) {
  const { run, pending: busy } = useAct();
  const toast = useToast();
  const [title, setTitle] = useState(material.title);
  const isVideo = material.kind === "video";
  const jobs = useUploads();
  const uploading = jobs.some((j) => j.targetId === material.id && j.state !== "done");
  const place = { title: material.title, href: `/admin/material/${material.id}`, parent: `/admin/taqyryp/${topic.id}` };
  const fileMeta = (v: VersionInfo) =>
    [v.name, formatBytes(v.sizeBytes), isVideo ? formatDuration(v.durationSeconds) : `${v.pages.length} бет`].filter(Boolean).join(", ");

  const file = current && (
    <div className="panel">
      <h2>{isVideo ? "Қазіргі видео" : "Қазіргі блок"}</h2>
      <p className="muted num">{fileMeta(current)}</p>
      <Warnings list={current.warnings} />
      <div className="add-row">
        <Uploader
          purpose={material.kind}
          targetId={material.id}
          {...place}
          label={isVideo ? "Видеоны ауыстыру" : "Word файлын ауыстыру"}
          compact
          onDone={() => toast("Жаңа файл жүктелді. Қарап шығып, қолданыңыз.")}
        />
        <Link className="btn btn--small" href={isVideo ? `/sabaq/${material.id}` : `/blok/${material.id}`}>
          Оқушы бетінде ашу
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <Link className="backlink" href={`/admin/taqyryp/${topic.id}`}>
        <ChevronLeft size={22} />
        {topic.title}
      </Link>
      <div className="admin-head">
        <h1>{material.title}</h1>
        {current && (
          <PublishSwitch on={material.isPublished} disabled={busy} onChange={(v) => run(() => publishMaterial(material.id, v), v ? "Жарияланды" : "Жасырылды")} />
        )}
      </div>

      {current && !material.isPublished && (
        <div className="strip" data-tone="todo">
          <p>
            <b>{isVideo ? "Видео дайын," : "Блок дайын,"}</b> бірақ оқушыларға көрінбейді.
          </p>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => run(() => publishMaterial(material.id, true), "Жарияланды")}>
            Жариялау
          </button>
        </div>
      )}

      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => renameMaterial(material.id, title), "Сақталды");
        }}
      >
        <label className="field">
          <span>{isVideo ? "Сабақ атауы" : "Блок атауы"}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        {title !== material.title && (
          <button className="btn btn--primary" disabled={busy}>
            Сақтау
          </button>
        )}
      </form>

      {failed && (
        <p className="note note--error" style={{ marginTop: 20 }} role="alert">
          Соңғы файл қабылданбады: {failed}
        </p>
      )}

      {stalled && !uploading && (
        <p className="note" style={{ marginTop: 20 }}>
          <b>«{stalled.name}»</b> файлының <span className="num">{stalled.percent}%</span>-ы жүктелген. Сол файлды қайта таңдасаңыз, тоқтаған жерінен жалғасады.
        </p>
      )}

      {pending && (
        <section className="section import-sheet">
          <h2>{isVideo ? "Жаңа видео дайын" : "Жаңа блок дайын"}</h2>
          <p className="muted num">{fileMeta(pending)}</p>
          <p style={{ marginTop: 8 }}>Оқушылар әзірге бұрынғы нұсқаны көріп тұр. Прогресс өзгермейді.</p>
          <Warnings list={pending.warnings} />
          <div className="add-row">
            <button className="btn btn--primary" disabled={busy} onClick={() => run(() => applyVersion(pending.id), "Жаңа нұсқа қолданылды")}>
              Жаңа нұсқаны қолдану
            </button>
          </div>
          {isVideo ? (
            <div style={{ maxWidth: 560 }}>
              <VideoPlayer
                materialId={material.id}
                versionId={pending.id}
                title={material.title}
                email={email}
                duration={pending.durationSeconds}
                camera={pending.cameraZone}
                saved={{ t: 0, at: 0 }}
                reviewAt={0}
                track={false}
              />
            </div>
          ) : (
            <Pages list={pending.pages} />
          )}
        </section>
      )}

      <section className="section">
        {current ? (
          <>
            {isVideo ? (
              <CameraZone key={current.id} materialId={material.id} versionId={current.id} initial={current.cameraZone} email={email}>
                {file}
              </CameraZone>
            ) : (
              <>
                {file}
                <Pages list={current.pages} />
              </>
            )}
          </>
        ) : (
          <Uploader
            purpose={material.kind}
            targetId={material.id}
            {...place}
            label={isVideo ? "Видео таңдау" : "Word файлын таңдау"}
            facts={FACTS[material.kind]}
            onDone={() => toast("Файл жүктелді")}
          />
        )}
      </section>
    </>
  );
}

function Warnings({ list }: { list: string[] }) {
  if (list.length === 0) return null;
  return (
    <div className="note" style={{ margin: "12px 0" }}>
      {list.map((w) => (
        <p key={w}>{w}</p>
      ))}
    </div>
  );
}

function Pages({ list }: { list: string[] }) {
  return (
    <div>
      {list.map((html, i) => (
        <div key={i}>
          <p className="muted small num" style={{ margin: "14px 0 6px" }}>
            {i + 1}-бет
          </p>
          <div className="doc-preview">
            <article className="doc" dangerouslySetInnerHTML={{ __html: html }} />
          </div>
        </div>
      ))}
    </div>
  );
}
