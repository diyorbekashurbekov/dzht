import "server-only";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { RangeResult, Storage } from "./index";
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

  async startMultipart() {
    const id = randomUUID();
    await mkdir(this.partsDir(id), { recursive: true });
    return id;
  }

  async partUrl(_key: string, _multipartId: string, partNumber: number, uploadId: string) {
    return `/api/admin/uploads/${uploadId}/parts/${partNumber}`;
  }

  async writePart(multipartId: string, partNumber: number, body: ReadableStream<Uint8Array>) {
    const f = path.join(this.partsDir(multipartId), String(partNumber).padStart(6, "0"));
    await pipeline(Readable.fromWeb(body as never), createWriteStream(f));
  }

  async finishMultipart(key: string, multipartId: string) {
    const dir = this.partsDir(multipartId);
    const target = this.file(key);
    await mkdir(path.dirname(target), { recursive: true });
    const out = createWriteStream(target);
    for (const name of (await readdir(dir)).sort()) {
      await pipeline(createReadStream(path.join(dir, name)), out, { end: false });
    }
    await new Promise<void>((resolve, reject) => {
      out.on("error", reject);
      out.end(() => resolve());
    });
    await rm(dir, { recursive: true, force: true });
  }

  async abortMultipart(_key: string, multipartId: string) {
    await rm(this.partsDir(multipartId), { recursive: true, force: true });
  }
}
