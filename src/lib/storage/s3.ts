import "server-only";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Readable } from "node:stream";
import type { RangeResult, Storage } from "./index";
import { webStream } from "./stream";

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export class S3Storage implements Storage {
  private client: S3Client;
  private bucket: string;

  constructor(c: S3Config) {
    this.bucket = c.bucket;
    this.client = new S3Client({
      endpoint: c.endpoint,
      region: c.region,
      forcePathStyle: true,
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
      // R2 және Supabase жаңа CRC32 тексерісін толық қолдамайды.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }

  async size(key: string) {
    const r = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
    return r.ContentLength ?? 0;
  }

  async getRange(key: string, start: number, end: number, total: number, signal?: AbortSignal): Promise<RangeResult> {
    const r = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=${start}-${end}` }),
      { abortSignal: signal },
    );
    return { body: webStream(r.Body as Readable), start, end, total };
  }

  async get(key: string) {
    const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }

  async put(key: string, data: Buffer, contentType: string) {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType }),
    );
  }

  async remove(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async startMultipart(key: string, contentType: string) {
    const r = await this.client.send(
      new CreateMultipartUploadCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
    );
    if (!r.UploadId) throw new Error("Қойма жүктеуді бастай алмады");
    return r.UploadId;
  }

  async partUrl(key: string, multipartId: string, partNumber: number) {
    return getSignedUrl(
      this.client,
      new UploadPartCommand({ Bucket: this.bucket, Key: key, UploadId: multipartId, PartNumber: partNumber }),
      { expiresIn: 3600 },
    );
  }

  private async parts(key: string, multipartId: string) {
    const parts: { ETag: string; PartNumber: number; Size: number }[] = [];
    let marker: string | undefined;
    do {
      const r = await this.client.send(
        new ListPartsCommand({ Bucket: this.bucket, Key: key, UploadId: multipartId, PartNumberMarker: marker }),
      );
      for (const p of r.Parts ?? []) parts.push({ ETag: p.ETag!, PartNumber: p.PartNumber!, Size: p.Size ?? 0 });
      marker = r.IsTruncated ? r.NextPartNumberMarker : undefined;
    } while (marker);
    return parts.sort((a, b) => a.PartNumber - b.PartNumber);
  }

  async listParts(key: string, multipartId: string) {
    try {
      return (await this.parts(key, multipartId)).map((p) => ({ n: p.PartNumber, size: p.Size }));
    } catch (e) {
      // Қойма аяқталмаған жүктеуді бір аптадан кейін өзі өшіреді.
      if ((e as { name?: string }).name === "NoSuchUpload") return null;
      throw e;
    }
  }

  async finishMultipart(key: string, multipartId: string) {
    // Бөліктер тізімін браузерден емес, қойманың өзінен аламыз.
    const parts = (await this.parts(key, multipartId)).map(({ ETag, PartNumber }) => ({ ETag, PartNumber }));
    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: multipartId,
        MultipartUpload: { Parts: parts },
      }),
    );
  }

  async abortMultipart(key: string, multipartId: string) {
    await this.client.send(new AbortMultipartUploadCommand({ Bucket: this.bucket, Key: key, UploadId: multipartId }));
  }
}
