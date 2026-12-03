"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { publishMaterial, publishMock } from "@/lib/admin/actions";
import { flattenItems, testFlags } from "@/lib/assess/complete";
import type { EditorItem, EditorTest } from "@/lib/assess/types";
import { api, ApiError } from "@/lib/client";
import { ItemsEditor } from "./ItemsEditor";
import { PublishSwitch } from "./parts";
import { blankQuestion, type LessonChoice } from "./QuestionCard";
import { Uploader } from "./Uploader";
import { useAct, useToast } from "./useAct";

interface Props {
  test: EditorTest;
  isPublished: boolean;
  materialId: string | null;
  back: { href: string; label: string };
  previewHref: string;
  lessons: LessonChoice[];
}

type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
const STATE_TEXT: Record<SaveState, string> = {
  saved: "Сақталды",
  dirty: "Сақталуда…",
  saving: "Сақталуда…",
  error: "Сақталмады, қайта әрекет жасалуда",
  conflict: "Тест басқа терезеде өзгертілген",
};

function jumpTo(id: string) {
  document.getElementById(`q-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function TestEditor({ test, isPublished, materialId, back, previewHref, lessons }: Props) {
  const { run, pending } = useAct();
  const toast = useToast();
  const router = useRouter();
  const [title, setTitle] = useState(test.title);
  const [items, setItems] = useState(test.items);
  const [imported, setImported] = useState<EditorItem[] | null>(null);
  const [state, setState] = useState<SaveState>("saved");

  /* ── Өзі сақтау ── */
  const latest = useRef({ title, items });
  const revision = useRef(test.revision);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dirty = useRef(false);
  const first = useRef(true);

  const save = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    running.current ??= (async () => {
      try {
        while (dirty.current) {
          dirty.current = false;
          setState("saving");
          const snapshot = latest.current;
          const r = await api<{ revision: number; regraded: number }>(`/api/admin/tests/${test.id}`, "PUT", {
            title: snapshot.title.trim() || "Атаусыз тест",
            revision: revision.current,
            items: snapshot.items,
          });
          revision.current = r.revision;
          if (r.regraded > 0) toast(`Кілт түзетілді, ${r.regraded} жұмыстың балы қайта есептелді`);
        }
        setState("saved");
        // Артқа қайтып кіргенде браузердің жадындағы ескі нұсқа ашылмауы үшін.
        router.refresh();
        return true;
      } catch (e) {
        dirty.current = true;
        if (e instanceof ApiError && e.data.conflict) {
          setState("conflict");
        } else {
          setState("error");
          if (e instanceof ApiError && e.status === 400) toast(e.message, true);
          timer.current = setTimeout(() => void save(), 5000);
        }
        return false;
      } finally {
        running.current = null;
      }
    })();
    return running.current;
  }, [test.id, toast, router]);

  useEffect(() => {
    latest.current = { title, items };
    if (first.current) {
      first.current = false;
      return;
    }
    dirty.current = true;
    setState((s) => (s === "conflict" ? s : "dirty"));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 900);
  }, [title, items, save]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current || running.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      // Сайт ішінде басқа бетке өткенде соңғы өзгеріс жоғалмайды.
      if (dirty.current) void save();
    };
  }, [save]);

  const flags = useMemo(() => testFlags(items), [items]);
  const total = useMemo(() => flattenItems(items).length, [items]);
  const importFlags = useMemo(() => (imported ? testFlags(imported) : []), [imported]);
  const importTotal = useMemo(() => (imported ? flattenItems(imported).length : 0), [imported]);

  const setImportedItems = useCallback((fn: (i: EditorItem[]) => EditorItem[]) => setImported((cur) => (cur ? fn(cur) : cur)), []);

  async function publish(on: boolean) {
    if (on && flags.length > 0) {
      toast(`Мына сұрақтардың кілті толық емес: ${flags.map((f) => f.number).join(", ")}`, true);
      jumpTo(flags[0]!.questionId);
      return;
    }
    if (dirty.current && !(await save())) return;
    run(() => (materialId ? publishMaterial(materialId, on) : publishMock(test.id, on)), on ? "Тест жарияланды" : "Тест жасырылды");
  }

  function add(item: EditorItem) {
    setItems((l) => [...l, item]);
    const id = item.kind === "question" ? item.question.id : item.questions[0]!.id;
    setTimeout(() => jumpTo(id), 60);
  }

  return (
    <>
      <Link className="backlink" href={back.href}>
        <ChevronLeft size={22} />
        {back.label}
      </Link>
      <div className="admin-head">
        <label className="field" style={{ flex: 1, minWidth: 240 }}>
          <span>{test.kind === "mock" ? "Нұсқа атауы" : "Тест атауы"}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <PublishSwitch on={isPublished} disabled={pending} onChange={(v) => void publish(v)} />
      </div>

      <div className="editor-bar">
        <span className="num" style={{ fontWeight: 600 }}>
          {total} сұрақ
        </span>
        <span className="save-state" data-bad={state === "error" || state === "conflict"} role="status" data-testid="save-state">
          {STATE_TEXT[state]}
        </span>
        {state === "conflict" && (
          <button type="button" className="btn btn--small" onClick={() => location.reload()}>
            Бетті жаңарту
          </button>
        )}
        <span className="admin__spacer" />
        <Link className="btn btn--small" href={previewHref}>
          Алдын ала қарау
        </Link>
        {flags.length > 0 && (
          <div className="flags" style={{ width: "100%" }} data-testid="flags">
            <span className="small">Кілті толық емес:</span>
            {flags.map((f) => (
              <button key={f.questionId} type="button" className="flag num" onClick={() => jumpTo(f.questionId)} title={f.problems.join(". ")}>
                {f.number}-сұрақ
              </button>
            ))}
            {isPublished && <span className="small muted">Бұл сұрақтар толық болғанша оқушыға көрсетілмейді.</span>}
          </div>
        )}
      </div>

      <ItemsEditor items={items} testId={test.id} lessons={lessons} setItems={setItems} />

      {imported ? (
        <section className="import-sheet" data-testid="import-preview">
          <h2>Word-тан {importTotal} сұрақ табылды</h2>
          <p className="muted" style={{ marginTop: 6 }}>
            Әзірге тестке қосылған жоқ. Қарап шығып, қажет болса осы жерде түзетіңіз.
          </p>
          {importFlags.length > 0 && (
            <div className="flags" style={{ marginTop: 12 }}>
              <span className="small">Кілті толық емес:</span>
              {importFlags.map((f) => (
                <button key={f.questionId} type="button" className="flag num" onClick={() => jumpTo(f.questionId)}>
                  {f.number}-сұрақ
                </button>
              ))}
            </div>
          )}
          <ItemsEditor items={imported} testId={test.id} lessons={lessons} setItems={setImportedItems} />
          <div className="add-row">
            <button
              type="button"
              className="btn btn--primary"
              disabled={importTotal === 0}
              onClick={() => {
                setItems((l) => [...l, ...imported]);
                setImported(null);
                toast(`${importTotal} сұрақ қосылды`);
              }}
            >
              Тестке қосу
            </button>
            <button type="button" className="btn" onClick={() => setImported(null)}>
              Бас тарту
            </button>
          </div>
        </section>
      ) : (
        <div className={total === 0 ? "add-row add-row--start" : "add-row"}>
          <button type="button" className={`btn ${total === 0 ? "btn--primary" : ""}`} onClick={() => add({ kind: "question", question: blankQuestion() })}>
            Сұрақ қосу
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => add({ kind: "passage", id: crypto.randomUUID(), body: "", questions: [blankQuestion()] })}
          >
            Ортақ мәтіні бар сұрақтар
          </button>
          <Uploader
            purpose="import"
            targetId={test.id}
            title={title}
            href={`/admin/test/${test.id}`}
            parent={back.href}
            label="Word-тан жүктеу"
            compact
            onDone={(r) => {
              if (r.kind === "import") setImported(r.items);
            }}
          />
        </div>
      )}
      {total === 0 && !imported && <WordSample />}
    </>
  );
}

/** Бос тестте: Word файлы қандай болуы керегін сипаттамай, көрсетеміз. */
function WordSample() {
  return (
    <section className="sample">
      <div>
        <h2>Word файлы осындай болсын</h2>
        <p className="muted">Сұрақтарды осылай жазып, «Word-тан жүктеу» батырмасын басасыз. Қосар алдында бәрін қарап, түзете аласыз.</p>
        <ul className="sample__rules">
          <li>
            Дұрыс жауапты үш жолмен көрсетуге болады: <b>Жауабы: B</b> деп жазу, алдына <b>*</b> қою не <b>жасыл түспен</b> белгілеу.
          </li>
          <li>Белгілеуді ұмытсаңыз да болады: жүктелген соң дұрыс жауапты басып қоясыз.</li>
          <li>Бірнеше сұраққа ортақ мәтін болса, алдына <b>Мәтін:</b> деп жазыңыз.</li>
        </ul>
      </div>
      <div className="sample__page" aria-hidden="true">
        <p>1. Розетта тасын кім оқыды?</p>
        <p>A) Картер</p>
        <p>B) Шампольон</p>
        <p>C) Геродот</p>
        <p>D) Шлиман</p>
        <p>Жауабы: B</p>
        <p>2. Ніл өзені қай теңізге құяды?</p>
        <p>A) Қызыл теңіз</p>
        <p className="is-right">B) Жерорта теңізі</p>
        <p>C) Қара теңіз</p>
      </div>
    </section>
  );
}
