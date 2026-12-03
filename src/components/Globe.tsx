"use client";

import { useEffect, useRef } from "react";
import { GLOBE_PAD, painter } from "@/lib/globe/renderer";
import type { Place } from "@/lib/place";

interface Props {
  className?: string;
  /** Осы жерге бұрылып, алтын нүктемен көрсетеді. */
  place?: Place | null;
  /** Қараңғы фонда жиегі жарқырайды. */
  night?: boolean;
  /** Саусақпен айналдыруға болады. */
  drag?: boolean;
  /** Айналмай, бір-ақ рет салынады (тізімдегі кішкентай глобус). */
  still?: boolean;
  /** Орны белгісіз глобустың бастапқы бұрылысы. */
  lon?: number;
}

const SPIN = 5; // градус/секунд
const REST = 9.6; // секундтан кейін орнын тапқан глобус тоқтап, телефонның зарядын үнемдейді

export function Globe({ className = "", place, night = false, drag = false, still = false, lon = 40 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const plon = place?.lon ?? null;
  const plat = place?.lat ?? null;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let alive = true;
    let frame = 0;
    let stopAll = () => {};

    void painter().then((paint) => {
      if (!paint || !alive) return;
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const target = plon !== null && plat !== null ? { lon: plon, lat: Math.max(-35, Math.min(42, plat - 6)) } : null;
      const s = { lon: target ? (still || calm ? target.lon : target.lon - 95) : lon, lat: target ? (still || calm ? target.lat : 8) : 18, vx: 0, vy: 0 };
      let seen = true;
      let held = false;
      let touched = 0;
      let last = 0;
      const born = performance.now();
      // Құрылғыға бейімделу: баяу болса алдымен айқындығы азаяды, сосын қозғалыс тоқтайды
      let detail = 1;
      let frozen = false;
      let frames = -8; // алғашқы кадрлар шейдер дайындалғанша баяу, есепке кірмейді
      let spent = 0;

      const fit = () => {
        const size = Math.round(Math.min(el.clientWidth * Math.min(devicePixelRatio || 1, 2), 1100) * detail);
        if (size && el.width !== size) el.width = el.height = size;
      };
      const render = (now: number) => {
        const age = (now - born) / 1000;
        const power = target ? (still || calm || frozen ? 1 : Math.min(1, Math.max(0, (age - 1.1) / 0.5))) : 0;
        paint(el, {
          lon: s.lon,
          lat: s.lat,
          night,
          pin: target ? { lon: plon!, lat: plat!, power, phase: still || calm || frozen || age > REST ? 1 : (age % 2.4) / 2.4 } : null,
        });
        el.dataset.ready = "true";
      };

      const ro = new ResizeObserver(() => {
        fit();
        if (el.width) render(performance.now());
      });
      ro.observe(el);
      if (still || calm) {
        stopAll = () => ro.disconnect();
        return;
      }

      const tick = (now: number) => {
        frame = 0;
        if (last && ++frames > 0) {
          spent += now - last;
          if (frames === 14) {
            if (spent / frames > 42) {
              if (detail === 1) {
                detail = 0.55;
                fit();
              } else frozen = true;
            }
            frames = spent = 0;
          }
        }
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
        last = now;
        if (!held) {
          s.lon -= s.vx * dt;
          s.lat += s.vy * dt;
          const k = Math.exp(-dt * 2.2);
          s.vx *= k;
          s.vy *= k;
          const idle = now - touched > 1600;
          if (target) {
            // Серіппе сияқты: орнына жұмсақ келіп тоқтайды
            if (!touched || idle) {
              const ease = 1 - Math.exp(-dt * 2.6);
              let d = (target.lon - s.lon) % 360;
              if (d > 180) d -= 360;
              if (d < -180) d += 360;
              s.lon += d * ease;
              s.lat += (target.lat - s.lat) * ease;
            }
          } else if (idle) {
            s.lon -= SPIN * dt;
            s.lat += (18 - s.lat) * (1 - Math.exp(-dt * 0.8));
          }
        }
        s.lat = Math.max(-70, Math.min(70, s.lat));
        if (frozen && target && !held) {
          s.lon = target.lon;
          s.lat = target.lat;
        }
        render(now);
        if (frozen && !held) return;
        const settled = target && !held && now - touched > 4000 && now - born > REST * 1000;
        if (!settled) wake();
      };
      const wake = () => {
        if (!frame && seen && !document.hidden && alive) frame = requestAnimationFrame(tick);
      };
      const io = new IntersectionObserver(([e]) => {
        seen = e?.isIntersecting ?? true;
        last = 0;
        wake();
      });
      io.observe(el);
      const onShow = () => {
        last = 0;
        wake();
      };
      document.addEventListener("visibilitychange", onShow);

      let px = 0;
      let py = 0;
      let pt = 0;
      const down = (e: PointerEvent) => {
        held = true;
        last = 0;
        wake();
        px = e.clientX;
        py = e.clientY;
        pt = e.timeStamp;
        s.vx = s.vy = 0;
        el.setPointerCapture(e.pointerId);
      };
      const move = (e: PointerEvent) => {
        if (!held) return;
        // Саусақ астындағы жер саусаққа ілесіп жүреді
        const deg = 57.3 / (el.clientWidth / 2 / GLOBE_PAD);
        const dx = (e.clientX - px) * deg;
        const dy = (e.clientY - py) * deg;
        const dt = Math.max(0.008, (e.timeStamp - pt) / 1000);
        s.lon -= dx;
        s.lat += dy;
        s.vx = dx / dt;
        s.vy = dy / dt;
        px = e.clientX;
        py = e.clientY;
        pt = e.timeStamp;
        touched = performance.now();
      };
      const up = (e: PointerEvent) => {
        if (!held) return;
        held = false;
        if (e.timeStamp - pt > 80) s.vx = s.vy = 0;
        s.vx = Math.max(-420, Math.min(420, s.vx));
        s.vy = Math.max(-220, Math.min(220, s.vy));
        touched = performance.now();
      };
      if (drag) {
        el.addEventListener("pointerdown", down);
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
      }
      fit();
      wake();

      stopAll = () => {
        ro.disconnect();
        io.disconnect();
        document.removeEventListener("visibilitychange", onShow);
        el.removeEventListener("pointerdown", down);
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
      };
    });

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      stopAll();
    };
  }, [plon, plat, night, drag, still, lon]);

  return <canvas ref={ref} className={`globe ${className}`} data-drag={drag} aria-hidden="true" width={2} height={2} />;
}
