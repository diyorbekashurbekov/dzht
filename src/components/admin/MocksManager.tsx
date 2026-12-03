"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createMock, deleteMock, publishMock, reorderMocks } from "@/lib/admin/actions";
import { ConfirmButton, PublishSwitch, Sortable } from "./parts";
import { useAct } from "./useAct";

interface Row {
  id: string;
  title: string;
  isPublished: boolean;
  total: number;
  incomplete: number;
}

export function MocksManager({ mocks }: { mocks: Row[] }) {
  const { run, pending } = useAct();
  const router = useRouter();
  const [title, setTitle] = useState(`${mocks.length + 1}-нұсқа`);
  return (
    <>
      <div className="admin-head">
        <h1>ДЖТ нұсқалары</h1>
      </div>
      <form
        className="inline-form"
        // action (onSubmit емес): бет толық жүктелмей тұрып басылса да, React кейін орындайды.
        action={(data) => {
          run(() => createMock(String(data.get("title") ?? "")), undefined, (id) => id && router.push(`/admin/test/${id}`));
        }}
      >
        <label className="field">
          <span>Жаңа нұсқа атауы</span>
          <input className="input" name="title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <button className="btn btn--primary" disabled={pending}>
          Нұсқа қосу
        </button>
      </form>
      <div className="section">
        {mocks.length === 0 ? (
          <p className="empty">Әзірге нұсқа жоқ. Атауын жазып, алғашқысын қосыңыз.</p>
        ) : (
          <Sortable items={mocks} label={(m) => m.title} onReorder={(ids) => run(() => reorderMocks(ids))}>
            {(m) => (
              <>
                <div className="admin-row__main">
                  <Link href={`/admin/test/${m.id}`}>{m.title}</Link>
                  <p className="row__meta num">
                    {m.total} сұрақ{m.incomplete > 0 && `, ${m.incomplete} сұрақтың кілті толық емес`}
                  </p>
                </div>
                <div className="admin-row__actions">
                  <PublishSwitch on={m.isPublished} disabled={pending} onChange={(v) => run(() => publishMock(m.id, v), v ? "Нұсқа жарияланды" : "Нұсқа жасырылды")} />
                  <ConfirmButton
                    className="icon-btn"
                    label={<Trash2 size={19} />}
                    ariaLabel={`Өшіру: ${m.title}`}
                    title="Нұсқаны өшіресіз бе?"
                    body={`«${m.title}» оқушыларға көрінбейді. Тапсырылған жұмыстар сақталады.`}
                    confirm="Өшіру"
                    onConfirm={() => run(() => deleteMock(m.id), "Нұсқа өшірілді")}
                  />
                </div>
              </>
            )}
          </Sortable>
        )}
      </div>
    </>
  );
}
