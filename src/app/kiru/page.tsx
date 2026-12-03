import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Globe } from "@/components/Globe";
import { getViewer } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Кіру" };

const ERRORS: Record<string, string> = {
  "bas-tartyldy": "Google арқылы кіру тоқтатылды. Қайта басып көріңіз.",
  uaqyt: "Кіру уақыты өтіп кетті. Қайта басып көріңіз.",
  rastalmagan: "Google бұл мекенжайды растамаған. Расталған Gmail аккаунтымен кіріңіз.",
  google: "Google жауап бермеді. Бір минуттан кейін қайта көріңіз.",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ qate?: string }> }) {
  if (await getViewer()) redirect("/");
  const { qate } = await searchParams;
  const error = qate ? ERRORS[qate] : undefined;
  return (
    <main className="signin">
      <div className="signin__globe">
        <Globe drag lon={62} />
      </div>
      <div className="signin__panel">
        <h1>
          Дүние жүзі
          <br />
          тарихы
        </h1>
        <p>Видео сабақтар, блоктар және ДЖТ нұсқалары бір жерде.</p>
        {error && (
          <p className="note note--error" role="alert">
            {error}
          </p>
        )}
        <a className="btn btn--primary btn--large" href="/api/auth/google">
          <svg className="google-mark" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.2a5.3 5.3 0 0 1-2.3 3.4v2.9h3.7c2.2-2 3.4-5 3.4-8.5Z" />
            <path fill="#34A853" d="M12 23.5c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A11.5 11.5 0 0 0 12 23.5Z" />
            <path fill="#FBBC05" d="M5.6 14.2a6.9 6.9 0 0 1 0-4.4v-3H1.8a11.5 11.5 0 0 0 0 10.4l3.8-3Z" />
            <path fill="#EA4335" d="M12 5.1c1.7 0 3.2.6 4.4 1.7l3.3-3.3A11.5 11.5 0 0 0 1.8 6.8l3.8 3C6.5 7.1 9 5.1 12 5.1Z" />
          </svg>
          Google арқылы кіру
        </a>
      </div>
    </main>
  );
}
