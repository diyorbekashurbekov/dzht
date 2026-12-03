"use client";

import { ChevronRight, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createTopic, publishTopic, reorderTopics } from "@/lib/admin/actions";
import type { AdminOverview, AdminTopicRow } from "@/lib/admin/queries";
import { formatBytes, formatDuration } from "@/lib/format";
import { placeOf } from "@/lib/place";
import { Globe } from "../Globe";
import { PublishSwitch, Sortable } from "./parts";
import { useAct } from "./useAct";

function summary(t: AdminTopicRow): string {
  const parts = [t.videos ? `${t.videos} видео` : "", t.blocks ? `${t.blocks} блок` : "", t.tests ? `${t.tests} тест` : ""].filter(Boolean);
  return parts.length ? parts.join(", ") : "Материал жоқ";
}
function todo(t: AdminTopicRow): string {
  return [t.empty ? `${t.empty} файл жүктелмеген` : "", t.drafts - t.empty > 0 ? `${t.drafts - t.empty} материал жасырын` : ""].filter(Boolean).join(", ");
}

export function TopicsManager({ topics, overview, waiting }: { topics: AdminTopicRow[]; overview: AdminOverview; waiting: number }) {
  const { run, pending } = useAct();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const started = topics.length > 0;

  const figures = [
    { n: String(topics.length), label: "тақырып" },
    { n: overview.seconds ? formatDuration(overview.seconds) : String(overview.videos), label: overview.seconds ? `${overview.videos} видео сабақ` : "видео сабақ" },
    { n: String(overview.blocks), label: "блок" },
    { n: String(overview.questions), label: "тест сұрағы" },
    { n: overview.bytes ? formatBytes(overview.bytes) : "0", label: "қоймада тұр" },
  ];

  return (
    <>
      <header className="ahero" data-home="true">
        <Globe className="ahero__globe" night lon={62} />
        <div className="ahero__body">
          <h1>Тақырыптар</h1>
          {started ? (
            <dl className="figures num">
              {figures.map((f) => (
                <div key={f.label}>
                  <dd>{f.n}</dd>
                  <dt>{f.label}</dt>
                </div>
              ))}
            </dl>
          ) : (
            <ol className="ahero__steps">
              <li>Тақырыптың атауын жазасыз</li>
              <li>Видео, блок, тест жүктейсіз</li>
              <li>«Бәрін жариялау» басасыз</li>
            </ol>
          )}
        </div>
      </header>

      {waiting > 0 && (
        <Link className="strip strip--link" data-tone="todo" href="/admin/oqushylar">
          <Users size={22} aria-hidden="true" />
          <p>
            <b className="num">{waiting} оқушы</b> рұқсат күтіп тұр
          </p>
          <ChevronRight size={20} strokeWidth={2.4} aria-hidden="true" />
        </Link>
      )}

      <section className="section">
        <form
          className="inline-form addform"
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
      </section>

      {started && (
        <section className="section">
          <Sortable items={topics} label={(t) => t.title} onReorder={(ids) => run(() => reorderTopics(ids))}>
            {(t) => (
              <>
                <div className="admin-row__main admin-row__lead">
                  <Globe className="admin-row__globe" still place={placeOf(t.title)} />
                  <div>
                    <Link href={`/admin/taqyryp/${t.id}`}>{t.title}</Link>
                    <p className="row__meta num">
                      {t.period ? `${t.period.replace(/\.$/, "")}. ` : ""}
                      {summary(t)}
                    </p>
                    {todo(t) && (
                      <p className="row__meta num" data-todo="true">
                        {todo(t)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="admin-row__actions">
                  <PublishSwitch on={t.isPublished} disabled={pending} onChange={(v) => run(() => publishTopic(t.id, v), v ? "Тақырып жарияланды" : "Тақырып жасырылды")} />
                </div>
              </>
            )}
          </Sortable>
        </section>
      )}
    </>
  );
}
