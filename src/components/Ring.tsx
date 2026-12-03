/** Прогресс сақинасы. value: 0–1. */
export function Ring({ value, size = 44, width = 4, className = "" }: { value: number; size?: number; width?: number; className?: string }) {
  const r = (size - width) / 2;
  return (
    <svg className={`ring ${className}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle className="ring__track" cx={size / 2} cy={size / 2} r={r} strokeWidth={width} fill="none" />
      {value > 0 && (
        <circle
          className="ring__fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={width}
          fill="none"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray="100 100"
          strokeDashoffset={100 - Math.min(1, value) * 100}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
    </svg>
  );
}
