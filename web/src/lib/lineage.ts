import type { TimelineShape } from '../api';
import type { Experiment } from '../data/content';

const isDropped = (e: Experiment) => e.decision?.kind === 'dropped' || e.status === 'archived';

/**
 * The timeline layout for a project. FlickerFree's shape is written out in
 * the brief and stored with the project; any other project gets one derived
 * from its lineage: start at the first root and follow the child that carries
 * the most work (dropped ideas never form the main line). Everything else is
 * a branch: dropped ideas above the main line, the rest below.
 */
export function timelineShape(explicit: TimelineShape | null, experiments: Experiment[]): TimelineShape {
  if (explicit) return explicit;
  if (!experiments.length) return { main: [], branches: {}, labels: {} };

  const ids = new Set(experiments.map((e) => e.id));
  const byStart = [...experiments].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  const children = new Map<string, Experiment[]>();
  for (const e of byStart) if (e.follows && ids.has(e.follows)) children.set(e.follows, [...(children.get(e.follows) ?? []), e]);

  const size = new Map<string, number>();
  const subtree = (e: Experiment): number => {
    if (size.has(e.id)) return size.get(e.id)!;
    const n = 1 + (children.get(e.id) ?? []).reduce((s, c) => s + subtree(c), 0);
    size.set(e.id, n);
    return n;
  };

  const roots = byStart.filter((e) => !e.follows || !ids.has(e.follows));
  const main: string[] = [];
  let cur: Experiment | undefined = roots.find((r) => !isDropped(r)) ?? roots[0];
  while (cur) {
    main.push(cur.id);
    const next: Experiment[] = (children.get(cur.id) ?? []).filter((c) => !isDropped(c));
    cur = next.sort((a, b) => subtree(b) - subtree(a) || a.start.localeCompare(b.start))[0];
  }

  const branches: TimelineShape['branches'] = {};
  let up = -1;
  let down = 1;
  for (const e of byStart) {
    if (main.includes(e.id)) continue;
    branches[e.id] = isDropped(e) ? { lane: up--, dropped: true } : { lane: down++ };
  }
  const labels: TimelineShape['labels'] = Object.fromEntries([
    ...main.map((id) => [id, 'below' as const]),
    ...Object.keys(branches).map((id) => [id, 'right' as const]),
  ]);
  return { main, branches, labels };
}

/* ------------------------------------------------------ line colours */

export const MAIN_COLOR = 'var(--color-accent)';
export const DROPPED_COLOR = 'var(--tl-dropped)';
const BRANCH_COLORS = ['var(--tl-branch-1)', 'var(--tl-branch-2)', 'var(--tl-branch-3)', 'var(--tl-branch-4)'];
const OTHER_COLOR = 'var(--tl-branch-other)';

/** Same-day experiments keep their creation order (Exp-01 before Exp-02). */
export const byStartThenId = (a: Experiment, b: Experiment) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id);

/** Dropped: marked so in the layout, or its decision says so. */
export const isDroppedIn = (shape: TimelineShape, e: Experiment) =>
  !!shape.branches[e.id]?.dropped || e.decision?.kind === 'dropped';

/**
 * The colour of each experiment's line, shared by the timeline and the
 * project cards: the main line is the accent, dropped ideas are grey, and
 * every other branch takes the next of four validated colours by start date
 * (then neutral, never a recycled hue). A branch keeps its colour as the
 * project grows, because colours are handed out in date order.
 */
export function lineColors(shape: TimelineShape, experiments: Experiment[]): Map<string, string> {
  const colors = new Map<string, string>();
  let next = 0;
  for (const e of [...experiments].sort(byStartThenId)) {
    colors.set(
      e.id,
      shape.main.includes(e.id) ? MAIN_COLOR : isDroppedIn(shape, e) ? DROPPED_COLOR : (BRANCH_COLORS[next++] ?? OTHER_COLOR),
    );
  }
  return colors;
}
