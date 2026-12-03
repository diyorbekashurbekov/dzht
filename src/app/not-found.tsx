import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page">
      <header className="page-head">
        <h1>Бұл бет табылмады</h1>
        <p>Материал жасырылған немесе сілтеме қате жазылған.</p>
        <Link className="btn btn--primary" href="/">
          Тақырыптарға өту
        </Link>
      </header>
    </main>
  );
}
