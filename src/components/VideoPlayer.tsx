"use client";

import { Maximize, Minimize, Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, beacon, positionKey, store, type SavedPosition } from "@/lib/client";
import { formatTime } from "@/lib/format";
import type { Place } from "@/lib/place";
import type { Rect } from "@/lib/watermark";
import { Globe } from "./Globe";
import { Watermark } from "./Watermark";

interface Props {
  materialId: string;
  versionId: string;
  title: string;
  email: string;
  duration: number | null;
  camera: Rect | null;
  /** Серверде сақталған уақыт. */
  saved: SavedPosition;
  /** Қатеден кейін түсіндірмені қайта көру: бұл кезде негізгі прогресс өзгермейді. */
  reviewAt: number | null;
  /** Админ алдын ала қарағанда прогресс жазылмайды. */
  track: boolean;
  /** Алғашқы кадр шыққанша глобус осы жерді көрсетіп тұрады. */
  place?: Place | null;
}

const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];

type IosVideo = HTMLVideoElement & {
  webkitExitFullscreen?: () => void;
  webkitSetPresentationMode?: (m: string) => void;
  webkitPresentationMode?: string;
};

export function VideoPlayer({ materialId, versionId, title, email, duration, camera, saved, reviewAt, track, place }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [time, setTime] = useState(reviewAt ?? saved.t);
  const [length, setLength] = useState(duration ?? 0);
  const [speed, setSpeed] = useState(1);
  const [idle, setIdle] = useState(false);
  const [full, setFull] = useState<"none" | "native" | "pseudo">("none");
  const [turned, setTurned] = useState(false);
  const [problem, setProblem] = useState<"load" | "tamper" | "access" | null>(null);

  const startRef = useRef(reviewAt ?? saved.t);
  const lastSaved = useRef({ t: -1, at: 0 });
  /** Видео әлі жетпеген бастапқы уақыт. Оған жетпейінше ештеңе сақталмайды: шын орны 0-мен өшіп қалмасын. */
  const want = useRef<{ t: number; tries: number } | null>(null);
  const saving = track && reviewAt === null;

  /* ── Бастапқы орын: серверде не осы құрылғыда қайсысы жаңа болса, сол ── */
  useEffect(() => {
    let start = reviewAt ?? saved.t;
    if (reviewAt === null) {
      const local = store.get<SavedPosition>(positionKey(materialId));
      if (local && local.at > saved.at) start = local.t;
    }
    startRef.current = start;
    setTime(start);
    setSrc(`/api/media/video/${materialId}?v=${versionId}${start > 0 ? `#t=${start.toFixed(1)}` : ""}`);
  }, [materialId, versionId, reviewAt, saved.t, saved.at]);

  const save = useCallback(
    (how: "fetch" | "beacon") => {
      const v = videoRef.current;
      if (!saving || !v || v.readyState < 1 || want.current) return;
      const t = Math.round(v.currentTime * 10) / 10;
      if (Math.abs(t - lastSaved.current.t) < 0.5) return;
      lastSaved.current = { t, at: Date.now() };
      store.set(positionKey(materialId), { t, at: Date.now() } satisfies SavedPosition);
      const body = { materialId, position: t };
      if (how === "beacon" && beacon("/api/progress/video", body)) return;
      api("/api/progress/video", "POST", body).catch((e) => {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          videoRef.current?.pause();
          setProblem("access");
        }
      });
    },
    [materialId, saving],
  );

  /** Safari метадерек келгендегі секіруді елемеуі мүмкін: орнына жеткенше қайталаймыз. */
  function arrived(v: HTMLVideoElement): boolean {
    const w = want.current;
    if (!w) return true;
    // Секіріп жатқанда браузер әлі жетпеген уақытты «қазіргі» деп көрсетеді, оған сенбейміз.
    if (v.seeking) return false;
    if (Math.abs(v.currentTime - w.t) < 1 || w.tries >= 8) {
      want.current = null;
      return true;
    }
    if (v.readyState >= 2) {
      w.tries++;
      v.currentTime = w.t;
    }
    return false;
  }

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") save("beacon");
    };
    const onPageHide = () => save("beacon");
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      save("beacon");
    };
  }, [save]);

  /* ── iPhone-ның өз ойнатқышы мен PiP-ке жол бермейміз: онда су белгісі көрінбейді ── */
  useEffect(() => {
    const v = videoRef.current as IosVideo | null;
    if (!v) return;
    v.setAttribute("x-webkit-airplay", "deny");
    const inline = () => {
      v.webkitExitFullscreen?.();
      if (v.webkitPresentationMode && v.webkitPresentationMode !== "inline") v.webkitSetPresentationMode?.("inline");
      if (document.pictureInPictureElement === v) void document.exitPictureInPicture().catch(() => {});
    };
    const events = ["webkitbeginfullscreen", "webkitpresentationmodechanged", "enterpictureinpicture"];
    events.forEach((e) => v.addEventListener(e, inline));
    return () => events.forEach((e) => v.removeEventListener(e, inline));
  }, []);

  /* ── Басқару элементтерін жасыру ── */
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      if (!videoRef.current?.paused) setIdle(true);
    }, 2800);
  }, []);
  useEffect(() => () => clearTimeout(idleTimer.current), []);

  const toggle = useCallback(() => {
    const v = videoRef.current;
    if (!v || problem) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
    wake();
  }, [problem, wake]);

  const seek = useCallback(
    (to: number) => {
      const v = videoRef.current;
      if (!v) return;
      want.current = null;
      const max = Number.isFinite(v.duration) ? v.duration : length;
      v.currentTime = Math.min(Math.max(0, to), Math.max(0, max - 0.2));
      setTime(v.currentTime);
      wake();
    },
    [length, wake],
  );

  function nextSpeed() {
    const s = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
    if (videoRef.current) videoRef.current.playbackRate = s;
    setSpeed(s);
    wake();
  }

  /* ── Толық экран ── */
  const fitTurn = useCallback(() => {
    const v = videoRef.current;
    const landscapeVideo = !v || v.videoWidth === 0 || v.videoWidth >= v.videoHeight;
    setTurned(landscapeVideo && window.innerHeight > window.innerWidth);
  }, []);

  const leaveFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setFull("none");
    setTurned(false);
  }, []);

  async function enterFull() {
    const el = boxRef.current;
    if (!el) return;
    wake();
    const touchPhone = /iPhone|iPod/.test(navigator.userAgent);
    if (el.requestFullscreen && !touchPhone) {
      try {
        await el.requestFullscreen({ navigationUI: "hide" });
        setFull("native");
        const o = screen.orientation as ScreenOrientation & { lock?: (x: string) => Promise<void> };
        await o.lock?.("landscape").catch(() => {});
        return;
      } catch {
        // төмендегі тәсілге көшеміз
      }
    }
    fitTurn();
    setFull("pseudo");
  }

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFull((f) => (f === "native" ? "none" : f));
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (full !== "pseudo") return;
    document.body.classList.add("no-scroll");
    window.addEventListener("resize", fitTurn);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && leaveFull();
    window.addEventListener("keydown", esc);
    return () => {
      document.body.classList.remove("no-scroll");
      window.removeEventListener("resize", fitTurn);
      window.removeEventListener("keydown", esc);
    };
  }, [full, fitTurn, leaveFull]);

  function onKey(e: React.KeyboardEvent) {
    const keys: Record<string, () => void> = {
      " ": toggle,
      k: toggle,
      ArrowLeft: () => seek((videoRef.current?.currentTime ?? 0) - 10),
      ArrowRight: () => seek((videoRef.current?.currentTime ?? 0) + 10),
      f: () => (full === "none" ? void enterFull() : leaveFull()),
    };
    const run = keys[e.key];
    if (!run || (e.key === " " && (e.target as HTMLElement).tagName === "BUTTON")) return;
    e.preventDefault();
    run();
  }

  /* ── Жылжытқыш: толық экран 90° бұрылса да дұрыс есептейді ── */
  const dragging = useRef(false);
  function ratioAt(e: React.PointerEvent): number {
    const r = e.currentTarget.getBoundingClientRect();
    const raw = turned && full === "pseudo" ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    return Math.min(1, Math.max(0, raw));
  }
  const slider = {
    onPointerDown(e: React.PointerEvent) {
      dragging.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setTime(ratioAt(e) * length);
      wake();
    },
    onPointerMove(e: React.PointerEvent) {
      if (dragging.current) setTime(ratioAt(e) * length);
    },
    onPointerUp(e: React.PointerEvent) {
      if (!dragging.current) return;
      dragging.current = false;
      seek(ratioAt(e) * length);
    },
    onPointerCancel() {
      dragging.current = false;
    },
  };

  const onTamper = useCallback((bad: boolean) => {
    if (bad) {
      videoRef.current?.pause();
      setProblem("tamper");
    } else setProblem((p) => (p === "tamper" ? null : p));
  }, []);

  function retry() {
    const v = videoRef.current;
    if (!v) return;
    startRef.current = time;
    setProblem(null);
    v.load();
  }

  /** Ұзақ үзілістен кейін уақытша сілтеменің мерзімі өтеді: жаңасын алып, сол жерден жалғастырамыз. */
  const healed = useRef(0);
  function onFail() {
    if (!src) return;
    if (length > 0 && time > 0 && Date.now() - healed.current > 60_000) {
      healed.current = Date.now();
      const again = playing;
      retry();
      if (again) void videoRef.current?.play().catch(() => {});
      return;
    }
    setProblem((p) => p ?? "load");
  }

  const percent = length > 0 ? (time / length) * 100 : 0;

  return (
    <div
      ref={boxRef}
      className="player"
      data-full={full === "pseudo"}
      data-turned={full === "pseudo" && turned}
      data-idle={idle && playing}
      onKeyDown={onKey}
      onPointerMove={wake}
      onContextMenu={(e) => e.preventDefault()}
    >
      <video
        ref={videoRef}
        src={src ?? undefined}
        playsInline
        preload="metadata"
        disablePictureInPicture
        disableRemotePlayback
        controlsList="nodownload noremoteplayback noplaybackrate nofullscreen"
        aria-label={title}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setLength(v.duration);
          v.playbackRate = speed;
          const start = Math.min(startRef.current, Math.max(0, v.duration - 1));
          want.current = start > 0 ? { t: start, tries: 0 } : null;
          if (start > 0 && Math.abs(v.currentTime - start) > 0.3) v.currentTime = start;
          setTime(start);
          lastSaved.current = { t: start, at: Date.now() };
        }}
        onLoadedData={() => setShown(true)}
        onTimeUpdate={(e) => {
          if (!arrived(e.currentTarget)) return;
          if (!dragging.current) setTime(e.currentTarget.currentTime);
          if (Date.now() - lastSaved.current.at > 5000 && !e.currentTarget.paused) save("fetch");
        }}
        onPlay={() => {
          setPlaying(true);
          wake();
        }}
        onPause={() => {
          setPlaying(false);
          setIdle(false);
          save("fetch");
        }}
        onSeeked={(e) => {
          if (arrived(e.currentTarget)) save("fetch");
        }}
        onEnded={() => save("fetch")}
        onWaiting={() => setWaiting(true)}
        onPlaying={(e) => {
          setWaiting(false);
          arrived(e.currentTarget);
        }}
        onCanPlay={(e) => {
          setWaiting(false);
          arrived(e.currentTarget);
        }}
        onError={onFail}
      />

      {!shown && (
        <div className="player__cover" aria-hidden="true">
          <Globe night place={place} />
        </div>
      )}

      <button
        className="player__tap"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => {
          if (idle) wake();
          else toggle();
        }}
      />

      <Watermark email={email} kind="video" video={videoRef} camera={camera} onTamper={onTamper} className="player__wm" />

      {waiting && playing && <div className="player__spin" />}

      <div className="player__center" style={waiting && playing ? { visibility: "hidden" } : undefined}>
        <button aria-label="10 секунд артқа" onClick={() => seek(time - 10)}>
          <RotateCcw size={26} />
        </button>
        <button className="player__play" aria-label={playing ? "Тоқтату" : "Ойнату"} onClick={toggle}>
          {playing ? <Pause size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" style={{ marginLeft: 4 }} />}
        </button>
        <button aria-label="10 секунд алға" onClick={() => seek(time + 10)}>
          <RotateCw size={26} />
        </button>
      </div>

      <div className="player__bar">
        <div
          className="player__seek"
          role="slider"
          tabIndex={0}
          aria-label="Видео уақыты"
          aria-valuemin={0}
          aria-valuemax={Math.round(length)}
          aria-valuenow={Math.round(time)}
          aria-valuetext={formatTime(time)}
          {...slider}
        >
          <i style={{ width: `${percent}%` }} />
        </div>
        <div className="player__row">
          <span className="num" data-testid="player-time">
            {formatTime(time)} / {formatTime(length)}
          </span>
          <button onClick={nextSpeed} aria-label={`Жылдамдық: ${speed}`}>
            {String(speed).replace(".", ",")}×
          </button>
          <button onClick={() => (full === "none" ? void enterFull() : leaveFull())} aria-label={full === "none" ? "Толық экран" : "Толық экраннан шығу"}>
            {full === "none" ? <Maximize size={22} /> : <Minimize size={22} />}
          </button>
        </div>
      </div>

      {problem && (
        <div className="player__msg" role="alert">
          {problem === "load" && (
            <>
              <p>Видео ашылмады. Интернетті тексеріп, қайта көріңіз.</p>
              <button className="btn" onClick={retry}>
                Қайта ашу
              </button>
            </>
          )}
          {problem === "tamper" && <p>Бетке бөгде өзгеріс енгізілді. Видео белгі қалпына келгенде жалғасады.</p>}
          {problem === "access" && (
            <>
              <p>Бұл аккаунттың рұқсаты жабылған.</p>
              <button className="btn" onClick={() => location.reload()}>
                Бетті жаңарту
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
