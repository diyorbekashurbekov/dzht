"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createTopic, publishTopic, reorderTopics } from "@/lib/admin/actions";
import type { AdminTopicRow } from "@/lib/admin/queries";
import { PublishSwitch, Sortable } from "./parts";
import { useAct } from "./useAct";

function summary(t: AdminTopicRow): string {
  const parts = [
    t.videos ? `${t.videos} видео` : "",
    t.blocks ? `${t.blocks} блок` : "",
    t.tests ? `${t.tests} тест` : "",
    t.drafts ? `${t.drafts} материал жасырын` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "Материал жоқ";
}

export function TopicsManager({ topics }: { topics: AdminTopicRow[] }) {
  const { run, pending } = useAct();
  const router = useRouter();
  const [title, setTitle] = useState("");

  return (
    <>
      <div className="admin-head">
        <h1>Тақырыптар</h1>
      </div>
      <form
        className="inline-form"
        // action (onSubmit емес): бет толық жүктелмей тұрып басылса да, React кейін орындайды.
        action={(data) => {
          run(() => createTopic(String(data.get("title") ?? "")), undefined, (id) => {
            setTitle("");
            if (id) router.push(`/admin/taqyryp/${id}`);
          });
        }}
      >
        <label className="field">
          <span>Жаңа тақырып атауы</span>
          <input className="input" name="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Мысалы: Ежелгі Египет" required />
        </label>
        <button className="btn btn--primary" disabled={pending}>
          Тақырып қосу
        </button>
      </form>
      <div className="section">
        {topics.length === 0 ? (
          <p className="empty">Әзірге тақырып жоқ. Алғашқысының атауын жазып, қосыңыз.</p>
        ) : (
          <Sortable items={topics} label={(t) => t.title} onReorder={(ids) => run(() => reorderTopics(ids))}>
            {(t) => (
              <>
                <div className="admin-row__main">
                  <Link href={`/admin/taqyryp/${t.id}`}>{t.title}</Link>
                  <p className="row__meta num">
                    {t.period ? `${t.period}. ` : ""}
                    {summary(t)}
                  </p>
                </div>
                <div className="admin-row__actions">
                  <PublishSwitch on={t.isPublished} disabled={pending} onChange={(v) => run(() => publishTopic(t.id, v), v ? "Тақырып жарияланды" : "Тақырып жасырылды")} />
                </div>
              </>
            )}
          </Sortable>
        )}
      </div>
    </>
  );
}
