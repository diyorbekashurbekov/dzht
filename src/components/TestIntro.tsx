import { startTest } from "@/lib/assess/actions";
import { Globe } from "./Globe";
import { NavBar } from "./NavBar";
import { Screen } from "./Screen";

export function TestIntro({ testId, title, count, note, back }: { testId: string; title: string; count: number; note: string; back: { href: string; label: string } }) {
  return (
    <Screen>
      <main className="intro">
        <NavBar back={back} over />
        <Globe className="intro__globe" night lon={75} />
        <div className="intro__body">
          <h1>{title}</h1>
          {count > 0 ? (
            <>
              <p className="intro__count num">{count} сұрақ</p>
              <p>{note}</p>
              <form action={startTest.bind(null, testId)}>
                <button className="btn btn--light btn--large btn--block">Бастау</button>
              </form>
            </>
          ) : (
            <p>Бұл тестте әлі сұрақ жоқ.</p>
          )}
        </div>
      </main>
    </Screen>
  );
}
