import "server-only";
import { createHmac } from "node:crypto";
import { env } from "./env";

/** Сілтеме осынша уақыт жарайды: бір сабақты үзілістермен көріп шығуға жетеді. */
const HOURS = 4;

/**
 * Видеоны Cloudflare-дан тікелей көруге арналған қол қойылған сілтеме.
 * Қақпа бапталмаса — null, онда видео бұрынғыша сайттың өзі арқылы беріледі.
 * Шақырмас бұрын оқушының рұқсаты тексерілуі керек.
 */
export function videoTicketUrl(file: { key: string; size: number; type: string }): string | null {
  const gate = env.videoGate;
  if (!gate) return null;
  const body = Buffer.from(JSON.stringify({ ...file, until: Math.floor(Date.now() / 1000) + HOURS * 3600 })).toString("base64url");
  const sign = createHmac("sha256", gate.secret).update(body).digest("base64url");
  return `${gate.url}/${body}.${sign}`;
}
