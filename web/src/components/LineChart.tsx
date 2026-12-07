import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

export interface ChartSeries {
  id: string;
  label: string;
  color: string; // a series token, e.g. var(--color-series-1)
  points: [number, number][]; // [step, value], sorted by step
  dashed?: boolean;
}

const M = { top: 10, right: 16, bottom: 26, left: 52 };

/* ------------------------------------------------------------ formatting */

export function formatStep(step: number) {
  if (step >= 1_000_000) return `${+(step / 1_000_000).toFixed(1)}M`;
  if (step >= 10_000) return `${+(step / 1000).toFixed(1)}K`;
  return step.toLocaleString('en-US');
}

export function formatValue(v: number, span = Math.abs(v)) {
  const a = Math.abs(v);
  if (a < 1e-12) return '0';
  if (a < 0.001) return v.toExponential(1).replace('e-', 'e−');
  if (!span) span = a; // a single point has no spread: size decimals by the value
  if (a >= 1000) return Math.round(v).toLocaleString('en-US');
  if (a >= 100 || span >= 50) return v.toFixed(0);
  if (a >= 10 || span >= 5) return v.toFixed(1);
  if (span >= 0.5) return v.toFixed(2);
  return v.toFixed(3);
}

/** Round tick positions (1 / 2 / 5 × 10^n). */
function niceTicks(min: number, max: number, count = 4) {
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const err = raw / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(+v.toPrecision(12));
  return { ticks, lo: start, hi: end, step };
}

function nearestIndex(points: [number, number][], step: number) {
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid][0] < step) lo = mid;
    else hi = mid;
  }
  return Math.abs(points[lo][0] - step) <= Math.abs(points[hi][0] - step) ? lo : hi;
}

/* ----------------------------------------------------------------- chart */

/**
 * Small-multiple line chart for one metric over training steps.
 * 2 px lines, hairline grid, an end dot on the primary series, and a
 * crosshair + tooltip that lists every series at the hovered step (also
 * driven by ←/→ when the chart has keyboard focus).
 */
export function LineChart({
  series,
  height = 168,
  label,
  zeroBaseline = false,
}: {
  series: ChartSeries[];
  height?: number;
  label: string;
  /** Start the y-axis at 0, for metrics where jitter shouldn't read as a trend. */
  zeroBaseline?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(400);
  const [hoverStep, setHoverStep] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const visible = series.filter((s) => s.points.length);
  const primary = visible[0];

  const geo = useMemo(() => {
    const all = visible.flatMap((s) => s.points);
    if (!all.length) return null;
    const maxStep = Math.max(...all.map((p) => p[0]));
    const values = all.map((p) => p[1]);
    const lo = zeroBaseline ? Math.min(0, ...values) : Math.min(...values);
    const y = niceTicks(lo, Math.max(...values));
    const xTicks = niceTicks(0, maxStep, Math.max(2, Math.min(5, Math.floor(width / 110)))).ticks.filter(
      (t) => t <= maxStep * 1.0001,
    );
    const innerW = width - M.left - M.right;
    const innerH = height - M.top - M.bottom;
    const sx = (step: number) => M.left + (step / (maxStep || 1)) * innerW;
    const sy = (v: number) => M.top + (1 - (v - y.lo) / (y.hi - y.lo || 1)) * innerH;
    const paths = visible.map((s) => ({
      s,
      d: s.points.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(''),
    }));
    return { maxStep, y, xTicks, sx, sy, paths, innerW, innerH, span: y.hi - y.lo };
  }, [visible, width, height, zeroBaseline]);

  if (!geo || !primary) return <div ref={wrapRef} className="chart chart--empty" style={{ height }} />;

  const hovered =
    hoverStep === null
      ? null
      : visible.map((s) => {
          const i = nearestIndex(s.points, hoverStep);
          return { s, point: s.points[i] };
        });
  const crossX = hovered ? geo.sx(hovered[0].point[0]) : 0;

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const step = ((e.clientX - rect.left) / rect.width) * geo.maxStep;
    const i = nearestIndex(primary.points, step);
    setHoverStep(primary.points[i][0]);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return setHoverStep(null);
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const pts = primary.points;
    let i = hoverStep === null ? pts.length - 1 : nearestIndex(pts, hoverStep);
    const jump = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft') i = Math.max(0, i - jump);
    if (e.key === 'ArrowRight') i = Math.min(pts.length - 1, i + jump);
    if (e.key === 'Home') i = 0;
    if (e.key === 'End') i = pts.length - 1;
    setHoverStep(pts[i][0]);
  };

  const last = primary.points[primary.points.length - 1];
  const tooltipLeft = crossX > width - 190 ? crossX - 12 : crossX + 12;
  const tooltipAlign = crossX > width - 190 ? 'translateX(-100%)' : 'none';

  return (
    <div
      ref={wrapRef}
      className="chart"
      tabIndex={0}
      role="img"
      aria-label={`${label}. ${primary.label}: ${formatValue(last[1], geo.span)} at step ${formatStep(last[0])}. Use the left and right arrow keys to read values.`}
      onKeyDown={onKey}
      onBlur={() => setHoverStep(null)}
    >
      <svg width={width} height={height} aria-hidden="true">
        {geo.y.ticks.map((t) => (
          <g key={`y${t}`}>
            <line x1={M.left} x2={width - M.right} y1={geo.sy(t)} y2={geo.sy(t)} className="chart__grid" />
            <text x={M.left - 8} y={geo.sy(t)} dy="0.32em" textAnchor="end" className="chart__tick">
              {formatValue(t, geo.span)}
            </text>
          </g>
        ))}
        {geo.xTicks.map((t) => (
          <text key={`x${t}`} x={geo.sx(t)} y={height - 6} textAnchor="middle" className="chart__tick">
            {formatStep(t)}
          </text>
        ))}
        {[...geo.paths].reverse().map(({ s, d }) => (
          <path
            key={s.id}
            d={d}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={s.dashed ? '5 4' : undefined}
          />
        ))}
        <circle cx={geo.sx(last[0])} cy={geo.sy(last[1])} r={4} fill={primary.color} className="chart__dot" />
        {hovered && (
          <>
            <line x1={crossX} x2={crossX} y1={M.top} y2={M.top + geo.innerH} className="chart__cross" />
            {hovered.map(({ s, point }) => (
              <circle key={s.id} cx={geo.sx(point[0])} cy={geo.sy(point[1])} r={4} fill={s.color} className="chart__dot" />
            ))}
          </>
        )}
        <rect
          x={M.left}
          y={M.top}
          width={geo.innerW}
          height={geo.innerH}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHoverStep(null)}
        />
      </svg>
      {hovered && (
        <div className="chart__tooltip" style={{ left: tooltipLeft, top: M.top, transform: tooltipAlign }}>
          <div className="chart__tooltip-head">Step {hovered[0].point[0].toLocaleString('en-US')}</div>
          {hovered.map(({ s, point }) => (
            <div key={s.id} className="chart__tooltip-row">
              <span className={`line-key${s.dashed ? ' line-key--dashed' : ''}`} style={{ ['--key' as string]: s.color }} />
              <strong>{formatValue(point[1], geo.span)}</strong>
              <span className="muted">
                {s.label}
                {point[0] !== hovered[0].point[0] && ` · step ${formatStep(point[0])}`}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
