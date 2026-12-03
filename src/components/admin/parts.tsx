"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

/* ── Ретін өзгертетін тізім: саусақпен, тышқанмен немесе пернетақтамен ── */

export function Sortable<T extends { id: string }>({
  items,
  label,
  onReorder,
  children,
}: {
  items: T[];
  label: (item: T) => string;
  onReorder: (ids: string[]) => void;
  children: (item: T) => React.ReactNode;
}) {
  const id = useId();
  const [order, setOrder] = useState(items.map((i) => i.id));
  const key = items.map((i) => i.id).join();
  useEffect(() => {
    setOrder(key ? key.split(",") : []);
  }, [key]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const byId = new Map(items.map((i) => [i.id, i]));
  const list = order.map((x) => byId.get(x)).filter((x) => x !== undefined);

  function end(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const next = arrayMove(order, order.indexOf(String(e.active.id)), order.indexOf(String(e.over.id)));
    setOrder(next);
    onReorder(next);
  }

  return (
    <DndContext id={id} sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
      <SortableContext items={list.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <div className="rows">
          {list.map((item) => (
            <SortableRow key={item.id} id={item.id} label={label(item)}>
              {children(item)}
            </SortableRow>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      className="admin-row admin-row--wrap"
      data-dragging={isDragging}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button ref={setActivatorNodeRef} className="grip" {...attributes} {...listeners} aria-label={`Орнын ауыстыру: ${label}`}>
        <GripVertical size={20} />
      </button>
      {children}
    </div>
  );
}

/* ── Жариялау ауыстырғышы ── */

export function PublishSwitch({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" className="switch" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}>
      <i aria-hidden="true" />
      {on ? "Жарияланған" : "Жасырын"}
    </button>
  );
}

/* ── Растау терезесі ── */

export function ConfirmButton({
  className = "btn btn--small",
  label,
  ariaLabel,
  title,
  body,
  confirm,
  keep = "Бас тарту",
  onConfirm,
  disabled,
}: {
  className?: string;
  label: React.ReactNode;
  ariaLabel?: string;
  title: string;
  body: string;
  confirm: string;
  /** Ештеңе өзгертпейтін батырма. */
  keep?: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} aria-label={ariaLabel} disabled={disabled} onClick={() => ref.current?.showModal()}>
        {label}
      </button>
      <dialog ref={ref} className="sheet">
        <h2>{title}</h2>
        <p>{body}</p>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            {keep}
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={() => {
              ref.current?.close();
              onConfirm();
            }}
          >
            {confirm}
          </button>
        </div>
      </dialog>
    </>
  );
}
