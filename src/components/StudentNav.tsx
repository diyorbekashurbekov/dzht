"use client";

import { FileCheck2, Globe2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Тақырыптар", icon: Globe2, match: (p: string) => p === "/" || p.startsWith("/taqyryp") || p.startsWith("/jabyq") },
  { href: "/nusqalar", label: "ДЖТ нұсқалары", icon: FileCheck2, match: (p: string) => p.startsWith("/nusqalar") },
];

export function StudentNav({ kind }: { kind: "top" | "bottom" }) {
  const path = usePathname();
  const at = Math.max(0, TABS.findIndex((t) => t.match(path)));
  return (
    <nav className={kind === "top" ? "topnav" : "tabbar"} aria-label="Негізгі мәзір" style={{ "--at": at, "--n": TABS.length } as React.CSSProperties}>
      {TABS.map(({ href, label, icon: Icon }, i) => (
        <Link key={href} href={href} aria-current={i === at ? "page" : undefined}>
          {kind === "bottom" && <Icon size={24} strokeWidth={i === at ? 2.2 : 1.8} />}
          {label}
        </Link>
      ))}
    </nav>
  );
}
