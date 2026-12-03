"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BACK } from "./Screen";

interface Props {
  back: { href: string; label: string };
  /** Бет жылжығанда ортада шығатын атау. */
  title?: string;
  /** Атау әрқашан көрініп тұрады. */
  fixed?: boolean;
  /** Қараңғы суреттің үстінде тұр. */
  over?: boolean;
  children?: React.ReactNode;
}

export function NavBar({ back, title, fixed = false, over = false, children }: Props) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const check = () => setOn(window.scrollY > 70);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  return (
    <header className="navbar" data-on={on || fixed} data-scrolled={on} data-over={over && !on}>
      <Link className="navbar__back" href={back.href} transitionTypes={BACK} aria-label={back.label}>
        <ChevronLeft size={25} strokeWidth={2.2} />
      </Link>
      <span className="navbar__title" aria-hidden="true">
        {title}
      </span>
      <span className="navbar__end">{children}</span>
    </header>
  );
}
