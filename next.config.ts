import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Админ видеоны браузерден қоймаға тікелей жүктейді, сондықтан қойма мекенжайына рұқсат керек.
const originOf = (url: string | undefined) => {
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
};
const storageOrigin = originOf(process.env.S3_ENDPOINT);
// Видео Cloudflare қақпасынан келеді (бапталған болса).
const gateOrigin = originOf(process.env.VIDEO_GATE_URL);

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  `media-src 'self' blob: ${gateOrigin}`.trim(),
  "font-src 'self'",
  `connect-src 'self' ${storageOrigin}${isDev ? " ws:" : ""}`.trim(),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "object-src 'none'",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  reactStrictMode: true,
  serverExternalPackages: ["mammoth", "@xmldom/xmldom", "jszip", "sanitize-html"],
  // Миграция файлдары build кезінде керек; сервер кодына олар қосылмайды.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), picture-in-picture=(), display-capture=()" },
          ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
        ],
      },
    ];
  },
};

export default config;
