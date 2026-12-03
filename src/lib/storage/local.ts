import "server-only";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { PART_SIZE, type RangeResult, type Storage } from "./index";
import { webStream } from "./stream";

/** Тек өз компьютерде тексеруге арналған қойма. Vercel-де қосылмайды (env.ts қараңыз). */
export class LocalStorage implements Storage {
  constructor(private root: string) {}

  private file(key: string) {
    const full = path.resolve(/* turbopackIgnore: true */ this.root, key);
    const rel = path.relative(/* turbopackIgnore: true */ this.root, full);
    if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Файл жолы қате");
    return full;
  }

  private partsDir(multipartId: string) {
    if (!/^[0-9a-f-]{36}$/.test(multipartId)) throw new Error("Жүктеу нөмірі қате");
    return this.file(`.parts/${multipartId}`);
  }

  async size(key: string) {
    return (await stat(this.file(key))).size;
  }

  async getRange(key: string, start: number, end: number, total: number): Promise<RangeResult> {
    const node = createReadStream(this.file(key), { start, end });
    return { body: webStream(node), start, end, total };
  }

  async get(key: string) {
    return readFile(this.file(key));
  }

  async put(key: string, data: Buffer) {
    const f = this.file(key);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, data);
  }

  async remove(key: string) {
    await rm(this.file(key), { force: true });
  }

  // Бөліктер бірден бір файлға, өз орнына жазылады: 2 ГБ видеоны соңында қайта көшірудің керегі жоқ.
  async startMultipart() {
    const id = randomUUID();
    const dir = this.partsDir(id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "data"), "");
    return id;
  }

  async partUrl(_key: string, _multipartId: string, partNumber: number, uploadId: string) {
    return `/api/admin/uploads/${uploadId}/parts/${partNumber}`;
  }

  async writePart(multipartId: string, partNumber: number, body: ReadableStream<Uint8Array>) {
    const dir = this.partsDir(multipartId);
    const out = createWriteStream(path.join(dir, "data"), { flags: "r+", start: (partNumber - 1) * PART_SIZE });
    await pipeline(Readable.fromWeb(body as never), out);
    await writeFile(path.join(dir, `${partNumber}.ok`), String(out.bytesWritten));
  }

  async listParts(_key: string, multipartId: string) {
    const dir = this.partsDir(multipartId);
    const names = await readdir(dir).catch(() => null);
    if (!names) return null;
    const done = names.filter((n) => n.endsWith(".ok"));
    return Promise.all(done.map(async (n) => ({ n: parseInt(n, 10), size: Number(await readFile(path.join(dir, n), "utf8")) })));
  }

  async finishMultipart(key: string, multipartId: string) {
    const dir = this.partsDir(multipartId);
    const target = this.file(key);
    await mkdir(path.dirname(target), { recursive: true });
    await rename(path.join(dir, "data"), target);
    await rm(dir, { recursive: true, force: true });
  }

  async abortMultipart(_key: string, multipartId: string) {
    await rm(this.partsDir(multipartId), { recursive: true, force: true });
  }
}
