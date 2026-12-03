"use client";

import { useRef, useState } from "react";
import { setCameraZone } from "@/lib/admin/actions";
import type { Zone } from "@/lib/db/schema";
import { useAct } from "./useAct";

const PRESETS: { label: string; zone: Zone | null }[] = [
  { label: "Камера жоқ", zone: null },
  { label: "Оң жақ үсті", zone: { x: 0.72, y: 0, w: 0.28, h: 0.36 } },
  { label: "Сол жақ үсті", zone: { x: 0, y: 0, w: 0.28, h: 0.36 } },
  { label: "Оң жақ асты", zone: { x: 0.72, y: 0.64, w: 0.28, h: 0.36 } },
  { label: "Сол жақ асты", zone: { x: 0, y: 0.64, w: 0.28, h: 0.36 } },
];

// Дерекқор кілттердің ретін ауыстырып қайтарады, сондықтан әр өлшемді бөлек салыстырамыз.
const same = (a: Zone | null, b: Zone | null) => a?.x === b?.x && a?.y === b?.y && a?.w === b?.w && a?.h === b?.h;

/** Мұғалім камерасының кадрдағы орнын белгілеу: су белгісі оны айналып өтеді. */
export function CameraZone({
  materialId,
  versionId,
  initial,
  email,
  children,
}: {
  materialId: string;
  versionId: string;
  initial: Zone | null;
  email: string;
  /** Видеоның жанында тұратын мәлімет пен батырмалар. */
  children?: React.ReactNode;
}) {
  const { run } = useAct();
  const box = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [zone, setZone] = useState(initial);

  function save(z: Zone | null) {
    setZone(z);
    run(() => setCameraZone(versionId, z), "Камера орны сақталды");
  }
  function point(e: React.PointerEvent) {
    const r = box.current!.getBoundingClientRect();
    const c = (n: number) => Math.min(1, Math.max(0, n));
    return { x: c((e.clientX - r.left) / r.width), y: c((e.clientY - r.top) / r.height) };
  }
  function rect(a: { x: number; y: number }, b: { x: number; y: number }): Zone {
    const r = (n: number) => Math.round(n * 1000) / 1000;
    return { x: r(Math.min(a.x, b.x)), y: r(Math.min(a.y, b.y)), w: r(Math.abs(a.x - b.x)), h: r(Math.abs(a.y - b.y)) };
  }

  return (
    <div className="matgrid">
      <div
        ref={box}
        className="camera-edit"
        data-testid="camera-edit"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = point(e);
        }}
        onPointerMove={(e) => {
          if (start.current) setZone(rect(start.current, point(e)));
        }}
        onPointerUp={(e) => {
          if (!start.current) return;
          const z = rect(start.current, point(e));
          start.current = null;
          if (z.w > 0.04 && z.h > 0.04) save(z);
          else setZone(zone && zone.w > 0.04 && zone.h > 0.04 ? zone : initial);
        }}
      >
        <video src={`/api/media/video/${materialId}?v=${versionId}#t=3`} muted playsInline preload="metadata" />
        <div className="camera-edit__sub">Субтитр орны</div>
        {zone && (
          <div
            className="camera-edit__zone"
            style={{ left: `${zone.x * 100}%`, top: `${zone.y * 100}%`, width: `${zone.w * 100}%`, height: `${zone.h * 100}%` }}
          />
        )}
      </div>
      <div className="matgrid__side">
        {children}
        <div className="panel">
          <h2>Камераңыз кадрдың қай жерінде?</h2>
          <p className="muted">
            Оқушының Gmail белгісі ({email} сияқты) осы жерді және субтитрді жаппайды. Дайын орынды таңдаңыз немесе видеоның үстінен төртбұрыш сызыңыз.
          </p>
          <div className="flags">
            {PRESETS.map((p) => (
              <button key={p.label} type="button" className={`btn btn--small ${same(p.zone, zone) ? "btn--primary" : ""}`} aria-pressed={same(p.zone, zone)} onClick={() => save(p.zone)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
