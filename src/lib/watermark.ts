/** Су белгісінің орнын таңдау. Барлық өлшем пиксельмен, бастауы — көрінетін аймақтың сол жақ үсті. */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function overlaps(a: Rect, b: Rect, gap = 0): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** object-fit: contain кезінде кадрдың өзі қай жерде тұрғаны (қара жолақтарсыз). */
export function containedFrame(box: Rect, videoW: number, videoH: number): Rect {
  if (!videoW || !videoH) return box;
  const scale = Math.min(box.w / videoW, box.h / videoH);
  const w = videoW * scale;
  const h = videoH * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Субтитр мен басқару батырмаларына қалдырылатын төменгі бөлік. */
export const SUBTITLE_SHARE = 0.24;

export function videoAvoidZones(frame: Rect, camera: Rect | null): Rect[] {
  const zones: Rect[] = [
    { x: frame.x, y: frame.y + frame.h * (1 - SUBTITLE_SHARE), w: frame.w, h: frame.h * SUBTITLE_SHARE },
  ];
  if (camera) {
    zones.push({
      x: frame.x + camera.x * frame.w,
      y: frame.y + camera.y * frame.h,
      w: camera.w * frame.w,
      h: camera.h * frame.h,
    });
  }
  return zones;
}

export interface PlaceOptions {
  area: Rect;
  label: { w: number; h: number };
  avoid: Rect[];
  previous?: { x: number; y: number } | null;
  random?: () => number;
}

/**
 * Рұқсат етілген орындардың ішінен алдыңғысынан алыс біреуін таңдайды.
 * Мұғалім камерасы тым үлкен болып, бос орын қалмаса, ең аз жабатын орын алынады:
 * белгі ешқашан жоғалып кетпейді.
 */
export function placeLabel({ area, label, avoid, previous, random = Math.random }: PlaceOptions): { x: number; y: number } {
  const pad = Math.min(12, area.w * 0.03);
  const maxX = Math.max(0, area.w - label.w - pad * 2);
  const maxY = Math.max(0, area.h - label.h - pad * 2);
  const cols = 9;
  const rows = 9;

  let best: { x: number; y: number; cost: number } | null = null;
  const free: { x: number; y: number }[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = area.x + pad + (maxX * c) / (cols - 1);
      const y = area.y + pad + (maxY * r) / (rows - 1);
      const rect = { x, y, w: label.w, h: label.h };
      const cost = avoid.reduce((sum, z) => {
        const hit = intersect(rect, z);
        return sum + (hit ? hit.w * hit.h : 0);
      }, 0);
      if (cost === 0) free.push({ x, y });
      if (!best || cost < best.cost) best = { x, y, cost };
    }
  }

  if (free.length === 0) return { x: best!.x, y: best!.y };
  if (!previous) return free[Math.floor(random() * free.length)]!;

  const ranked = free
    .map((p) => ({ p, d: Math.hypot(p.x - previous.x, p.y - previous.y) }))
    .sort((a, b) => b.d - a.d);
  const far = ranked.slice(0, Math.max(1, Math.ceil(ranked.length * 0.4)));
  return far[Math.floor(random() * far.length)]!.p;
}
