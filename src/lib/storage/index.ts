import "server-only";
import { env } from "../env";
import { LocalStorage } from "./local";
import { S3Storage } from "./s3";

export interface RangeResult {
  body: ReadableStream<Uint8Array>;
  start: number;
  end: number;
  total: number;
}

export interface StoredPart {
  n: number;
  size: number;
}

/** Жабық файл қоймасы. Оқушыға қойманың сілтемесі ешқашан берілмейді. */
export interface Storage {
  size(key: string): Promise<number>;
  getRange(key: string, start: number, end: number, total: number, signal?: AbortSignal): Promise<RangeResult>;
  get(key: string): Promise<Buffer>;
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
  startMultipart(key: string, contentType: string): Promise<string>;
  /** Бір бөлікті жүктеуге арналған уақытша мекенжай (тек админ браузеріне). */
  partUrl(key: string, multipartId: string, partNumber: number, uploadId: string): Promise<string>;
  /** Қоймаға толық жеткен бөліктер. Үзілген жүктеу осы жерден жалғасады. Жүктеу табылмаса — null. */
  listParts(key: string, multipartId: string): Promise<StoredPart[] | null>;
  finishMultipart(key: string, multipartId: string): Promise<void>;
  abortMultipart(key: string, multipartId: string): Promise<void>;
}

let instance: Storage | null = null;

export function storage(): Storage {
  instance ??= env.storageDriver === "local" ? new LocalStorage(env.localStorageDir) : new S3Storage(env.s3);
  return instance;
}

/** S3 ережесі: соңғысынан басқа бөліктер кемінде 5 МБ. */
export const PART_SIZE = 8 * 1024 * 1024;
