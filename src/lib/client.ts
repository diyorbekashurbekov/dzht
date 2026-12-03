export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Байланыс үзілсе status = 0. */
export async function api<T>(url: string, method: "GET" | "POST" | "PUT" = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "Интернет байланысы жоқ");
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, typeof data.error === "string" ? data.error : "Қате болды", data);
  return data as T;
}

/** Бет жабылып бара жатқанда да жететін сақтау. */
export function beacon(url: string, body: unknown): boolean {
  return navigator.sendBeacon?.(url, new Blob([JSON.stringify(body)], { type: "application/json" })) ?? false;
}

export const store = {
  get<T>(key: string, area: "session" | "local" = "session"): T | null {
    try {
      const raw = (area === "session" ? sessionStorage : localStorage).getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown, area: "session" | "local" = "session") {
    try {
      (area === "session" ? sessionStorage : localStorage).setItem(key, JSON.stringify(value));
    } catch {
      // жеке терезеде қойма толып кетуі мүмкін
    }
  },
  remove(key: string, area: "session" | "local" = "session") {
    try {
      (area === "session" ? sessionStorage : localStorage).removeItem(key);
    } catch {
      // ескерілмейді
    }
  },
};

export interface SavedPosition {
  t: number;
  at: number;
}
export const positionKey = (materialId: string) => `dzht:pos:${materialId}`;
