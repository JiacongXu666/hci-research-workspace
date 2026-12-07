import { useEffect, useMemo, useState } from 'react';
import { Link } from '../lib/router';
import { AlertOctagon, ClipboardCheck, Code2, Loader2, Table2, LineChart as LineChartIcon } from 'lucide-react';
import { api, type Series } from '../api';
import type { Experiment } from '../data/content';
import { isLive, LIVE_WINDOW_MS, useLookups, useStore } from '../store';
import { Checkbox } from '../components/fields';
import { CodeBlock } from '../components/CodeBlock';
import { formatStep, formatValue, LineChart, type ChartSeries } from '../components/LineChart';
import { resumeSnippet } from '../lib/snippets';
import { METRIC_INFO } from '../lib/experiment';

const GROUP_ORDER = ['val/', 'train/', 'perf/'];

function orderKeys(keys: string[]) {
  const rank = (k: string) => {
    const g = GROUP_ORDER.findIndex((p) => k.startsWith(p));
    return g === -1 ? GROUP_ORDER.length : g;
  };
  return [...keys].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/* ------------------------------------------------------------ run status */

export function RunStatusChip({ exp }: { exp: Experiment }) {
  const { now } = useStore();
  const run = exp.run;
  if (!run) return null;
  if (run.status === 'crashed')
    return (
      <span className="chip chip--status chip--crashed">
        Crashed at step {run.lastStep.toLocaleString('en-US')}
      </span>
    );
  if (run.status === 'finished') return <span className="chip chip--status chip--completed">Run finished</span>;
  if (isLive(exp, now)) return <span className="chip chip--status chip--live">Live</span>;
  if (run.heartbeat && now - run.heartbeat >= LIVE_WINDOW_MS) {
    const mins = Math.max(1, Math.round((now - run.heartbeat) / 60000));
    return <span className="chip chip--status chip--invited">No updates for {mins} min</span>;
  }
  return <span className="chip chip--status chip--ongoing">Running</span>;
}

/** One-line training state for list rows. */
export function RunSummary({ exp }: { exp: Experiment }) {
  const { now } = useStore();
  const run = exp.run;
  if (!run) return <span className="muted">—</span>;
  const steps = run.lastStep.toLocaleString('en-US');
  if (run.status === 'crashed')
    return (
      <span className="run-summary run-summary--crashed">
        <AlertOctagon size={14} aria-hidden="true" /> Crashed · {steps}
      </span>
    );
  if (isLive(exp, now))
    return (
      <span className="run-summary">
        <span className="live-dot" aria-hidden="true" /> Live · step {steps}
      </span>
    );
  if (run.status === 'running') return <span className="run-summary">Step {steps}{run.totalSteps ? ` of ${run.totalSteps.toLocaleString('en-US')}` : ''}</span>;
  if (!exp.decision && exp.status === 'ongoing')
    return (
      <span className="run-summary run-summary--pending">
        <ClipboardCheck size={14} aria-hidden="true" /> Finished · needs decision
      </span>
    );
  return <span className="run-summary muted">{steps} steps</span>;
}

/* --------------------------------------------------------- metric card */

function MetricCard({
  metric,
  mine,
  parent,
  expId,
  parentId,
}: {
  metric: string;
  mine: [number, number, number][];
  parent?: [number, number, number][];
  expId: string;
  parentId?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const info = METRIC_INFO[metric];
  const series: ChartSeries[] = [
    { id: expId, label: expId, color: 'var(--color-series-1)', points: mine.map(([s, v]) => [s, v]) },
  ];
  if (parent?.length && parentId)
    series.push({
      id: parentId,
      label: `${parentId} (parent)`,
      color: 'var(--color-series-2)',
      points: parent.map(([s, v]) => [s, v]),
      dashed: true,
    });
  const latest = mine[mine.length - 1];
  const parentLast = parent?.[parent.length - 1];
  const allValues = [...mine, ...(parent ?? [])].map((p) => p[1]);
  const span = Math.max(...allValues) - Math.min(...allValues);
  const titleId = `metric-${metric.replace(/[^a-z0-9]/gi, '-')}`;

  // Table view: up to 12 evenly spaced rows, always including the last one.
  const rows = useMemo(() => {
    const n = Math.min(12, mine.length);
    const idx = Array.from({ length: n }, (_, i) => Math.round((i * (mine.length - 1)) / Math.max(1, n - 1)));
    return [...new Set(idx)].map((i) => mine[i]);
  }, [mine]);

  return (
    <section className="metric-card" aria-labelledby={titleId}>
      <header className="metric-card__head">
        <div>
          <h3 className="t-label metric-card__title" id={titleId}>
            {info?.label ?? metric}
          </h3>
          <span className="mono muted">{metric}</span>
        </div>
        <div className="metric-card__value">
          <strong>{formatValue(latest[1], span)}</strong>
          <span className="t-small muted">
            {parentLast && parentId
              ? `${parentId}: ${formatValue(parentLast[1], span)} at step ${formatStep(parentLast[0])}`
              : info?.better
                ? `${info.better} is better`
                : `step ${formatStep(latest[0])}`}
          </span>
        </div>
      </header>
      {series.length > 1 && (
        <div className="legend legend--chart" aria-label="Legend">
          {series.map((s) => (
            <span key={s.id} className="legend__item">
              <span className={`line-key${s.dashed ? ' line-key--dashed' : ''}`} style={{ ['--key' as string]: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      {asTable ? (
        <table className="table table--compact">
          <caption className="sr-only">{info?.label ?? metric} by step</caption>
          <thead>
            <tr>
              <th scope="col">Step</th>
              <th scope="col" className="cell-right">
                {expId}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([s, v]) => (
              <tr key={s}>
                <td className="tabular">{s.toLocaleString('en-US')}</td>
                <td className="cell-right tabular">{formatValue(v, span)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <LineChart series={series} label={`${info?.label ?? metric} for ${expId}`} zeroBaseline={metric.startsWith('perf/')} />
      )}
      <button type="button" className="btn btn--ghost btn--sm metric-card__toggle" onClick={() => setAsTable((t) => !t)}>
        {asTable ? <LineChartIcon size={14} aria-hidden="true" /> : <Table2 size={14} aria-hidden="true" />}
        {asTable ? 'Show chart' : 'Show table'}
      </button>
    </section>
  );
}

/* ------------------------------------------------------- training panel */

/** Training curves for an experiment, live while its run is logging. */
export function TrainingPanel({ exp }: { exp: Experiment }) {
  const { metricsTick, project } = useStore();
  const { experimentById } = useLookups();
  const parent = exp.follows ? experimentById(exp.follows) : undefined;
  const canCompare = !!parent?.run?.metricKeys.length;
  const [compare, setCompare] = useState(true);
  const [mine, setMine] = useState<Series | null>(null);
  const [theirs, setTheirs] = useState<Series | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tick = metricsTick[exp.id] ?? 0;
  const hasRun = !!exp.run;

  // Refetch when this run logs new points (the store bumps `tick`); keep the
  // previous charts on screen meanwhile so nothing flashes.
  useEffect(() => {
    if (!hasRun) return;
    let cancelled = false;
    api
      .metrics(project.id, exp.id)
      .then((r) => !cancelled && (setMine(r.series), setError(null)))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [exp.id, hasRun, tick]);

  useEffect(() => {
    if (!canCompare || !parent) return setTheirs(null);
    let cancelled = false;
    api.metrics(project.id, parent.id).then((r) => !cancelled && setTheirs(r.series));
    return () => {
      cancelled = true;
    };
  }, [canCompare, parent?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = exp.run;
  const keys = mine ? orderKeys(Object.keys(mine)) : [];
  const progress = run?.totalSteps ? Math.min(1, run.lastStep / run.totalSteps) : null;

  return (
    <section className="section" aria-labelledby="exp-training">
      <div className="section__head">
        <div className="row" style={{ gap: 12 }}>
          <h2 className="t-h3" id="exp-training">
            Training
          </h2>
          <RunStatusChip exp={exp} />
        </div>
        {run && canCompare && (
          <Checkbox checked={compare} onChange={setCompare}>
            Compare with {parent!.id} (parent)
          </Checkbox>
        )}
      </div>

      {run && canCompare && <p className="comparison-help t-small muted">Each curve uses its own training steps. Reference values show the parent’s latest logged step, which may differ from this run.</p>}
      {!run ? (
        <div className="card card--surface stack-2">
          <div className="row" style={{ gap: 8 }}>
            <Code2 size={16} className="muted" aria-hidden="true" />
            <strong>No training metrics yet</strong>
          </div>
          <p className="t-small muted">
            Log from your training script and the curves appear here as it runs. See{' '}
            <Link to="/settings" className="link">
              API key &amp; SDK
            </Link>{' '}
            to connect.
          </p>
          <CodeBlock code={resumeSnippet(project.name, exp.id)} label="train.py" />
        </div>
      ) : (
        <>
          {progress !== null && (
            <div className="progress" aria-label={`Step ${run.lastStep} of ${run.totalSteps}`}>
              <div className="progress__track">
                <div
                  className={`progress__fill${run.status === 'crashed' ? ' is-crashed' : ''}`}
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
              <span className="t-small muted tabular">
                Step {run.lastStep.toLocaleString('en-US')} of {run.totalSteps!.toLocaleString('en-US')}
              </span>
            </div>
          )}
          {error && <div className="notice notice--error">{error}</div>}
          {!mine ? (
            <div className="metric-grid">
              <div className="metric-card metric-card--loading" aria-busy="true" />
              <div className="metric-card metric-card--loading" aria-busy="true" />
            </div>
          ) : keys.length === 0 ? (
            <div className="card card--surface row" style={{ gap: 8 }}>
              <Loader2 size={16} className="spin muted" aria-hidden="true" />
              <span className="muted">Waiting for the first metrics from {run.host ?? 'the training script'}…</span>
            </div>
          ) : (
            <div className="metric-grid">
              {keys.map((k) => (
                <MetricCard
                  key={k}
                  metric={k}
                  mine={mine[k]}
                  parent={compare ? theirs?.[k] : undefined}
                  expId={exp.id}
                  parentId={parent?.id}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/* ----------------------------------------------------------- run card */

function ago(ms: number, now: number) {
  const s = Math.round((now - ms) / 1000);
  if (s < 60) return `${Math.max(1, s)} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

/** Where the run came from: command, commit, host, config. */
export function RunCard({ exp }: { exp: Experiment }) {
  const { now } = useStore();
  const run = exp.run;
  if (!run) return null;
  const configEntries = Object.entries(run.config ?? {});
  return (
    <div className="card card--surface">
      <h2 className="t-h3 row" style={{ gap: 8, marginBottom: 12 }}>
        <Code2 size={16} aria-hidden="true" />
        Logged from code
      </h2>
      <dl className="meta-list">
        {run.command && (
          <div>
            <dt>Command</dt>
            <dd className="mono break">{run.command}</dd>
          </div>
        )}
        <div>
          <dt>Commit</dt>
          <dd className="mono">
            {run.git ? (
              <>
                {run.git.commit}
                {run.git.branch && <span className="muted"> · {run.git.branch}</span>}
                {run.git.dirty && <span className="chip chip--status chip--invited" style={{ marginLeft: 6 }}>uncommitted changes</span>}
              </>
            ) : (
              <span className="muted">Not a git repository</span>
            )}
          </dd>
        </div>
        {(run.host || run.python) && (
          <div>
            <dt>Machine</dt>
            <dd>
              {run.host}
              {run.python && <span className="muted"> · Python {run.python}</span>}
            </dd>
          </div>
        )}
        {run.heartbeat && (
          <div>
            <dt>Last update</dt>
            <dd>{ago(run.heartbeat, now)}</dd>
          </div>
        )}
        {configEntries.length > 0 && (
          <div>
            <dt className="sr-only">Configuration</dt>
            <dd>
              <details className="config-details">
                <summary>Configuration <span className="muted">{configEntries.length} values</span></summary>
              <table className="kv">
                <tbody>
                  {configEntries.map(([k, v]) => (
                    <tr key={k}>
                      <th scope="row" className="mono">
                        {k}
                      </th>
                      <td className="mono">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </details>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}
