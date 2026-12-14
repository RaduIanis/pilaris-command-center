export function Sparkline({
  values,
  width = 104,
  height = 30,
}: {
  values: number[];
  width?: number;
  height?: number;
}) {
  const points = values.length > 1 ? values : [0, ...values];
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const span = max - min || 1;
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const pad = 3;

  const coords = points.map((value, index) => {
    const x = index * step;
    const y = height - pad - ((value - min) / span) * (height - pad * 2);
    return { x, y };
  });

  const path = coords
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(" ");
  const last = coords[coords.length - 1];

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="overflow-visible">
      <line x1="0" y1={height - 0.5} x2={width} y2={height - 0.5} stroke="#22222a" strokeWidth="1" />
      <path d={path} fill="none" stroke="#d6ff4f" strokeOpacity="0.85" strokeWidth="1.5" strokeLinecap="round" />
      {last ? <circle cx={last.x} cy={last.y} r="2" fill="#d6ff4f" /> : null}
    </svg>
  );
}
