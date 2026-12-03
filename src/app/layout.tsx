// Қаріптер жобаның ішінде тұрады: build кезінде интернеттен ештеңе жүктелмейді.
import "@fontsource-variable/commissioner/wght.css";
import "@fontsource-variable/literata/wght.css";
import "@fontsource-variable/literata/wght-italic.css";
import type { Metadata, Viewport } from "next";
import { PreviewBar } from "@/components/PreviewBar";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Дүние жүзі тарихы", template: "%s | Дүние жүзі тарихы" },
  description: "Дүние жүзі тарихы курсы",
  robots: { index: false, follow: false },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f8f6f0",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="kk">
      <body>
        <PreviewBar />
        {children}
      </body>
    </html>
  );
}
