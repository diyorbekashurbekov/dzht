"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/admin/actions";

type Toast = { text: string; bad: boolean; id: number };
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const show = useCallback((text: string, bad = false) => setToast({ text, bad, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.bad ? 7000 : 3200);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div key={toast.id} className="toast" data-bad={toast.bad} role={toast.bad ? "alert" : "status"}>
          {toast.text}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

/** Server action-ды орындап, қатесін көрсетеді, сәтті болса бетті жаңартады. */
export function useAct() {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = useCallback(
    <T,>(fn: () => Promise<ActionResult<T>>, done?: string, after?: (data: T | undefined) => void) => {
      start(async () => {
        try {
          const r = await fn();
          if (!r.ok) return toast(r.error, true);
          if (done) toast(done);
          router.refresh();
          after?.(r.data);
        } catch {
          toast("Интернет байланысы жоқ. Қайта басып көріңіз.", true);
        }
      });
    },
    [router, toast],
  );
  return { run, pending };
}
