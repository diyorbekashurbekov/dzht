import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { startTest } from "@/lib/assess/actions";

export function TestIntro({ testId, title, count, note, back }: { testId: string; title: string; count: number; note: string; back: { href: string; label: string } }) {
  return (
    <main className="page">
      <Link className="backlink" href={back.href}>
        <ChevronLeft size={22} />
        {back.label}
      </Link>
      <header className="page-head">
        <h1>{title}</h1>
        {count > 0 ? (
          <>
            <p className="num">{count} сұрақ</p>
            <p>{note}</p>
            <form action={startTest.bind(null, testId)}>
              <button className="btn btn--primary">Бастау</button>
            </form>
          </>
        ) : (
          <p>Бұл тестте әлі сұрақ жоқ.</p>
        )}
      </header>
    </main>
  );
}
