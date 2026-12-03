import "server-only";
import { emailKey } from "./email";

function required(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`${name} айнымалысы орнатылмаған. .env.example файлын қараңыз.`);
  return v;
}

export const env = {
  get appUrl() {
    return required("APP_URL").replace(/\/+$/, "");
  },
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get adminEmailKey() {
    return emailKey(required("ADMIN_EMAIL"));
  },
  get googleClientId() {
    return required("GOOGLE_CLIENT_ID");
  },
  get googleClientSecret() {
    return required("GOOGLE_CLIENT_SECRET");
  },
  get storageDriver(): "s3" | "local" {
    const d = process.env.STORAGE_DRIVER?.trim() || "s3";
    if (d === "local") {
      if (process.env.VERCEL) throw new Error("STORAGE_DRIVER=local тек өз компьютеріңізде жұмыс істейді.");
      return "local";
    }
    return "s3";
  },
  get localStorageDir() {
    return required("LOCAL_STORAGE_DIR");
  },
  get s3() {
    return {
      endpoint: required("S3_ENDPOINT"),
      region: process.env.S3_REGION?.trim() || "auto",
      bucket: required("S3_BUCKET"),
      accessKeyId: required("S3_ACCESS_KEY_ID"),
      secretAccessKey: required("S3_SECRET_ACCESS_KEY"),
    };
  },
  /** Видеоны Cloudflare-дан тікелей беретін қақпа (cloudflare/video-gate.js). Бапталмаса — null. */
  get videoGate(): { url: string; secret: string } | null {
    const url = process.env.VIDEO_GATE_URL?.trim().replace(/\/+$/, "");
    if (!url) return null;
    const secret = required("VIDEO_GATE_SECRET");
    if (secret.length < 32) throw new Error("VIDEO_GATE_SECRET кемінде 32 таңба болуы керек.");
    return { url, secret };
  },
  /**
   * Компьютерде тексеруге арналған жалған Google. Тек localhost-та қосылады;
   * Vercel-де бұл айнымалы бар болса да ескерілмейді.
   */
  get mockGoogleIssuer(): string | null {
    const url = process.env.MOCK_GOOGLE_ISSUER?.trim();
    if (!url || process.env.VERCEL) return null;
    const appHost = new URL(env.appUrl).hostname;
    const mockHost = new URL(url).hostname;
    const local = (h: string) => h === "localhost" || h === "127.0.0.1";
    return local(appHost) && local(mockHost) ? url.replace(/\/+$/, "") : null;
  },
  get isHttps() {
    return env.appUrl.startsWith("https://");
  },
};
