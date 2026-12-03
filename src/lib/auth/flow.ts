import "server-only";

export const FLOW_COOKIE = "dzht_flow";

/** Тек өз сайтымыздың ішіндегі мекенжай: бөгде сайтқа бағыттауға жол жоқ. */
export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || raw.startsWith("/api/")) return "/";
  return raw;
}
