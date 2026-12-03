"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/admin", label: "Тақырыптар", match: (p: string) => p === "/admin" || p.startsWith("/admin/taqyryp") || p.startsWith("/admin/material") },
  { href: "/admin/nusqalar", label: "ДЖТ нұсқалары", match: (p: string) => p.startsWith("/admin/nusqalar") },
  { href: "/admin/oqushylar", label: "Оқушылар", match: (p: string) => p.startsWith("/admin/oqushylar") },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="admin__nav" aria-label="Админ мәзірі">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.match(path) ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
