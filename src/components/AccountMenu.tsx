import Link from "next/link";
import type { Viewer } from "@/lib/auth/session";

export function AccountMenu({ viewer }: { viewer: Viewer }) {
  return (
    <details className="account">
      <summary aria-label="Аккаунт">{(viewer.name || viewer.email).slice(0, 1)}</summary>
      <div className="account__menu">
        <p className="account__email">{viewer.email}</p>
        {viewer.isAdmin && !viewer.preview && (
          <Link className="btn btn--small btn--block" href="/admin">
            Админ бөлімі
          </Link>
        )}
        <form action="/api/auth/shygu" method="post">
          <button className="btn btn--small btn--block">Шығу</button>
        </form>
      </div>
    </details>
  );
}
