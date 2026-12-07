import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from '../lib/router';
import { FileText, Plus } from 'lucide-react';
import type { Experiment } from '../data/content';
import { daysBetween, fmtDate, fmtRange } from '../lib/format';
import { isLive, useLookups, useStore } from '../store';
import { byStartThenId, isDroppedIn, lineColors, MAIN_COLOR, timelineShape } from '../lib/lineage';

/**
 * Project timeline drawn as a subway map (Version C).
 *
 *   - The main line is the accent colour. Every other branch has its own
 *     colour (four validated slots, then neutral); dropped ideas are grey.
 *   - Lines turn at right angles with rounded corners. A branch below the
 *     main line peels off at its own date and drops into its station; a
 *     dropped idea rises next to its parent and runs out to an end-of-line bar.
 *   - A branch adopted into the main line rejoins it with a dashed line.
 *   - Stations are rings: hollow = done, filled core = running, ping = a run
 *     is logging right now, red ring = the run crashed.
 *   - Hover or focus a station: its lineage lights up, a pulse runs along it
 *     from parent to child, and a "+" offers a follow-up.
 */

type Place = 'below' | 'above' | 'right';

const PAD_L = 28;
const PAD_R = 136;
const AXIS_GAP = 56;
const MIN_TICK_GAP = 46;
const MIN_NODE_GAP = 28;
const R = 10; // corner radius of a turn

/** Main line y: room for the dropped-idea lanes above it (FlickerFree's
 *  hand-made layout also uses that room for "above" labels). */
const mainYFor = (lanesAbove: number, handMade: boolean) => 72 + (handMade ? Math.max(2, lanesAbove) : lanesAbove) * 72;

function laneY(lane: number, mainY: number) {
  if (lane < 0) return mainY + lane * 72;
  if (lane === 0) return mainY;
  // 104: a lane-1 label (top at y - 24) clears a four-line label under the main line.
  return mainY + 104 + (lane - 1) * 84;
}

interface Node {
  exp: Experiment;
  x: number;
  y: number;
  lane: number;
  dropped: boolean;
  place: Place;
  color: string;
  /** The line arrives from above (so a dropped idea's end bar lies flat). */
  endsVertical?: boolean;
}

interface Seg {
  d: string;
  len: number;
  color: string;
}

/** Below the main line: run along the parent's line, turn down at the child's date, drop into the station. */
function dropInto(px: number, py: number, cx: number, cy: number): Seg['d'] {
  const r = Math.min(R, Math.abs(cy - py) / 2, Math.max(2, cx - px));
  const dir = cy > py ? 1 : -1;
  return `M${px},${py} L${cx - r},${py} Q${cx},${py} ${cx},${py + dir * r} L${cx},${cy}`;
}

/** Above the main line: rise just after the parent, then run out to the child's date. */
function riseThenRun(px: number, py: number, cx: number, cy: number): Seg['d'] {
  const turn = px + Math.min(18, Math.max(4, (cx - px) / 2));
  const r = Math.min(R, Math.abs(cy - py) / 2, Math.max(2, turn - px), Math.max(2, cx - turn));
  const dir = cy > py ? 1 : -1;
  return (
    `M${px},${py} L${turn - r},${py} Q${turn},${py} ${turn},${py + dir * r} ` +
    `L${turn},${cy - dir * r} Q${turn},${cy} ${turn + r},${cy} L${cx},${cy}`
  );
}

/** Adopted into the main line: run on from the station, turn back up into the target. */
function rejoin(cx: number, cy: number, mx: number, my: number): string {
  if (mx <= cx) return `M${cx},${cy} L${mx},${my}`;
  const r = Math.min(R, Math.abs(cy - my) / 2, mx - cx);
  const dir = my < cy ? -1 : 1;
  return `M${cx},${cy} L${mx - r},${cy} Q${mx},${cy} ${mx},${cy + dir * r} L${mx},${my}`;
}

export function TimelineGraph({
  experiments,
  hovered,
  onHover,
  spotlight = null,
}: {
  experiments: Experiment[];
  hovered: string | null;
  onHover: (id: string | null) => void;
  /** Experiments to keep lit while the rest steps back (e.g. a hovered meeting's). */
  spotlight?: string[] | null;
}) {
  const navigate = useNavigate();
  const { personById } = useLookups();
  const { now, project, readOnly } = useStore();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);

  // Measure the scroll container, not the canvas (the canvas may be wider).
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(680, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { nodes, height, ticks, mainPath, lines, axisY, canvasW, route } = useMemo(() => {
    const byId = new Map(experiments.map((e) => [e.id, e]));
    const dates = experiments.map((e) => e.start).sort();
    const min = dates[0];
    const max = dates[dates.length - 1];
    const span = Math.max(1, daysBetween(min, max));
    const x = (iso: string) => PAD_L + (daysBetween(min, iso) / span) * (width - PAD_L - PAD_R);

    const shape = timelineShape(project.timeline, experiments);
    const BRANCHES = shape.branches;
    const MAIN_LINE = shape.main;
    const LABEL_PLACE = shape.labels ?? {};
    const MAIN_Y = mainYFor(-Math.min(0, ...Object.values(BRANCHES).map((b) => b.lane)), !!project.timeline);
    // Assign lanes: known shape first, anything new gets its own lane below.
    let nextLane = Math.max(0, ...Object.values(BRANCHES).map((b) => b.lane)) + 1;
    // Colour follows the branch (assigned by start date, never re-ranked).
    const colors = lineColors(shape, experiments);
    const nodes: Node[] = [...experiments]
      .sort(byStartThenId)
      .map((exp) => {
        const known = BRANCHES[exp.id];
        const lane = MAIN_LINE.includes(exp.id) ? 0 : known ? known.lane : nextLane++;
        const dropped = isDroppedIn(shape, exp);
        const color = colors.get(exp.id)!;
        return {
          exp,
          x: x(exp.start),
          y: laneY(lane, MAIN_Y),
          lane,
          dropped,
          place: LABEL_PLACE[exp.id] ?? 'right',
          color,
        };
      });
    // Points never sit on top of each other: keep a minimum gap, and on an
    // automatically laid-out main line leave room for each label. (FlickerFree's
    // hand-made shape already spaces its labels.)
    const minMainGap = project.timeline ? 0 : 124;
    let lastX = -Infinity;
    let lastMainX = -Infinity;
    const placed = new Map<string, Node>();
    for (const n of nodes) {
      n.x = Math.max(n.x, lastX + MIN_NODE_GAP);
      if (n.lane === 0) n.x = Math.max(n.x, lastMainX + minMainGap);
      // A branch drops into its station at its own x: keep that drop clear of
      // the parent's label when the label hangs below the main line.
      const p = n.exp.follows ? placed.get(n.exp.follows) : undefined;
      if (n.lane > 0 && p && p.lane === 0 && p.place === 'below') n.x = Math.max(n.x, p.x + 116);
      placed.set(n.exp.id, n);
      lastX = n.x;
      if (n.lane === 0) lastMainX = n.x;
    }
    const canvasW = Math.max(width, lastX + PAD_R);
    const nodeById = new Map(nodes.map((n) => [n.exp.id, n]));

    const main = nodes.filter((n) => n.lane === 0);
    const mainPath = main.map((n, i) => `${i ? 'L' : 'M'}${n.x},${n.y}`).join(' ');
    // The main line again, one segment per pair of neighbours, so a lineage
    // can light up exactly the stretch it runs along.
    const mainSegs: Seg[] = main.slice(1).map((n, i) => ({
      d: `M${main[i].x},${main[i].y} L${n.x},${n.y}`,
      len: Math.hypot(n.x - main[i].x, n.y - main[i].y),
      color: MAIN_COLOR,
    }));

    /** Every line except the main line, in drawing order. */
    const lines: { key: string; d: string; color: string; dashed?: boolean; delay: number; ends: string[] }[] = [];
    /** How each experiment is reached from its parent: the segments, parent first. */
    const route = new Map<string, Seg[]>();
    nodes
      .filter((n) => n.lane !== 0)
      .forEach((n) => {
        const parentId = n.exp.follows && byId.has(n.exp.follows) ? n.exp.follows : (MAIN_LINE[0] ?? nodes[0].exp.id);
        const p = nodeById.get(parentId)!;
        // Off the main line and below it: run along, drop in at the child's date (ends vertical).
        // Above it, or off another branch: turn right at the parent, then run out (ends horizontal),
        // which keeps the line clear of a branch station's label on its right.
        const dropsIn = n.y > p.y && p.lane === 0;
        n.endsVertical = dropsIn;
        const d = dropsIn ? dropInto(p.x, p.y, n.x, n.y) : riseThenRun(p.x, p.y, n.x, n.y);
        const delay = 250 + (p.x / canvasW) * 500;
        lines.push({ key: `${n.exp.id}-out`, d, color: n.color, delay, ends: [p.exp.id, n.exp.id] });
        route.set(n.exp.id, [{ d, len: Math.abs(n.x - p.x) + Math.abs(n.y - p.y), color: n.color }]);
        const merge = BRANCHES[n.exp.id]?.mergeInto;
        const m = merge ? nodeById.get(merge) : undefined;
        if (m)
          lines.push({
            key: `${n.exp.id}-merge`,
            d: rejoin(n.x, n.y, m.x, m.y),
            color: n.color,
            dashed: true,
            delay: delay + 250,
            ends: [n.exp.id, m.exp.id],
          });
      });

    // A main-line experiment is reached along the main line from its parent.
    main.forEach((n, i) => {
      const pi = main.findIndex((m) => m.exp.id === n.exp.follows);
      if (pi >= 0 && pi < i) route.set(n.exp.id, mainSegs.slice(pi, i));
    });

    const maxLane = Math.max(0, ...nodes.map((n) => n.lane));
    const axisY = laneY(maxLane, MAIN_Y) + AXIS_GAP + (maxLane > 0 ? 24 : 40);
    const height = axisY + 28;

    // One tick per date, at its first point (points may be nudged apart).
    const ticks: { x: number; label: string }[] = [];
    [...new Set(dates)].forEach((iso) => {
      const tx = nodes.find((n) => n.exp.start === iso)?.x ?? x(iso);
      if (!ticks.length || tx - ticks[ticks.length - 1].x >= MIN_TICK_GAP) ticks.push({ x: tx, label: fmtDate(iso) });
    });

    return { nodes, height, ticks, mainPath, lines, axisY, canvasW, route };
  }, [experiments, width, project.timeline]);

  const hoveredNode = nodes.find((n) => n.exp.id === hovered);

  /**
   * Lineage trace: from the first experiment down to the hovered one. Each
   * segment keeps its own line colour; the pulse runs along one continuous
   * path (each segment starts where the last one ended), parent to child.
   */
  const trace = useMemo(() => {
    if (!hovered) return null;
    const byId = new Map(experiments.map((e) => [e.id, e]));
    const chain: string[] = [];
    for (let id: string | null = hovered; id && byId.has(id) && !chain.includes(id); id = byId.get(id)!.follows)
      chain.unshift(id);
    const segs = chain.flatMap((id) => route.get(id) ?? []);
    if (!segs.length) return { ids: new Set(chain), segs, d: null, len: 0 };
    const d = segs.map((sg, i) => (i ? sg.d.replace(/^M[^A-Za-z]*/, '') : sg.d)).join(' ');
    return { ids: new Set(chain), segs, d, len: segs.reduce((a, sg) => a + sg.len, 0) };
  }, [hovered, experiments, route]);

  // What stays lit: a traced lineage, else a spotlighted set (a hovered meeting's experiments).
  const lit = trace?.d ? trace.ids : spotlight?.length ? new Set(spotlight) : null;
  const dash = trace?.len ? Math.min(0.3, 26 / trace.len) : 0;

  return (
    <div className="tl-scroll" ref={wrapRef}>
      <div
        className={`tl-canvas${lit ? ' is-tracing' : ''}`}
        style={{ height, width: canvasW }}
        onMouseLeave={() => onHover(null)}
      >
        <svg width={canvasW} height={height} aria-hidden="true">
          <line
            className="tl-axis"
            x1={PAD_L - 12}
            x2={canvasW - PAD_R + 24}
            y1={axisY}
            y2={axisY}
            stroke="var(--color-border)"
            strokeWidth={1}
          />
          {ticks.map((t) => (
            <line key={t.label} x1={t.x} x2={t.x} y1={axisY - 4} y2={axisY + 4} stroke="var(--color-border-strong)" />
          ))}

          {/* Branches first, so where a branch runs along the main line it sits underneath. */}
          {lines.map((l) => (
            <path
              key={l.key}
              className={`tl-edge ${l.dashed ? 'tl-edge--dashed' : 'tl-draw'}${
                l.dashed && hovered && l.ends.includes(hovered) ? ' is-lit' : ''
              }`}
              d={l.d}
              pathLength={l.dashed ? undefined : 1}
              fill="none"
              stroke={l.color}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={l.dashed ? '5 5' : undefined}
              style={{ animationDelay: `${Math.round(l.delay)}ms` }}
            />
          ))}
          <path
            className="tl-edge tl-draw"
            d={mainPath}
            pathLength={1}
            fill="none"
            stroke={MAIN_COLOR}
            strokeWidth={4}
            strokeLinecap="round"
          />

          {trace?.d && (
            <g key={hovered}>
              {trace.segs.map((sg, i) => (
                <path
                  key={i}
                  className="tl-trace"
                  d={sg.d}
                  fill="none"
                  stroke={sg.color}
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
              {/* The pulse: a short dash that travels parent → child, about 260 px/s. */}
              <path
                className="tl-flow"
                d={trace.d}
                pathLength={1}
                fill="none"
                strokeWidth={3}
                strokeLinecap="round"
                style={{
                  strokeDasharray: `${dash} 1`,
                  // One full pattern period, so the loop has no jump.
                  ['--flow-from' as string]: 1 + dash,
                  animationDuration: `${Math.max(1.1, trace.len / 260)}s`,
                }}
              />
            </g>
          )}
        </svg>

        {ticks.map((t) => (
          <span key={t.label} className="tl-axis-label" style={{ left: t.x, top: axisY + 8 }}>
            {t.label}
          </span>
        ))}

        {nodes.map((n) => {
          const isHover = hovered === n.exp.id;
          const isDim = !!lit && !lit.has(n.exp.id);
          const live = isLive(n.exp, now);
          const crashed = n.exp.run?.status === 'crashed';
          const running = n.exp.status === 'ongoing';
          const open = () => navigate(`/experiments/${n.exp.id}`);
          const labelStyle =
            n.place === 'right'
              ? { left: n.x + 22, top: n.y - 24 }
              : n.place === 'below'
                ? { left: n.x - 8, top: n.y + 14 }
                : { left: n.x - 8, top: n.y - 14, transform: 'translateY(-100%)' };
          const state = n.dropped ? 'dropped' : running ? 'running' : 'done';
          return (
            <div
              key={n.exp.id}
              className={`tl-node${isHover ? ' is-hover' : ''}${isDim ? ' is-dim' : ''}`}
              style={{ animationDelay: `${Math.round(150 + (n.x / canvasW) * 650)}ms` } as CSSProperties}
              onMouseEnter={() => onHover(n.exp.id)}
            >
              <button
                type="button"
                className={`tl-point is-${state}${n.endsVertical ? ' ends-v' : ''}${isHover ? ' is-hover' : ''}${live ? ' is-live' : ''}${crashed ? ' is-crashed' : ''}`}
                style={{ left: n.x, top: n.y, ['--line' as string]: n.color }}
                onClick={open}
                onFocus={() => onHover(n.exp.id)}
                onBlur={() => onHover(null)}
                aria-label={`${n.exp.id}, ${n.exp.name}, ${fmtDate(n.exp.start)}, ${
                  n.dropped ? 'dropped' : n.exp.status
                }${live ? ', training live' : ''}${crashed ? ', run crashed' : ''}${
                  n.exp.decision ? ', has a decision note' : ''
                }. Open experiment.`}
              >
                <span className="tl-point__dot" />
                {n.exp.decision && (
                  <span className="tl-point__note">
                    <FileText size={10} strokeWidth={2.5} />
                  </span>
                )}
              </button>
              {!readOnly && (
                <button
                  type="button"
                  className="tl-add"
                  style={{ left: n.x - 27, top: n.y - 25 }}
                  onClick={() => navigate(`/experiments/new?follows=${encodeURIComponent(n.exp.id)}`)}
                  onFocus={() => onHover(n.exp.id)}
                  onBlur={() => onHover(null)}
                  aria-label={`New experiment that follows ${n.exp.id}`}
                  title={`New experiment that follows ${n.exp.id}`}
                >
                  <Plus size={12} strokeWidth={3} aria-hidden="true" />
                </button>
              )}
              <div
                className={`tl-label${isHover ? ' is-hover' : ''}${n.dropped ? ' is-dropped' : ''}`}
                style={{ ...labelStyle, width: 108 }}
                onClick={open}
                aria-hidden="true"
              >
                <b>{n.exp.id}</b>
                <span className="tl-label__name" title={n.exp.name}>{n.exp.name}</span>
                <span className="tl-label__date">{fmtDate(n.exp.start)}</span>
              </div>
            </div>
          );
        })}

        {hoveredNode && (
          <div
            className="tooltip"
            role="tooltip"
            style={
              hoveredNode.y < 66
                ? { left: Math.max(140, Math.min(canvasW - 140, hoveredNode.x)), top: hoveredNode.y + 18, transform: 'translateX(-50%)' }
                : { left: Math.max(140, Math.min(canvasW - 140, hoveredNode.x)), top: hoveredNode.y - 30, transform: 'translate(-50%, -100%)' }
            }
          >
            <strong>
              {hoveredNode.exp.id} · {hoveredNode.exp.name}
            </strong>
            <span>
              {fmtRange(hoveredNode.exp.start, hoveredNode.exp.end)} · {personById(hoveredNode.exp.owner)?.name}
            </span>
            {hoveredNode.exp.run?.status === 'crashed' && (
              <span>Run crashed at step {hoveredNode.exp.run.lastStep.toLocaleString('en-US')}</span>
            )}
            {isLive(hoveredNode.exp, now) && (
              <span>Training live · step {hoveredNode.exp.run!.lastStep.toLocaleString('en-US')}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
