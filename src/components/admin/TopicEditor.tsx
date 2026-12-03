"use client";

import { BookOpen, ChevronLeft, Eye, ListChecks, Play, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createMaterial, deleteMaterial, deleteTopic, publishAll, publishMaterial, publishTopic, reorderMaterials, setPreview, updateTopic } from "@/lib/admin/actions";
import type { AdminMaterialRow } from "@/lib/admin/queries";
import { formatBytes, formatDuration } from "@/lib/format";
import { placeOf } from "@/lib/place";
import { titleFromFile } from "@/lib/title";
import { enqueue, useUploads, type Job } from "@/lib/upload-queue";
import { Globe } from "../Globe";
import { ConfirmButton, PublishSwitch, Sortable } from "./parts";
import { JobControls, jobMeta, JobRing } from "./UploadDock";
import { ACCEPT, useDrop } from "./Uploader";
import { useAct, useToast } from "./useAct";

interface Props {
  topic: { id: string; title: string; period: string; isPublished: boolean };
  items: AdminMaterialRow[];
}

const ICONS = { video: Play, block: BookOpen, test: ListChecks } as const;
const EXT = { video: /\.(mp4|m4v|mov|webm)$/i, block: /\.docx$/i } as const;

function detail(m: AdminMaterialRow): string {
  if (m.stalled && !m.ready) return "Жүктеуі жарты жолда қалған. Ашып, сол файлды қайта таңдаңыз";
  if (m.kind === "video") return m.ready ? `Видео, ${formatDuration(m.detail.durationSeconds)}, ${formatBytes(m.detail.sizeBytes)}` : "Видео жүктелмеген";
  if (m.kind === "block") return m.ready ? `Блок, ${m.detail.pageCount} бет` : "Word файлы жүктелмеген";
  if (!m.ready) return "Сұрақ қосылмаған";
  return `Тест, ${m.detail.questionCount} сұрақ${m.detail.incomplete ? `, ${m.detail.incomplete} сұрақтың кілті толық емес` : ""}`;
}
const lacking = (m: AdminMaterialRow) => !m.ready || m.detail.incomplete > 0;
const href = (m: { kind: string; id: string; testId: string | null }) =>
  m.kind === "test" ? `/admin/test/${m.testId}` : `/admin/material/${m.id}`;

export function TopicEditor({ topic, items }: Props) {
  const { run, pending } = useAct();
  const toast = useToast();
  const router = useRouter();
  const jobs = useUploads();
  const [title, setTitle] = useState(topic.title);
  const [period, setPeriod] = useState(topic.period);
  const [adding, setAdding] = useState(false);
  const dirty = title !== topic.title || period !== topic.period;
  const here = `/admin/taqyryp/${topic.id}`;

  const count = (kind: AdminMaterialRow["kind"]) => items.filter((i) => i.kind === kind).length;
  const fallback = (kind: AdminMaterialRow["kind"], n: number) => {
    const name = kind === "video" ? topic.title : `${topic.title}: ${kind === "block" ? "блок" : "тест"}`;
    return n === 0 ? name : `${name}, ${n + 1}-бөлім`;
  };

  /** Файл таңдалған сәтте материал өзі құрылып, жүктеу бірден басталады. */
  async function addFiles(kind: "video" | "block", files: File[]) {
    const good = files.filter((f) => EXT[kind].test(f.name));
    if (good.length < files.length) {
      const old = files.some((f) => /\.doc$/i.test(f.name));
      toast(
        kind === "video" ? "Бұл жерге тек видео (MP4, MOV) қосылады" : old ? "Ескі .doc файлы. Word-та «Басқаша сақтау» арқылы .docx етіп сақтаңыз" : "Бұл жерге тек Word файлы (.docx) қосылады",
        true,
      );
    }
    if (good.length === 0) return;
    setAdding(true);
    try {
      for (const [i, file] of good.entries()) {
        const name = titleFromFile(file.name) ?? fallback(kind, count(kind) + i);
        const r = await createMaterial(topic.id, kind, name);
        if (!r.ok || !r.data) {
          toast(r.ok ? "Материал қосылмады" : r.error, true);
          break;
        }
        enqueue({ file, purpose: kind, targetId: r.data, title: name, href: `/admin/material/${r.data}`, parent: here });
      }
    } catch {
      toast("Интернет байланысы жоқ. Қайта басып көріңіз.", true);
    } finally {
      setAdding(false);
      router.refresh();
    }
  }

  function addTest() {
    run(() => createMaterial(topic.id, "test", fallback("test", count("test"))), undefined, (id) => {
      if (id) router.push(`/admin/material/${id}`);
    });
  }

  const hidden = items.filter((i) => !i.isPublished && !lacking(i)).length;
  const visible = items.filter((i) => i.isPublished && i.ready).length;
  const loading = jobs.filter((j) => j.parent === here && j.state !== "done").length;

  return (
    <>
      <Link className="backlink" href="/admin">
        <ChevronLeft size={22} />
        Тақырыптар
      </Link>

      <header className="ahero">
        <Globe className="ahero__globe" night place={placeOf(topic.title)} />
        <div className="ahero__body">
          {topic.period && <p className="ahero__over num">{topic.period}</p>}
          <h1>{topic.title}</h1>
          <PublishSwitch
            on={topic.isPublished}
            disabled={pending}
            onChange={(v) => run(() => publishTopic(topic.id, v), v ? "Тақырып жарияланды" : "Тақырып жасырылды")}
          />
        </div>
      </header>

      {items.length > 0 &&
        (hidden > 0 || (!topic.isPublished && visible > 0) ? (
          <div className="strip" data-tone="todo" data-testid="strip">
            <p>
              {hidden > 0 ? (
                <>
                  <b className="num">{hidden} материал дайын,</b> бірақ оқушыларға көрінбейді.
                </>
              ) : (
                <>
                  <b>Тақырып жасырын.</b> Оқушылар оны көрмейді.
                </>
              )}
            </p>
            <button
              type="button"
              className="btn btn--primary"
              disabled={pending}
              onClick={() =>
                run(() => publishAll(topic.id), undefined, (r) =>
                  r && r.skipped.length > 0 ? toast(`Кілті толық емес тест жасырын қалды: ${r.skipped.join(", ")}`, true) : toast("Бәрі жарияланды"),
                )
              }
            >
              Бәрін жариялау
            </button>
          </div>
        ) : topic.isPublished && visible > 0 ? (
          <div className="strip" data-tone="ok" data-testid="strip">
            <p>
              <b className="num">{visible} материал</b> оқушыларға ашық.
            </p>
            <form action={setPreview.bind(null, "open", `/taqyryp/${topic.id}`)}>
              <button className="btn btn--small">
                <Eye size={18} />
                Оқушыша қарау
              </button>
            </form>
          </div>
        ) : null)}

      <section className="section">
        <h2>{items.length === 0 ? "Неден бастаймыз?" : "Материал қосу"}</h2>
        <div className="addtiles" aria-busy={adding}>
          <AddTile kind="video" label="Видео сабақ қосу" note="MP4 немесе MOV, ең көбі 10 ГБ. Бірнешеуін бірден таңдауға болады." onFiles={(f) => void addFiles("video", f)} disabled={adding} />
          <AddTile kind="block" label="Блок қосу" note="Word файлы (.docx). Кестесі мен суреті сақталады." onFiles={(f) => void addFiles("block", f)} disabled={adding} />
          <AddTile kind="test" label="Тест қосу" note="Word-тан жүктейсіз немесе өзіңіз жазасыз." onClick={addTest} disabled={pending} />
        </div>
      </section>

      {items.length > 0 && (
        <section className="section">
          <div className="list-head list-head--admin">
            <h2>Материалдар</h2>
            <p className="muted num">{loading > 0 ? `${loading} файл жүктелуде` : "Ретін сүйреп ауыстырасыз"}</p>
          </div>
          <Sortable items={items} label={(m) => m.title} onReorder={(ids) => run(() => reorderMaterials(ids))}>
            {(m) => <MaterialRow m={m} job={jobs.find((j) => j.targetId === m.id && j.state !== "done" && j.purpose !== "import")} pending={pending} run={run} />}
          </Sortable>
        </section>
      )}

      <section className="section">
        <h2>Тақырыптың өзі</h2>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => updateTopic(topic.id, title, period), "Сақталды");
          }}
        >
          <label className="field">
            <span>Атауы</span>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </label>
          <label className="field">
            <span>Кезеңі (міндетті емес)</span>
            <input className="input" value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="Мысалы: б.з.б. 3100–30 жылдар" />
          </label>
          {dirty && (
            <button className="btn btn--primary" disabled={pending}>
              Сақтау
            </button>
          )}
        </form>
        <div className="add-row">
          <ConfirmButton
            className="btn btn--small btn--danger"
            label="Тақырыпты өшіру"
            title="Тақырыпты өшіресіз бе?"
            body={`«${topic.title}» және оның материалдары оқушыларға көрінбейді. Нәтижелер сақталады.`}
            confirm="Өшіру"
            onConfirm={() => run(() => deleteTopic(topic.id), "Тақырып өшірілді", () => router.push("/admin"))}
          />
        </div>
      </section>
    </>
  );
}

function MaterialRow({ m, job, pending, run }: { m: AdminMaterialRow; job: Job | undefined; pending: boolean; run: ReturnType<typeof useAct>["run"] }) {
  const Icon = ICONS[m.kind];
  return (
    <>
      <div className="admin-row__main admin-row__lead">
        {job ? (
          <JobRing job={job} />
        ) : (
          <span className="tile" data-kind={m.kind} data-empty={!m.ready} aria-hidden="true" style={{ flex: "none" }}>
            <Icon size={20} strokeWidth={2} fill={m.kind === "video" ? "currentColor" : "none"} />
          </span>
        )}
        <div>
          <Link href={href(m)}>{m.title}</Link>
          <p className="row__meta num" data-todo={!job && lacking(m)} data-bad={job?.state === "error"}>
            {job ? jobMeta(job) : detail(m)}
          </p>
        </div>
      </div>
      <div className="admin-row__actions">
        {job ? (
          <JobControls job={job} />
        ) : (
          <>
            {m.ready ? (
              <PublishSwitch on={m.isPublished} disabled={pending} onChange={(v) => run(() => publishMaterial(m.id, v), v ? "Жарияланды" : "Жасырылды")} />
            ) : (
              <Link className="btn btn--small" href={href(m)}>
                {m.kind === "test" ? "Сұрақ қосу" : "Файл жүктеу"}
              </Link>
            )}
            <ConfirmButton
              className="icon-btn"
              label={<Trash2 size={19} />}
              ariaLabel={`Өшіру: ${m.title}`}
              title="Материалды өшіресіз бе?"
              body={`«${m.title}» оқушыларға көрінбейді. Олардың бұрынғы нәтижелері сақталады.`}
              confirm="Өшіру"
              onConfirm={() => run(() => deleteMaterial(m.id), "Материал өшірілді")}
            />
          </>
        )}
      </div>
    </>
  );
}

type TileProps = { label: string; note: string; disabled: boolean } & (
  | { kind: "video" | "block"; onFiles: (files: File[]) => void }
  | { kind: "test"; onClick: () => void }
);

function AddTile(p: TileProps) {
  const input = useRef<HTMLInputElement>(null);
  const Icon = ICONS[p.kind];
  const drop = useDrop((files) => p.kind !== "test" && !p.disabled && p.onFiles(files));
  return (
    <div className="addtile" data-kind={p.kind} {...(p.kind === "test" ? {} : drop)}>
      {p.kind !== "test" && (
        <input
          ref={input}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          accept={ACCEPT[p.kind]}
          data-testid={`add-${p.kind}`}
          onChange={(e) => {
            p.onFiles([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      )}
      <span className="tile" data-kind={p.kind} aria-hidden="true">
        <Icon size={26} strokeWidth={2} fill={p.kind === "video" ? "currentColor" : "none"} />
      </span>
      <button type="button" disabled={p.disabled} onClick={() => (p.kind === "test" ? p.onClick() : input.current?.click())}>
        {p.label}
      </button>
      <p>{p.note}</p>
      <i className="addtile__plus" aria-hidden="true">
        <Plus size={20} strokeWidth={2.6} />
      </i>
    </div>
  );
}
