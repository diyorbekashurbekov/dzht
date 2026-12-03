import { LogOut, Settings2 } from "lucide-react";
import Link from "next/link";
import type { Viewer } from "@/lib/auth/session";

export function AccountMenu({ viewer }: { viewer: Viewer }) {
  return (
    <details className="account">
      <summary aria-label="Аккаунт">{(viewer.name || viewer.email).slice(0, 1)}</summary>
      <div className="account__menu">
        <p className="account__email">{viewer.email}</p>
        {viewer.isAdmin && !viewer.preview && (
          <Link className="account__row" href="/admin">
            Админ бөлімі
            <Settings2 size={20} />
          </Link>
        )}
        <form action="/api/auth/shygu" method="post">
          <button className="account__row account__row--out">
            Шығу
            <LogOut size={20} />
          </button>
        </form>
      </div>
    </details>
  );
}
