/** ҰБТ жауап парағының өрнегі: бес қатар жауап, біреуі боялған. */
const MARKS = [2, 0, 3, 1, 4, 2, 1, 3, 0, 4, 1, 2, 3, 0];

export function AnswerSheet({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 440 252" aria-hidden="true">
      {MARKS.map((mark, x) =>
        [0, 1, 2, 3, 4].map((y) => (
          <circle key={`${x}-${y}`} cx={18 + x * 31} cy={18 + y * 48} r={10.5} data-on={y === mark} style={{ "--x": x } as React.CSSProperties} />
        )),
      )}
    </svg>
  );
}
