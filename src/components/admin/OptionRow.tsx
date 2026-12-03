"use client";

import { Check, Pencil, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Props {
  badge: string;
  text: string;
  on: boolean;
  active?: boolean;
  role: "radio" | "checkbox" | "button";
  pairText?: string | null;
  placeholder: string;
  onMark: () => void;
  onText: (text: string) => void;
  onRemove: (() => void) | null;
  /** Enter басылғанда келесі жол қосылады. */
  onEnter?: () => void;
  /** Бірнеше жол қойылса, әрқайсысы бөлек жауап болады. */
  onPasteLines?: (lines: string[]) => void;
  autoEdit?: boolean;
}

/**
 * Бүкіл жол — бір батырма: бір басқанда дұрыс деп белгіленеді.
 * Мәтінін өзгерту үшін қарындашты басады (бос жол бірден өзгерту күйінде ашылады).
 */
export function OptionRow({ badge, text, on, active, role, pairText, placeholder, onMark, onText, onRemove, onEnter, onPasteLines, autoEdit }: Props) {
  const [editing, setEditing] = useState(text.trim() === "");
  const area = useRef<HTMLTextAreaElement>(null);
  const focusNow = useRef(Boolean(autoEdit));

  useEffect(() => {
    if (editing && focusNow.current) {
      const el = area.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
      focusNow.current = false;
    }
  }, [editing]);

  return (
    <div className="opt" data-on={on} data-active={active} onClick={onMark}>
      <button
        type="button"
        className="opt__check"
        role={role === "button" ? undefined : role}
        aria-checked={role === "button" ? undefined : on}
        aria-pressed={role === "button" ? Boolean(active) : undefined}
        aria-label={`${badge}: ${text || placeholder}`}
        onClick={(e) => {
          e.stopPropagation();
          onMark();
        }}
      >
        <span>{on ? <Check size={18} strokeWidth={3} /> : badge}</span>
      </button>
      <div className="opt__main">
        {editing ? (
          <textarea
            ref={area}
            className="opt__text"
            rows={1}
            value={text}
            placeholder={placeholder}
            aria-label={`${badge} мәтіні`}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onText(e.target.value.replace(/\n/g, " "))}
            onBlur={() => text.trim() && setEditing(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (text.trim()) {
                  setEditing(false);
                  onEnter?.();
                }
              }
              if (e.key === "Escape" && text.trim()) setEditing(false);
            }}
            onPaste={(e) => {
              const lines = e.clipboardData
                .getData("text")
                .split(/\r?\n/)
                .map((l) => l.replace(/^\s*[A-HА-Еa-hа-е]\s*[).]\s*/, "").trim())
                .filter(Boolean);
              if (lines.length > 1 && onPasteLines) {
                e.preventDefault();
                onPasteLines(lines);
              }
            }}
          />
        ) : (
          <p className="opt__text">{text}</p>
        )}
        {pairText && <p className="opt__pair">{pairText}</p>}
      </div>
      <button
        type="button"
        className="opt__tool"
        aria-label={`Мәтінін өзгерту: ${text || badge}`}
        onClick={(e) => {
          e.stopPropagation();
          focusNow.current = true;
          setEditing(true);
        }}
      >
        <Pencil size={17} />
      </button>
      <button
        type="button"
        className="opt__tool opt__tool--del"
        aria-label={`Жолды өшіру: ${text || badge}`}
        disabled={!onRemove}
        onClick={(e) => {
          e.stopPropagation();
          onRemove?.();
        }}
      >
        <X size={18} />
      </button>
    </div>
  );
}
