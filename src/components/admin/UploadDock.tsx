"use client";

import { Check, ChevronDown, ChevronUp, Pause, Play, RotateCw, TriangleAlert, WifiOff, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatBytes } from "@/lib/format";
import { cancelJob, dismissJob, isBusy, jobStatus, onFinished, pauseJob, percentOf, resumeJob, useUploads, type Job } from "@/lib/upload-queue";
import { Ring } from "../Ring";
import { ConfirmButton } from "./parts";
import { useToast } from "./useAct";

/** «шамамен 12 мин қалды, 9,4 МБ/с» */
export const jobMeta = (j: Job) => [jobStatus(j), speedOf(j)].filter(Boolean).join(", ");
const speedOf = (j: Job) => (j.state === "uploading" && j.speed > 0 ? `${formatBytes(j.speed)}/с` : "");

export function JobControls({ job, words = false }: { job: Job; words?: boolean }) {
  const big = job.purpose === "video";
  const cls = words ? "btn btn--small" : "icon-btn";
  return (
    <span className="job__actions">
      {big && (job.state === "uploading" || job.state === "offline") && (
        <button type="button" className={cls} aria-label={`Кідірту: ${job.title}`} onClick={() => pauseJob(job.id)}>
          <Pause size={19} fill="currentColor" />
          {words && "Кідірту"}
        </button>
      )}
      {job.state === "paused" && (
        <button type="button" className={cls} aria-label={`Жалғастыру: ${job.title}`} onClick={() => resumeJob(job.id)}>
          <Play size={19} fill="currentColor" />
          {words && "Жалғастыру"}
        </button>
      )}
      {job.state === "error" && (
        <button type="button" className={cls} aria-label={`Қайталау: ${job.title}`} onClick={() => resumeJob(job.id)}>
          <RotateCw size={19} />
          {words && "Қайталау"}
        </button>
      )}
      {job.state === "done" ? (
        <button type="button" className={cls} aria-label={`Тізімнен алу: ${job.title}`} onClick={() => dismissJob(job.id)}>
          <X size={19} />
        </button>
      ) : job.sent > 0 && big ? (
        <ConfirmButton
          className={cls}
          label={
            <>
              <X size={19} />
              {words && "Бас тарту"}
            </>
          }
          ariaLabel={`Жүктеуден бас тарту: ${job.title}`}
          title="Жүктеуден бас тартасыз ба?"
          body={`«${job.name}» файлының жеткен бөлігі өшіріледі, қайта жүктесеңіз басынан басталады.`}
          confirm="Бас тарту"
          keep="Жүктей беру"
          onConfirm={() => void cancelJob(job.id)}
        />
      ) : (
        <button type="button" className={cls} aria-label={`Жүктеуден бас тарту: ${job.title}`} onClick={() => void cancelJob(job.id)}>
          <X size={19} />
          {words && "Бас тарту"}
        </button>
      )}
    </span>
  );
}

export function JobRing({ job }: { job: Job }) {
  return (
    <span className="job__ring" data-state={job.state} aria-hidden="true">
      <Ring value={job.size ? job.sent / job.size : 0} size={46} width={4} />
      <i>
        <StateIcon job={job} />
      </i>
    </span>
  );
}

function StateIcon({ job }: { job: Job }) {
  if (job.state === "done") return <Check size={20} strokeWidth={3} />;
  if (job.state === "offline") return <WifiOff size={19} />;
  if (job.state === "error") return <TriangleAlert size={19} />;
  if (job.state === "paused") return <Pause size={18} fill="currentColor" />;
  return <b className="num">{job.state === "queued" ? "…" : percentOf(job)}</b>;
}

/** Бір файлдың жүктелу күйі: бет ортасында үлкен, тізімде кішкентай. */
export function JobView({ job, size }: { job: Job; size: "large" | "small" }) {
  if (size === "small") {
    return (
      <div className="job" data-state={job.state}>
        <JobRing job={job} />
        <span className="job__text">
          <span className="job__title">{job.title}</span>
          <span className="job__meta num">{jobMeta(job)}</span>
        </span>
        <JobControls job={job} />
      </div>
    );
  }
  const percent = percentOf(job);
  return (
    <div className="upl" data-state={job.state} role="group" aria-label={`Жүктеу: ${job.title}`}>
      <div className="upl__ring" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <Ring value={job.size ? job.sent / job.size : 0} size={168} width={10} />
        <span className="num">
          <b>{percent}</b>%
        </span>
      </div>
      <div className="upl__text">
        <p className="upl__state num" aria-live="polite">
          {jobStatus(job)}
        </p>
        <p className="upl__meta num">
          {formatBytes(job.sent)} / {formatBytes(job.size)}
          {speedOf(job) && <span>{speedOf(job)}</span>}
        </p>
        <p className="upl__name">{job.name}</p>
        {isBusy(job) && job.purpose === "video" && (
          <p className="upl__note">Админнің басқа беттеріне өте берсеңіз болады, жүктеу тоқтамайды. Тек осы терезені жаппаңыз.</p>
        )}
        <JobControls job={job} words />
      </div>
    </div>
  );
}

/** Админнің барлық бетінде тұратын жүктеу терезесі. */
export function UploadDock() {
  const all = useUploads();
  const path = usePathname();
  const router = useRouter();
  const toast = useToast();
  // Телефонда жиналып тұрады: ашық терезе беттің жартысын жабады.
  const [chosen, setOpen] = useState<boolean | null>(null);
  const here = useRef(path);

  useEffect(() => {
    here.current = path;
    // Файлдың өз беті ашылса, «жүктелді» деген жазудың керегі жоқ.
    for (const j of all) if (j.state === "done" && (j.href === path || j.parent === path)) dismissJob(j.id);
  }, [path, all]);

  useEffect(
    () =>
      onFinished((j) => {
        if (j.purpose === "import") return;
        router.refresh();
        if (here.current !== j.href && here.current !== j.parent) toast(`Жүктелді: ${j.title}`);
      }),
    [router, toast],
  );

  const jobs = all.filter((j) => j.purpose === "video" && j.href !== path && j.parent !== path);
  if (jobs.length === 0) return null;
  const open = chosen ?? window.innerWidth >= 800;
  const busy = jobs.filter((j) => j.state !== "done");
  const total = busy.reduce((a, j) => a + j.size, 0);
  const share = total ? busy.reduce((a, j) => a + j.sent, 0) / total : 1;
  const problem = jobs.some((j) => j.state === "error" || j.state === "offline");

  return (
    <aside className="dock" data-open={open} data-problem={problem} aria-label="Жүктеулер">
      <button type="button" className="dock__head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{busy.length === 0 ? "Бәрі жүктелді" : busy.some(isBusy) ? `${busy.length} видео жүктелуде` : "Жүктеу тоқтап тұр"}</span>
        {busy.length > 0 && <span className="num">{Math.floor(share * 100)}%</span>}
        {open ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
      </button>
      <div className="dock__bar" aria-hidden="true">
        <i style={{ width: `${share * 100}%` }} />
      </div>
      {open && (
        <ul className="dock__list">
          {jobs.map((j) => (
            <li key={j.id}>
              <JobView job={j} size="small" />
              {j.state === "done" && (
                <Link className="dock__open" href={j.href}>
                  Ашып, жариялау
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
