// Қаріптер жобаның ішінде тұрады: build кезінде интернеттен ештеңе жүктелмейді.
// iPhone мен Mac-та Apple-дің өз қарпі (SF Pro) шығады, қалғанында — Inter.
import "@fontsource-variable/inter/opsz.css";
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
  // «Басты экранға қосу» басылса, iPhone-да қолданба сияқты толық экранда ашылады.
  appleWebApp: { capable: true, title: "Дүние тарихы", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f4f1e8",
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
