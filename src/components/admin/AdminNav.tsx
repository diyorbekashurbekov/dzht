"use client";

import { FileCheck2, Globe2, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/admin", label: "Тақырыптар", icon: Globe2, match: (p: string) => p === "/admin" || p.startsWith("/admin/taqyryp") || p.startsWith("/admin/material") },
  { href: "/admin/nusqalar", label: "ДЖТ нұсқалары", icon: FileCheck2, match: (p: string) => p.startsWith("/admin/nusqalar") },
  { href: "/admin/oqushylar", label: "Оқушылар", icon: Users, match: (p: string) => p.startsWith("/admin/oqushylar") },
];

export function AdminNav({ kind, waiting }: { kind: "top" | "bottom"; waiting: number }) {
  const path = usePathname();
  const found = TABS.findIndex((t) => t.match(path));
  return (
    <nav
      className={kind === "top" ? "topnav" : "tabbar"}
      aria-label="Админ мәзірі"
      data-none={found === -1}
      style={{ "--at": Math.max(0, found), "--n": TABS.length } as React.CSSProperties}
    >
      {TABS.map(({ href, label, icon: Icon }, i) => {
        const badge = href === "/admin/oqushylar" && waiting > 0 && (
          <span className="tabbar__count num" aria-label={`${waiting} оқушы рұқсат күтіп тұр`}>
            {waiting}
          </span>
        );
        return (
          <Link key={href} href={href} aria-current={i === found ? "page" : undefined}>
            {kind === "bottom" && (
              <span className="tabbar__icon">
                <Icon size={24} strokeWidth={i === found ? 2.2 : 1.8} />
                {badge}
              </span>
            )}
            {label}
            {kind === "top" && badge}
          </Link>
        );
      })}
    </nav>
  );
}
