"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="page">
      <header className="page-head">
        <h1>Бет ашылмады</h1>
        <p>Интернет байланысын тексеріп, қайта көріңіз. Прогресіңіз сақталған.</p>
        <button className="btn btn--primary" onClick={reset}>
          Қайта ашу
        </button>
      </header>
    </main>
  );
}
