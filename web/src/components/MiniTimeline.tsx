import { useMemo } from 'react';
import type { TimelineShape } from '../api';
import type { Experiment } from '../data/content';
import { byStartThenId, isDroppedIn, lineColors, timelineShape } from '../lib/lineage';

/**
 * A thumbnail of a project's subway map for its card on the Projects page.
 * Same rules as the full timeline (line colours, right-angle turns, dropped
 * ideas end in a bar, adopted branches rejoin dashed, ring stations), but
 * stations are spaced evenly in order rather than by date so it stays
 * legible at this size. Archived projects are drawn in grey.
 * Decorative: the card's text already says what is in the project.
 */

const W = 260;
const H = 64;
const STEP_MAX = 30;
const LANE = 13; // vertical gap between lanes
const R = 5; // corner radius

function dropInto(px: number, py: number, cx: number, cy: number) {
  const r = Math.min(R, Math.abs(cy - py) / 2, Math.max(1, cx - px));
  const dir = cy > py ? 1 : -1;
  return `M${px},${py} L${cx - r},${py} Q${cx},${py} ${cx},${py + dir * r} L${cx},${cy}`;
}

function turnThenRun(px: number, py: number, cx: number, cy: number) {
  const turn = px + Math.min(7, Math.max(2, (cx - px) / 2));
  const r = Math.min(R, Math.abs(cy - py) / 2, Math.max(1, turn - px), Math.max(1, cx - turn));
  const dir = cy > py ? 1 : -1;
  return (
    `M${px},${py} L${turn - r},${py} Q${turn},${py} ${turn},${py + dir * r} ` +
    `L${turn},${cy - dir * r} Q${turn},${cy} ${turn + r},${cy} L${cx},${cy}`
  );
}

function rejoin(cx: number, cy: number, mx: number, my: number) {
  if (mx <= cx) return `M${cx},${cy} L${mx},${my}`;
  const r = Math.min(R, Math.abs(cy - my) / 2, mx - cx);
  const dir = my < cy ? -1 : 1;
  return `M${cx},${cy} L${mx - r},${cy} Q${mx},${cy} ${mx},${cy + dir * r} L${mx},${my}`;
}

export function MiniTimeline({
  experiments,
  timeline,
  archived,
}: {
  experiments: Experiment[];
  timeline: TimelineShape | null;
  archived: boolean;
}) {
  const map = useMemo(() => {
    if (!experiments.length) return null;
    const shape = timelineShape(timeline, experiments);
    const colors = lineColors(shape, experiments);
    const sorted = [...experiments].sort(byStartThenId);

    // Lanes: the layout's own, with anything new below; deep lanes fold to ±2.
    let nextLane = Math.max(0, ...Object.values(shape.branches).map((b) => b.lane)) + 1;
    const laneOf = new Map<string, number>();
    for (const e of sorted) {
      const lane = shape.main.includes(e.id) ? 0 : (shape.branches[e.id]?.lane ?? nextLane++);
      laneOf.set(e.id, Math.max(-2, Math.min(2, lane)));
    }
    const up = -Math.min(0, ...laneOf.values());
    const down = Math.max(0, ...laneOf.values());
    const mid = H / 2 + ((up - down) * LANE) / 2;

    const step = sorted.length > 1 ? Math.min(STEP_MAX, (W - 40) / (sorted.length - 1)) : 0;
    const x0 = (W - step * (sorted.length - 1)) / 2;
    const pos = new Map(sorted.map((e, i) => [e.id, { x: x0 + i * step, y: mid + laneOf.get(e.id)! * LANE }]));

    const main = sorted.filter((e) => laneOf.get(e.id) === 0);
    const mainD = main.map((e, i) => `${i ? 'L' : 'M'}${pos.get(e.id)!.x},${mid}`).join(' ');

    const lines: { key: string; d: string; color: string; dashed?: boolean }[] = [];
    for (const e of sorted) {
      if (laneOf.get(e.id) === 0) continue;
      const parentId = e.follows && pos.has(e.follows) ? e.follows : (shape.main[0] ?? sorted[0].id);
      const p = pos.get(parentId)!;
      const c = pos.get(e.id)!;
      const dropsIn = c.y > p.y && laneOf.get(parentId) === 0;
      lines.push({ key: e.id, d: dropsIn ? dropInto(p.x, p.y, c.x, c.y) : turnThenRun(p.x, p.y, c.x, c.y), color: colors.get(e.id)! });
      const m = shape.branches[e.id]?.mergeInto;
      if (m && pos.has(m)) {
        const t = pos.get(m)!;
        lines.push({ key: `${e.id}-m`, d: rejoin(c.x, c.y, t.x, t.y), color: colors.get(e.id)!, dashed: true });
      }
    }

    const stations = sorted.map((e) => {
      const p = pos.get(e.id)!;
      const lane = laneOf.get(e.id)!;
      const parent = e.follows ? laneOf.get(e.follows) : 0;
      return {
        id: e.id,
        ...p,
        color: colors.get(e.id)!,
        dropped: isDroppedIn(shape, e),
        // A dropped idea's end bar lies across the line it ends.
        flat: lane > 0 && parent === 0,
        running: e.status === 'ongoing',
      };
    });
    return { mainD, lines, stations };
  }, [experiments, timeline]);

  const tint = (c: string) => (archived ? 'var(--color-archived)' : c);

  return (
    <svg
      className={`mini-map${archived ? ' is-archived' : ''}`}
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      height={H}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      {!map ? (
        // Nothing logged yet: a faint line waiting for its first station.
        <g className="mini-map__empty">
          <line x1={W / 2 - 54} x2={W / 2 + 54} y1={H / 2} y2={H / 2} strokeWidth={2.5} strokeDasharray="2 6" strokeLinecap="round" />
          <circle cx={W / 2 - 54} cy={H / 2} r={4} strokeWidth={2} />
        </g>
      ) : (
        <>
          {map.lines.map((l) => (
            <path
              key={l.key}
              d={l.d}
              fill="none"
              stroke={tint(l.color)}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={l.dashed ? '3 3' : undefined}
            />
          ))}
          {map.mainD && <path d={map.mainD} fill="none" stroke={tint('var(--color-accent)')} strokeWidth={3} strokeLinecap="round" />}
          {map.stations.map((s) =>
            s.dropped ? (
              <rect
                key={s.id}
                x={s.flat ? s.x - 4.5 : s.x - 1.5}
                y={s.flat ? s.y - 1.5 : s.y - 4.5}
                width={s.flat ? 9 : 3}
                height={s.flat ? 3 : 9}
                rx={1.5}
                fill={tint(s.color)}
              />
            ) : (
              <circle
                key={s.id}
                cx={s.x}
                cy={s.y}
                r={3.6}
                strokeWidth={2}
                stroke={tint(s.color)}
                fill={s.running ? tint(s.color) : 'var(--mini-map-bg)'}
              />
            ),
          )}
        </>
      )}
    </svg>
  );
}
