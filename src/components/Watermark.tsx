"use client";

import { useEffect, useRef } from "react";
import { containedFrame, intersect, placeLabel, videoAvoidZones, type Rect } from "@/lib/watermark";

const MOVE_MS = 7000;

interface Props {
  email: string;
  kind: "video" | "document";
  /** Видеоның нақты өлшемі мен мұғалім камерасының орны. */
  video?: React.RefObject<HTMLVideoElement | null>;
  camera?: Rect | null;
  /** Құжатта: мәтін бағаны. Кең экранда белгі бос шетке емес, мәтіннің үстіне түседі. */
  column?: React.RefObject<HTMLElement | null>;
  /** Белгіні жасыру әрекеті байқалса шақырылады. */
  onTamper: (tampered: boolean) => void;
  className: string;
}

/**
 * Оқушының Gmail-і бар жылжымалы белгі.
 * Браузердің өз ұлғайтуында (pinch) да экранның көрініп тұрған бөлігінде қалады.
 */
export function Watermark({ email, kind, video, camera, column, onTamper, className }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tamperRef = useRef(onTamper);
  useEffect(() => {
    tamperRef.current = onTamper;
  });

  // Белгісі бар беттен сырғу қозғалысынсыз шығамыз: Safari осы жерде бетті жауып тастайды.
  // Қозғалыс функциясы болмаса, React бетті жай ғана ауыстырады.
  useEffect(() => {
    if (!("startViewTransition" in document)) return;
    const doc = document as unknown as { startViewTransition?: unknown };
    doc.startViewTransition = undefined;
    return () => {
      delete doc.startViewTransition;
    };
  }, []);

  const cx = camera?.x ?? -1;
  const cy = camera?.y ?? -1;
  const cw = camera?.w ?? 0;
  const ch = camera?.h ?? 0;

  useEffect(() => {
    const maybeWrap = wrapRef.current;
    if (!maybeWrap) return;
    const wrap: HTMLDivElement = maybeWrap;
    const cam: Rect | null = cw > 0 ? { x: cx, y: cy, w: cw, h: ch } : null;
    const count = kind === "video" ? 1 : 3;

    let host: HTMLElement;
    let labels: HTMLElement[] = [];
    const last: ({ x: number; y: number } | null)[] = Array.from({ length: count }, () => null);

    function build() {
      host?.remove();
      host = document.createElement("div");
      host.setAttribute("aria-hidden", "true");
      host.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;display:block;visibility:visible;opacity:1";
      // Жабық shadow DOM: беттің стилі мен кездейсоқ скрипттер ішіне кіре алмайды.
      const root = host.attachShadow({ mode: "closed" });
      labels = Array.from({ length: count }, () => {
        const el = document.createElement("span");
        el.textContent = email;
        el.style.cssText =
          kind === "video"
            ? "position:absolute;left:0;top:0;white-space:nowrap;font:600 16px/1.3 system-ui,sans-serif;letter-spacing:.01em;color:rgb(255 255 255/.66);-webkit-text-stroke:.7px rgb(0 0 0/.38);paint-order:stroke;text-shadow:0 0 5px rgb(0 0 0/.55);transition:opacity .5s;opacity:0"
            : "position:absolute;left:0;top:0;white-space:nowrap;font:700 19px/1.3 system-ui,sans-serif;letter-spacing:.02em;color:rgb(38 41 43/.25);transition:opacity .5s;opacity:0";
        root.append(el);
        return el;
      });
      wrap.append(host);
    }

    /** Белгі тұра алатын аймақ: қабаттың экранда көрініп тұрған бөлігі. */
    function visibleArea(): { area: Rect; scale: number } {
      const full: Rect = { x: 0, y: 0, w: wrap.clientWidth, h: wrap.clientHeight };
      const vv = window.visualViewport;
      const scale = vv?.scale ?? 1;
      const box = wrap.getBoundingClientRect();
      const turned = Math.abs(box.width - full.w) > 2; // 90° бұрылған толық экран
      if (!vv || turned) return { area: full, scale: 1 };
      const seen = intersect(
        { x: box.left, y: box.top, w: box.width, h: box.height },
        { x: vv.offsetLeft, y: vv.offsetTop, w: vv.width, h: vv.height },
      );
      if (!seen || seen.w < 60 || seen.h < 30) return { area: full, scale };
      return { area: { x: seen.x - box.left, y: seen.y - box.top, w: seen.w, h: seen.h }, scale };
    }

    function place(move: boolean) {
      const { area, scale } = visibleArea();
      if (area.w === 0 || area.h === 0) return;
      const v = video?.current;
      const full: Rect = { x: 0, y: 0, w: wrap.clientWidth, h: wrap.clientHeight };
      const frame = kind === "video" ? containedFrame(full, v?.videoWidth ?? 0, v?.videoHeight ?? 0) : full;
      let space = intersect(area, frame) ?? area;
      const col = column?.current?.getBoundingClientRect();
      if (col) {
        const left = col.left - wrap.getBoundingClientRect().left;
        space = intersect(space, { x: left, y: space.y, w: col.width, h: space.h }) ?? space;
      }
      const avoid = kind === "video" ? videoAvoidZones(frame, cam) : [];
      const rects: string[] = [];

      labels.forEach((el, i) => {
        // Құжатта экран үш белдеуге бөлінеді: қай жерін түсірсе де бір белгі кадрға ілінеді.
        const band: Rect =
          kind === "video" ? space : { x: space.x, y: space.y + (space.h * i) / count, w: space.w, h: space.h / count };
        const base = kind === "video" ? Math.min(32, Math.max(14.5, frame.w * 0.034)) : Math.min(24, Math.max(18, area.w * 0.022));
        el.style.fontSize = `${base / scale}px`;
        let w = el.offsetWidth;
        // Камера кадрдың жартысын алса, белгі қалған орынға сыятындай кішірейеді.
        const free = kind === "video" && cam ? Math.max(cam.x, 1 - cam.x - cam.w, cam.h > 0.6 ? 0 : 1) * frame.w : band.w;
        const limit = Math.min(band.w, free) * 0.94;
        if (w > limit) {
          el.style.fontSize = `${Math.max(10, (base * limit) / w) / scale}px`;
          w = el.offsetWidth;
        }
        const label = { w, h: el.offsetHeight };
        const prev = last[i] ?? null;
        const stays =
          !move &&
          prev &&
          prev.x >= band.x &&
          prev.y >= band.y &&
          prev.x + label.w <= band.x + band.w &&
          prev.y + label.h <= band.y + band.h &&
          avoid.every((z) => !intersect({ ...prev, ...label }, z));
        const pos = stays ? prev : placeLabel({ area: band, label, avoid, previous: prev });
        last[i] = pos;
        rects.push([pos.x, pos.y, label.w, label.h].map((n) => n.toFixed(1)).join(","));
        if (move && prev) {
          el.style.opacity = "0";
          setTimeout(() => {
            el.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
            el.style.opacity = "1";
          }, 420);
        } else {
          el.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
          el.style.opacity = "1";
        }
      });
      host.dataset.rects = rects.join(";");
    }

    function intact(): boolean {
      if (!host.isConnected || host.parentElement !== wrap || !wrap.isConnected) return false;
      for (const el of [host, wrap] as HTMLElement[]) {
        const s = getComputedStyle(el);
        if (s.display === "none" || s.visibility !== "visible" || Number(s.opacity) < 0.95 || s.filter !== "none") return false;
      }
      return host.clientWidth >= wrap.clientWidth - 1 && host.clientHeight >= wrap.clientHeight - 1;
    }

    build();
    place(false);

    let frameReq = 0;
    const soon = () => {
      cancelAnimationFrame(frameReq);
      frameReq = requestAnimationFrame(() => place(false));
    };
    const ro = new ResizeObserver(soon);
    ro.observe(wrap);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", soon);
    vv?.addEventListener("scroll", soon);
    window.addEventListener("scroll", soon, { passive: true });
    const v = video?.current;
    v?.addEventListener("loadedmetadata", soon);

    const mover = setInterval(() => place(true), MOVE_MS);
    let bad = false;
    const guard = setInterval(() => {
      if (intact()) {
        if (bad) tamperRef.current(false);
        bad = false;
        return;
      }
      build();
      place(false);
      bad = true;
      tamperRef.current(true);
    }, 1000);

    return () => {
      clearInterval(mover);
      clearInterval(guard);
      cancelAnimationFrame(frameReq);
      ro.disconnect();
      vv?.removeEventListener("resize", soon);
      vv?.removeEventListener("scroll", soon);
      window.removeEventListener("scroll", soon);
      v?.removeEventListener("loadedmetadata", soon);
      host.remove();
    };
  }, [email, kind, video, column, cx, cy, cw, ch]);

  return <div ref={wrapRef} className={className} data-wm={kind} />;
}
