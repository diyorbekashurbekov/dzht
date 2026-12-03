import { describe, expect, it } from "vitest";
import { questionProblems } from "@/lib/assess/complete";
import { grade } from "@/lib/assess/grade";
import type { EditorQuestion } from "@/lib/assess/types";
import { emailKey } from "@/lib/email";
import { formatDate, formatTime, parseTime } from "@/lib/format";
import { containedFrame, overlaps, placeLabel, videoAvoidZones, type Rect } from "@/lib/watermark";

describe("email салыстыру", () => {
  it("Gmail нүктесін, үлкен әріпті, +белгіні ескермейді", () => {
    expect(emailKey(" A.Samat+kurs@Gmail.com ")).toBe("asamat@gmail.com");
    expect(emailKey("a.samat@googlemail.com")).toBe("asamat@gmail.com");
  });
  it("басқа доменде нүкте сақталады", () => {
    expect(emailKey("a.samat@nis.edu.kz")).toBe("a.samat@nis.edu.kz");
  });
});

describe("уақыт", () => {
  it("12:40 форматы", () => {
    expect(formatTime(760)).toBe("12:40");
    expect(formatTime(3725.9)).toBe("1:02:05");
    expect(formatTime(NaN)).toBe("0:00");
  });
  it("жазылған уақытты оқиды", () => {
    expect(parseTime("12:40")).toBe(760);
    expect(parseTime("1:02:05")).toBe(3725);
    expect(parseTime("")).toBeNull();
    expect(parseTime("12:75")).toBeNull();
    expect(parseTime("abc")).toBeNull();
  });
  it("күн Қазақстан уақытымен", () => {
    expect(formatDate(new Date("2026-12-02T19:30:00Z"), true)).toBe("3 желтоқсан, 00:30");
  });
});

describe("бағалау", () => {
  it("бір жауапты", () => {
    expect(grade("single", { correct: ["a"] }, { selected: ["a"] }).points).toBe(1);
    expect(grade("single", { correct: ["a"] }, { selected: ["b"] }).points).toBe(0);
    expect(grade("single", { correct: ["a"] }, null).points).toBe(0);
  });
  it("көп жауапты: ҰБТ ережесі", () => {
    const key = { correct: ["a", "b"] };
    expect(grade("multiple", key, { selected: ["a", "b"] })).toEqual({ isCorrect: true, points: 2, maxPoints: 2 });
    expect(grade("multiple", key, { selected: ["a"] }).points).toBe(1);
    expect(grade("multiple", key, { selected: ["a", "b", "c"] }).points).toBe(1);
    expect(grade("multiple", key, { selected: ["a", "c"] }).points).toBe(0);
    expect(grade("multiple", key, { selected: ["a", "b", "c", "d"] }).points).toBe(0);
  });
  it("сәйкестендіру", () => {
    const key = { pairs: { l1: "r1", l2: "r2" } };
    expect(grade("matching", key, { pairs: { l1: "r1", l2: "r2" } }).points).toBe(2);
    expect(grade("matching", key, { pairs: { l1: "r1", l2: "r3" } }).points).toBe(1);
    expect(grade("matching", key, { pairs: { l1: "r2", l2: "r1" } }).points).toBe(0);
  });
  it("кілт бос болса, балл берілмейді", () => {
    expect(grade("single", {}, { selected: [] }).points).toBe(0);
    expect(grade("matching", { pairs: {} }, { pairs: {} }).isCorrect).toBe(false);
  });
});

describe("кілттің толықтығы", () => {
  const base: EditorQuestion = {
    id: "q", type: "single", prompt: "Сұрақ", imageId: null,
    options: [{ id: "a", text: "1" }, { id: "b", text: "2" }],
    left: [], right: [], correct: ["a"], pairs: {}, explanation: "", lessonId: null, lessonSeconds: null,
  };
  it("толық сұрақ", () => expect(questionProblems(base)).toEqual([]));
  it("өшірілген нұсқаға сілтеген кілт есептелмейді", () => {
    expect(questionProblems({ ...base, correct: ["жоқ"] })).toEqual(["Дұрыс жауап белгіленбеген"]);
  });
  it("бір жауаптыда екі белгі болмайды", () => {
    expect(questionProblems({ ...base, correct: ["a", "b"] })).toEqual(["Бір ғана дұрыс жауап болуы керек"]);
  });
  it("сәйкестендірудегі бос жұп", () => {
    const q: EditorQuestion = {
      ...base, type: "matching", options: [], correct: [],
      left: [{ id: "l1", text: "а" }, { id: "l2", text: "б" }],
      right: [{ id: "r1", text: "1" }, { id: "r2", text: "2" }],
      pairs: { l1: "r1" },
    };
    expect(questionProblems(q)).toEqual(["1 жолдың сәйкесі белгіленбеген"]);
  });
});

describe("су белгісі", () => {
  const boxes: Rect[] = [
    { x: 0, y: 0, w: 390, h: 219 },
    { x: 0, y: 0, w: 844, h: 390 },
    { x: 0, y: 0, w: 1280, h: 720 },
  ];
  const cameras: (Rect | null)[] = [
    null,
    { x: 0.72, y: 0.02, w: 0.26, h: 0.3 },
    { x: 0.02, y: 0.5, w: 0.3, h: 0.48 },
    { x: 0, y: 0, w: 0.4, h: 1 },
  ];
  it("камера мен субтитрді ешқашан жаппайды, кадрдан шықпайды", () => {
    for (const box of boxes) {
      for (const cam of cameras) {
        const frame = containedFrame(box, 1920, 1080);
        const label = { w: Math.min(210, frame.w * 0.48), h: 24 };
        let previous: { x: number; y: number } | null = null;
        for (let i = 0; i < 300; i++) {
          const pos: { x: number; y: number } = placeLabel({ area: frame, label, avoid: videoAvoidZones(frame, cam), previous });
          const rect = { ...pos, ...label };
          for (const z of videoAvoidZones(frame, cam)) expect(overlaps(rect, z)).toBe(false);
          expect(pos.x).toBeGreaterThanOrEqual(frame.x);
          expect(pos.x + label.w).toBeLessThanOrEqual(frame.x + frame.w + 0.01);
          expect(pos.y).toBeGreaterThanOrEqual(frame.y);
          previous = pos;
        }
      }
    }
  });
  it("әр жолы орнын ауыстырады", () => {
    const area = { x: 0, y: 0, w: 390, h: 219 };
    const label = { w: 180, h: 22 };
    let prev = placeLabel({ area, label, avoid: [] });
    for (let i = 0; i < 100; i++) {
      const next = placeLabel({ area, label, avoid: [], previous: prev });
      expect(Math.hypot(next.x - prev.x, next.y - prev.y)).toBeGreaterThan(30);
      prev = next;
    }
  });
  it("бос орын қалмаса да белгі көрінеді", () => {
    const area = { x: 0, y: 0, w: 390, h: 219 };
    const pos = placeLabel({ area, label: { w: 180, h: 22 }, avoid: [area] });
    expect(pos.x).toBeGreaterThanOrEqual(0);
    expect(pos.y + 22).toBeLessThanOrEqual(219);
  });
});
