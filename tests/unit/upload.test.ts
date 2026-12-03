import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import gate, { readTicket } from "../../cloudflare/video-gate.js";
import { titleFromFile } from "@/lib/title";
import { isHevc } from "@/lib/upload";
import { videoTicketUrl } from "@/lib/video-gate";

const SECRET = "x".repeat(40);
const GB2 = 2 * 1024 ** 3;

describe("видео қақпасы", () => {
  beforeEach(() => {
    vi.stubEnv("VIDEO_GATE_URL", "https://video.example.workers.dev/");
    vi.stubEnv("VIDEO_GATE_SECRET", SECRET);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  const asked: unknown[] = [];
  const bucket = {
    VIDEO_GATE_SECRET: SECRET,
    VIDEOS: {
      get: async (key: string, o: unknown) => {
        asked.push([key, o]);
        return { body: "видео" };
      },
    },
  };
  const ticket = () => videoTicketUrl({ key: "video/a.mp4", size: GB2, type: "video/mp4" })!;
  const ask = (url: string, headers: Record<string, string> = {}) => gate.fetch(new Request(url, { headers: { "sec-fetch-dest": "video", ...headers } }), bucket);

  it("дұрыс сілтемемен 2 ГБ видеоның сұралған бөлігін береді", async () => {
    const r = await ask(ticket(), { range: "bytes=2147480000-" });
    expect(r.status).toBe(206);
    expect(r.headers.get("content-range")).toBe(`bytes 2147480000-${GB2 - 1}/${GB2}`);
    expect(asked.at(-1)).toEqual(["video/a.mp4", { range: { offset: 2147480000, length: GB2 - 2147480000 } }]);
  });
  it("Safari-дің екі байттық сұранысы мен соңынан сұрау", async () => {
    expect((await ask(ticket(), { range: "bytes=0-1" })).headers.get("content-length")).toBe("2");
    expect((await ask(ticket(), { range: "bytes=-500" })).headers.get("content-range")).toBe(`bytes ${GB2 - 500}-${GB2 - 1}/${GB2}`);
    expect((await ask(ticket(), { range: `bytes=${GB2}-` })).status).toBe(416);
  });
  it("сілтеме жеке бетте ашылмайды", async () => {
    expect((await ask(ticket(), { "sec-fetch-dest": "document" })).status).toBe(403);
    expect((await ask(ticket(), { accept: "text/html,*/*" })).status).toBe(403);
  });
  it("өзгертілген, бөтен қолды және мерзімі өткен сілтеме жабық", async () => {
    const url = ticket();
    const [body, sign] = url.split("/").pop()!.split(".") as [string, string];
    const other = Buffer.from(JSON.stringify({ key: "video/b.mp4", size: 5, type: "video/mp4", until: 9e9 })).toString("base64url");
    expect(await readTicket(`${other}.${sign}`, SECRET)).toBeNull();
    expect(await readTicket(`${body}.${sign}`, "y".repeat(40))).toBeNull();
    expect(await readTicket("", SECRET)).toBeNull();
    expect((await ask("https://video.example.workers.dev/")).status).toBe(403);
    vi.useFakeTimers({ now: Date.now() + 5 * 3600_000 });
    expect(await readTicket(`${body}.${sign}`, SECRET)).toBeNull();
  });
  it("бапталмаса, видео сайттың өзі арқылы беріледі; қысқа құпия қабылданбайды", () => {
    vi.stubEnv("VIDEO_GATE_SECRET", "qysqa");
    expect(() => ticket()).toThrow(/32/);
    vi.stubEnv("VIDEO_GATE_URL", "");
    expect(videoTicketUrl({ key: "a", size: 1, type: "video/mp4" })).toBeNull();
  });
});

describe("файл атауынан сабақ атауы", () => {
  it("мағыналы атауды қалдырады", () => {
    expect(titleFromFile("Ежелгі_Рим тарихы (1).mp4")).toBe("Ежелгі Рим тарихы");
    expect(titleFromFile("1-сабақ. Пуни соғыстары.mov")).toBe("1-сабақ. Пуни соғыстары");
    expect(titleFromFile("Видеосабақ Египет.mp4")).toBe("Видеосабақ Египет");
  });
  it("камера не бағдарлама қойған атауды қабылдамайды", () => {
    for (const n of ["VID_20261203_2108.mp4", "IMG_0042.MOV", "2026-12-03 21-08-15.mp4", "New Recording 5.m4v", "video (3).mp4", "GX010123.mp4", "final.mp4"]) {
      expect(titleFromFile(n), n).toBeNull();
    }
  });
});

describe("HEVC видеоны тану", () => {
  const box = (type: string, body: string, size = 8 + body.length) => {
    const b = Buffer.alloc(8 + body.length);
    b.writeUInt32BE(size, 0);
    b.write(type, 4, "latin1");
    b.write(body, 8, "latin1");
    return b;
  };
  it("moov бөлімі соңында тұрса да табады", async () => {
    const make = (codec: string) => new Blob([box("ftyp", "isom0000"), box("mdat", "hvc1".repeat(50)), box("moov", `....stsd${codec}....`)]);
    expect(await isHevc(make("hvc1"))).toBe(true);
    expect(await isHevc(make("avc1"))).toBe(false);
  });
  it("бүлінген файлда тұрып қалмайды", async () => {
    expect(await isHevc(new Blob([Buffer.alloc(64)]))).toBe(false);
    expect(await isHevc(new Blob(["abc"]))).toBe(false);
  });
});
