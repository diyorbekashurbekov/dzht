"use client";

import { useState } from "react";
import { grantAccess, revokeAccess, saveContact } from "@/lib/admin/actions";
import { ConfirmButton } from "./parts";
import { useAct } from "./useAct";

interface Row {
  email: string;
  name: string;
  note: string;
  open: boolean;
  seen: boolean;
  meta: string;
}

export function StudentsManager({ students, contactUrl }: { students: Row[]; contactUrl: string }) {
  const { run, pending } = useAct();
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [contact, setContact] = useState(contactUrl);
  const [tab, setTab] = useState<"waiting" | "open">(students.some((s) => !s.open) ? "waiting" : "open");
  const [search, setSearch] = useState("");

  const waiting = students.filter((s) => !s.open);
  const open = students.filter((s) => s.open);
  const needle = search.trim().toLowerCase();
  const list = (tab === "waiting" ? waiting : open).filter((s) => !needle || `${s.email} ${s.name} ${s.note}`.toLowerCase().includes(needle));

  return (
    <>
      <div className="admin-head">
        <h1>Оқушылар</h1>
      </div>
      <form
        className="inline-form"
        // action (onSubmit емес): бет толық жүктелмей тұрып басылса да, React кейін орындайды.
        action={(data) => {
          const mail = String(data.get("email") ?? "").trim();
          run(() => grantAccess(mail, String(data.get("note") ?? "")), `Курс ашылды: ${mail}`, () => {
            setEmail("");
            setNote("");
            setTab("open");
          });
        }}
      >
        <label className="field">
          <span>Оқушының Gmail мекенжайы</span>
          <input className="input" name="email" type="email" inputMode="email" autoCapitalize="none" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="aigerim@gmail.com" required />
        </label>
        <label className="field">
          <span>Ескертпе (міндетті емес)</span>
          <input className="input" name="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Аты-жөні, төлем күні" />
        </label>
        <button className="btn btn--primary" disabled={pending}>
          Курсты ашу
        </button>
      </form>

      <section className="section">
        <div className="inline-form" style={{ alignItems: "center", marginBottom: 14 }}>
          <div className="seg" role="group" aria-label="Тізім">
            <button type="button" aria-pressed={tab === "waiting"} onClick={() => setTab("waiting")}>
              Рұқсат күтуде <span className="num">{waiting.length}</span>
            </button>
            <button type="button" aria-pressed={tab === "open"} onClick={() => setTab("open")}>
              Курс ашық <span className="num">{open.length}</span>
            </button>
          </div>
          {students.length > 8 && (
            <label className="field">
              <span className="sr-only">Іздеу</span>
              <input className="input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Gmail не аты бойынша іздеу" />
            </label>
          )}
        </div>
        {list.length === 0 ? (
          <p className="empty">
            {needle ? "Ештеңе табылмады." : tab === "waiting" ? "Рұқсат күтіп тұрған оқушы жоқ." : "Әзірге ешкімге ашылмаған. Жоғарыға Gmail жазып, ашыңыз."}
          </p>
        ) : (
          <div className="rows">
            {list.map((s) => (
              <div key={s.email} className="student-row">
                <span className="student-row__face" aria-hidden="true">
                  {(s.name || s.email).slice(0, 1)}
                </span>
                <div>
                  <p className="student-row__mail">{s.email}</p>
                  {(s.name || s.note) && <p className="small">{[s.name, s.note].filter(Boolean).join(", ")}</p>}
                  <p className="row__meta num">{s.meta}</p>
                </div>
                {s.open ? (
                  <ConfirmButton
                    label="Жабу"
                    title="Рұқсатты жабасыз ба?"
                    body={`${s.email} сабақтар мен тесттерге кіре алмайды. Прогресі сақталады, кейін қайта ашуға болады.`}
                    confirm="Рұқсатты жабу"
                    disabled={pending}
                    onConfirm={() => run(() => revokeAccess(s.email), `Рұқсат жабылды: ${s.email}`)}
                  />
                ) : (
                  <button className="btn btn--small btn--primary" disabled={pending} onClick={() => run(() => grantAccess(s.email), `Курс ашылды: ${s.email}`)}>
                    Ашу
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <h2>«Мұғалімге жазу» батырмасы</h2>
        <form
          className="inline-form"
          action={(data) => {
            run(() => saveContact(String(data.get("contact") ?? "")), "Сілтеме сақталды");
          }}
        >
          <label className="field">
            <span>WhatsApp немесе Telegram сілтемесі</span>
            <input className="input" name="contact" type="url" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="https://wa.me/7700…" />
          </label>
          {contact !== contactUrl && (
            <button className="btn btn--primary" disabled={pending}>
              Сақтау
            </button>
          )}
        </form>
        <p className="hint">Рұқсаты жоқ оқушы осы сілтеме арқылы сізге жазады. Бос қалдырсаңыз, оның орнына Gmail көшіретін батырма шығады.</p>
      </section>
    </>
  );
}
