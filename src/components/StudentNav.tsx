"use client";

import { FileCheck2, ListTree } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Тақырыптар", icon: ListTree, match: (p: string) => p === "/" || p.startsWith("/taqyryp") },
  { href: "/nusqalar", label: "ДЖТ нұсқалары", icon: FileCheck2, match: (p: string) => p.startsWith("/nusqalar") },
];

export function StudentNav({ kind }: { kind: "top" | "bottom" }) {
  const path = usePathname();
  return (
    <nav className={kind === "top" ? "topnav" : "tabbar"} aria-label="Негізгі мәзір">
      {TABS.map(({ href, label, icon: Icon, match }) => (
        <Link key={href} href={href} aria-current={match(path) ? "page" : undefined}>
          {kind === "bottom" && <Icon size={23} strokeWidth={1.9} />}
          {label}
        </Link>
      ))}
    </nav>
  );
}
