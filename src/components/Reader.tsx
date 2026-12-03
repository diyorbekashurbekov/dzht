"use client";

import { ChevronLeft, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, positionKey, store, type SavedPosition } from "@/lib/client";
import { formatTime } from "@/lib/format";
import { Watermark } from "./Watermark";

interface Props {
  materialId: string;
  title: string;
  email: string;
  html: string;
  page: number;
  pageCount: number;
  track: boolean;
  /** Осы тақырыпта тоқтаған видео. */
  video: { id: string; saved: SavedPosition } | null;
  backHref: string;
  next: { href: string; label: string };
}

const STEPS = [1, 1.25, 1.5, 2, 2.5, 3];
const ZOOM_KEY = "dzht:zoom";
const MIN = 1;
const MAX = 3;

export function Reader({ materialId, title, email, html, page, pageCount, track, video, backHref, next }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<HTMLElement>(null);
  const [zoom, setZoom] = useState(1);
  const [tampered, setTampered] = useState(false);
  const [videoTime, setVideoTime] = useState(video?.saved.t ?? 0);
  const anchor = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);
  const zoomRef = useRef(1);

  useEffect(() => {
    const z = store.get<number>(ZOOM_KEY);
    if (z && z >= MIN && z <= MAX) {
      zoomRef.current = z;
      setZoom(z);
    }
  }, []);

  useEffect(() => {
    if (!video) return;
    const local = store.get<SavedPosition>(positionKey(video.id));
    if (local && local.at > video.saved.at) setVideoTime(local.t);
  }, [video]);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
    if (track) api("/api/progress/block", "POST", { materialId, page }).catch(() => {});
  }, [materialId, page, track]);

  /** Ұлғайтқанда саусақ астындағы жер орнында қалады. */
  const applyZoom = useCallback((to: number, at?: { x: number; y: number }) => {
    const el = scrollRef.current;
    const z = Math.min(MAX, Math.max(MIN, to));
    if (!el || z === zoomRef.current) return;
    const r = el.getBoundingClientRect();
    const px = at ? at.x - r.left : r.width / 2;
    const py = at ? at.y - r.top : r.height / 3;
    anchor.current = {
      x: px,
      y: py,
      fx: (el.scrollLeft + px) / el.scrollWidth,
      fy: (el.scrollTop + py) / el.scrollHeight,
    };
    zoomRef.current = z;
    setZoom(z);
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const a = anchor.current;
    if (!el || !a) return;
    el.scrollLeft = a.fx * el.scrollWidth - a.x;
    el.scrollTop = a.fy * el.scrollHeight - a.y;
    anchor.current = null;
  }, [zoom]);

  /* ── Екі саусақпен ұлғайту ── */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let start = 0;
    let base = 1;
    const dist = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const mid = (t: TouchList) => ({ x: (t[0]!.clientX + t[1]!.clientX) / 2, y: (t[0]!.clientY + t[1]!.clientY) / 2 });
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        start = dist(e.touches);
        base = zoomRef.current;
      }
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !start) return;
      e.preventDefault();
      applyZoom(Math.round(base * (dist(e.touches) / start) * 50) / 50, mid(e.touches));
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        if (start) store.set(ZOOM_KEY, zoomRef.current);
        start = 0;
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      applyZoom(zoomRef.current * (e.deltaY < 0 ? 1.08 : 1 / 1.08), { x: e.clientX, y: e.clientY });
    };
    const stop = (e: Event) => e.preventDefault();
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    el.addEventListener("wheel", onWheel, { passive: false });
    // Safari-дің бүкіл бетті ұлғайтуы: белгі экраннан шығып кетпеуі үшін тоқтатамыз.
    document.addEventListener("gesturestart", stop);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
      el.removeEventListener("wheel", onWheel);
      document.removeEventListener("gesturestart", stop);
    };
  }, [applyZoom]);

  function step(dir: 1 | -1) {
    const z = zoomRef.current;
    const to = dir === 1 ? STEPS.find((s) => s > z + 0.01) : [...STEPS].reverse().find((s) => s < z - 0.01);
    if (to) {
      applyZoom(to);
      store.set(ZOOM_KEY, to);
    }
  }

  const onTamper = useCallback((bad: boolean) => setTampered(bad), []);
  const pageHref = (n: number) => `/blok/${materialId}?bet=${n}`;
  const isLast = page >= pageCount;

  return (
    <div className="reader" style={{ "--z": zoom, "--read": page / pageCount } as React.CSSProperties}>
      <header className="reader__bar">
        <Link className="backlink" href={backHref}>
          <ChevronLeft size={22} strokeWidth={2.2} />
          <span className="num">{video ? (videoTime > 0 ? `Видеоға оралу · ${formatTime(videoTime)}` : "Видеоға оралу") : "Тақырыпқа оралу"}</span>
        </Link>
        <div className="zoomer" role="group" aria-label="Мәтін көлемі">
          <button className="icon-btn" onClick={() => step(-1)} disabled={zoom <= MIN} aria-label="Кішірейту">
            <Minus size={20} />
          </button>
          <output className="num" aria-label="Қазіргі көлем">
            {Math.round(zoom * 100)}%
          </output>
          <button className="icon-btn" onClick={() => step(1)} disabled={zoom >= MAX} aria-label="Ұлғайту">
            <Plus size={20} />
          </button>
        </div>
      </header>

      <div className="reader__scroll" ref={scrollRef} tabIndex={0} aria-label={title} onContextMenu={(e) => e.preventDefault()}>
        <div className="reader__sheet">
          {/* HTML серверде sanitize-html арқылы тазартылған (lib/docx/convert.ts). */}
          <article ref={docRef} className={tampered ? "doc blocked" : "doc"} dangerouslySetInnerHTML={{ __html: html }} onCopy={(e) => e.preventDefault()} />
        </div>
      </div>
      <Watermark email={email} kind="document" column={docRef} onTamper={onTamper} className="reader__wm" />

      <footer className="reader__foot">
        {page > 1 ? (
          <Link className="icon-btn" href={pageHref(page - 1)} aria-label="Алдыңғы бет" replace>
            <ChevronLeft size={24} />
          </Link>
        ) : (
          <span />
        )}
        <span className="num">
          {page} / {pageCount}
        </span>
        {isLast ? (
          <Link className="btn btn--primary" href={next.href}>
            {next.label}
          </Link>
        ) : (
          <Link className="btn btn--primary" href={pageHref(page + 1)} replace>
            Келесі бет
          </Link>
        )}
      </footer>
    </div>
  );
}
