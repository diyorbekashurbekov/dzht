"use client";

import { BookOpen, ChevronLeft, ListChecks, Play, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createMaterial, deleteMaterial, deleteTopic, publishMaterial, publishTopic, reorderMaterials, updateTopic } from "@/lib/admin/actions";
import type { AdminMaterialRow } from "@/lib/admin/queries";
import { formatDuration } from "@/lib/format";
import { ConfirmButton, PublishSwitch, Sortable } from "./parts";
import { useAct } from "./useAct";

interface Props {
  topic: { id: string; title: string; period: string; isPublished: boolean };
  items: AdminMaterialRow[];
}

const ICONS = { video: Play, block: BookOpen, test: ListChecks } as const;

function detail(m: AdminMaterialRow): string {
  if (m.kind === "video") return m.ready ? `Видео, ${formatDuration(m.detail.durationSeconds)}` : "Видео жүктелмеген";
  if (m.kind === "block") return m.ready ? `Блок, ${m.detail.pageCount} бет` : "Word файлы жүктелмеген";
  return m.ready ? `Тест, ${m.detail.questionCount} сұрақ` : "Сұрақ қосылмаған";
}
const href = (m: { kind: string; id: string; testId: string | null }) =>
  m.kind === "test" ? `/admin/test/${m.testId}` : `/admin/material/${m.id}`;

export function TopicEditor({ topic, items }: Props) {
  const { run, pending } = useAct();
  const router = useRouter();
  const [title, setTitle] = useState(topic.title);
  const [period, setPeriod] = useState(topic.period);
  const dirty = title !== topic.title || period !== topic.period;

  function add(kind: AdminMaterialRow["kind"]) {
    const n = items.filter((i) => i.kind === kind).length;
    const name =
      kind === "video" ? (n === 0 ? topic.title : `${topic.title}, ${n + 1}-бөлім`) : kind === "block" ? `${topic.title}: блок` : `${topic.title}: тест`;
    run(() => createMaterial(topic.id, kind, name), undefined, (id) => {
      if (id) router.push(`/admin/material/${id}`);
    });
  }

  return (
    <>
      <Link className="backlink" href="/admin">
        <ChevronLeft size={22} />
        Тақырыптар
      </Link>
      <div className="admin-head">
        <h1>{topic.title}</h1>
        <PublishSwitch on={topic.isPublished} disabled={pending} onChange={(v) => run(() => publishTopic(topic.id, v), v ? "Тақырып жарияланды" : "Тақырып жасырылды")} />
      </div>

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

      <section className="section">
        <h2>Материалдар</h2>
        {items.length === 0 ? (
          <p className="empty">Алдымен видео сабақ қосыңыз. Одан кейін блок пен тест қосуға болады.</p>
        ) : (
          <Sortable items={items} label={(m) => m.title} onReorder={(ids) => run(() => reorderMaterials(ids))}>
            {(m) => {
              const Icon = ICONS[m.kind];
              return (
                <>
                  <div className="admin-row__main" style={{ display: "flex", gap: 14, alignItems: "center" }}>
                    <Icon size={21} className="row__icon" style={{ flex: "none" }} aria-hidden="true" />
                    <div>
                      <Link href={href(m)}>{m.title}</Link>
                      <p className="row__meta num">{detail(m)}</p>
                    </div>
                  </div>
                  <div className="admin-row__actions">
                    <PublishSwitch on={m.isPublished} disabled={pending} onChange={(v) => run(() => publishMaterial(m.id, v), v ? "Жарияланды" : "Жасырылды")} />
                    <ConfirmButton
                      className="icon-btn"
                      label={<Trash2 size={19} />}
                      ariaLabel={`Өшіру: ${m.title}`}
                      title="Материалды өшіресіз бе?"
                      body={`«${m.title}» оқушыларға көрінбейді. Олардың бұрынғы нәтижелері сақталады.`}
                      confirm="Өшіру"
                      onConfirm={() => run(() => deleteMaterial(m.id), "Материал өшірілді")}
                    />
                  </div>
                </>
              );
            }}
          </Sortable>
        )}
        <div className="add-row">
          <button className={`btn ${items.length === 0 ? "btn--primary" : ""}`} disabled={pending} onClick={() => add("video")}>
            Видео сабақ қосу
          </button>
          <button className="btn" disabled={pending} onClick={() => add("block")}>
            Блок қосу
          </button>
          <button className="btn" disabled={pending} onClick={() => add("test")}>
            Тест қосу
          </button>
        </div>
      </section>

      <section className="section">
        <ConfirmButton
          className="btn btn--small btn--danger"
          label="Тақырыпты өшіру"
          title="Тақырыпты өшіресіз бе?"
          body={`«${topic.title}» және оның материалдары оқушыларға көрінбейді. Нәтижелер сақталады.`}
          confirm="Өшіру"
          onConfirm={() => run(() => deleteTopic(topic.id), "Тақырып өшірілді", () => router.push("/admin"))}
        />
      </section>
    </>
  );
}
