import type { MetadataRoute } from "next";

/** Телефонның негізгі экранына қосылғанда сайт жеке қолданба болып ашылады. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Дүние жүзі тарихы",
    short_name: "ДЖТ",
    lang: "kk",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f1e8",
    theme_color: "#f4f1e8",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
