import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Link, useNavigate } from '../lib/router';
import { ChevronDown, FlaskConical, Plus, Search } from 'lucide-react';
import type { Experiment } from '../data/content';
import { fmtDate, fmtRange } from '../lib/format';
import { useLookups, useStore } from '../store';
import { Page } from '../components/AppShell';
import { DatasetChip, EmptyState, PageHeader, PersonChip, StatusChip } from '../components/ui';
import { ExperimentDetailView } from '../views/ExperimentDetailView';
import { NewExperimentForm, type ExperimentDraft } from '../views/forms';
import { RunSummary } from '../views/TrainingPanel';
import { CodeBlock } from '../components/CodeBlock';
import { initSnippet } from '../lib/snippets';
import { NotFound } from './NotFound';
import { needsAttention, needsDecision } from '../lib/experiment';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'ongoing', label: 'Ongoing' },
  { key: 'completed', label: 'Completed' },
  { key: 'archived', label: 'Archived' },
  { key: 'decision', label: 'Needs decision' },
  { key: 'attention', label: 'Needs attention' },
];

export function ExperimentsPage() {
  const { experiments, highlight, clearHighlight, project, readOnly, now } = useStore();
  const { personById, datasetById } = useLookups();
  const navigate = useNavigate();
  const [showColumns, setShowColumns] = useState(false);
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.some((f) => f.key === params.get('status')) ? params.get('status')! : 'all';
  const inFilter = (e: Experiment, key: string) => key === 'all' || (key === 'decision' ? needsDecision(e) : key === 'attention' ? needsAttention(e, now) : e.status === key);
  const query = params.get('q') ?? '';
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  // Text filter: id, name, tags, who ran it, datasets. Every word must match.
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (e: Experiment) => {
    if (!words.length) return true;
    const hay = [e.id, e.name, ...e.tags, personById(e.owner)?.name ?? '', ...e.datasets.map((d) => datasetById(d)?.name ?? d)]
      .join(' ')
      .toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const textMatched = experiments.filter(matches);

  useEffect(() => {
    if (!highlight) return;
    const t = window.setTimeout(clearHighlight, 6000);
    return () => window.clearTimeout(t);
  }, [highlight, clearHighlight]);

  const rows = [...textMatched]
    .filter((e) => inFilter(e, filter))
    .sort((a, b) => b.start.localeCompare(a.start) || (a.createdInSession ? -1 : 1));

  return (
    <Page crumbs={[{ label: 'Experiments' }]} title="Experiments">
      <PageHeader
        title="Experiments"
        action={
          readOnly ? undefined : (
            <Link to="/experiments/new" className="btn btn--primary">
              <Plus size={16} aria-hidden="true" />
              New experiment
            </Link>
          )
        }
      />

      <div className="list-toolbar">
        <div className="tabs" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => {
            const count = textMatched.filter((e) => inFilter(e, f.key)).length;
            return (
              <button
                key={f.key}
                type="button"

                className="tab"
                aria-pressed={filter === f.key}
                onClick={() => setParam('status', f.key === 'all' ? null : f.key)}
              >
                {f.label} <span className="tab__count">{count}</span>
              </button>
            );
          })}
        </div>
        {experiments.length > 0 && (
          <label className="filter-input">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Filter experiments</span>
            <input
              type="search"
              value={query}
              placeholder="Filter by name, tag, person or dataset"
              onChange={(ev) => setParam('q', ev.target.value || null)}
            />
          </label>
        )}
      </div>

      <div className="table-caption"><p className="table-hint t-small muted">Open an experiment to read its motivation, results and decision.</p><button type="button" className="btn btn--secondary btn--sm column-toggle" aria-pressed={showColumns} onClick={() => setShowColumns((v) => !v)}>{showColumns ? 'Show core columns' : 'Show all columns'}</button></div>
      <p className="table-scroll-hint t-small muted">Scroll horizontally to see more columns.</p>
      <div className="table-wrap experiment-table-wrap" data-details={showColumns} role="region" aria-label="Experiments table, scroll horizontally for more columns" tabIndex={0}>
        {rows.length ? (
          <table className="table experiment-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Name</th>
                <th scope="col">Research status</th>
                <th scope="col">Training</th>
                <th scope="col">Conducted by</th>
                <th scope="col" className="optional-col">Dates</th>
                <th scope="col" className="optional-col">Datasets</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr
                  key={e.id}
                  className={`is-clickable${highlight === e.id ? ' is-new' : ''}`}
                  onClick={() => navigate(`/experiments/${e.id}`)}
                >
                  <td className="cell-nowrap">
                    <Link to={`/experiments/${e.id}`} className="row-title" onClick={(ev) => ev.stopPropagation()}>
                      {e.id}
                    </Link>
                  </td>
                  <td>
                    {e.name}
                    {e.follows && <span className="cell-sub">Follows {e.follows}</span>}
                  </td>
                  <td>
                    <StatusChip status={e.status} />
                  </td>
                  <td className="cell-nowrap t-small">
                    <RunSummary exp={e} />
                  </td>
                  <td>
                    <PersonChip id={e.owner} />
                  </td>
                  <td className="cell-muted optional-col">{fmtRange(e.start, e.end)}</td>
                  <td className="optional-col">
                    <div className="chips">
                      {e.datasets.length ? e.datasets.map((d) => <DatasetChip key={d} id={d} />) : <span className="muted">—</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          experiments.length ? (
            <EmptyState title="No experiments here" icon={<FlaskConical size={20} aria-hidden="true" />}>
              {query ? (
                <>
                  Nothing matches "{query}".{' '}
                  <button type="button" className="link" onClick={() => setParam('q', null)}>
                    Clear the filter
                  </button>
                </>
              ) : (
                'Try another status filter.'
              )}
            </EmptyState>
          ) : (
            <EmptyState title="No experiments yet" icon={<FlaskConical size={20} aria-hidden="true" />}>
              <span style={{ display: 'block', marginBottom: 12 }}>
                Start one from your training script with rw.init("{project.name}", …), or add it here.
              </span>
              <span className="row" style={{ justifyContent: 'center' }}>
                <Link to="/settings" className="btn btn--secondary btn--sm">
                  Log from code
                </Link>
                {!readOnly && (
                  <Link to="/experiments/new" className="btn btn--primary btn--sm">
                    New experiment
                  </Link>
                )}
              </span>
            </EmptyState>
          )
        )}
      </div>
    </Page>
  );
}

export function ExperimentPage() {
  const { id = '' } = useParams();
  const { experimentById } = useLookups();
  const exp = experimentById(id);
  if (!exp) return <NotFound section="Experiments" to="/experiments" />;
  return (
    <Page crumbs={[{ label: 'Experiments', to: '/experiments' }, { label: exp.id }]} title={exp.id}>
      <ExperimentDetailView exp={exp} />
    </Page>
  );
}

export function NewExperimentPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const initialFollows = search.get('follows');
  const { toast, experiments, project, readOnly } = useStore();
  const tried = experiments
    .filter((e) => e.decision && (e.decision.kind === 'dropped' || e.decision.kind === 'changed'))
    .sort((a, b) => b.decision!.date.localeCompare(a.decision!.date));
  const { personById, datasetById } = useLookups();
  const [draft, setDraft] = useState<ExperimentDraft | null>(null);

  return (
    <Page crumbs={[{ label: 'Experiments', to: '/experiments' }, { label: 'New experiment' }]} title="New experiment">
      <PageHeader title="New experiment" />
      {readOnly ? (
        <div className="card">
          <EmptyState title="Archived projects can't take new experiments">
            <Link to="/experiments" className="link">
              Back to Experiments
            </Link>
          </EmptyState>
        </div>
      ) : (
      <div className="grid-12">
        <div className="col-7">
          <NewExperimentForm
            initialFollows={initialFollows}
            onCancel={() => navigate(initialFollows ? `/experiments/${initialFollows}` : '/experiments')}
            onDraftChange={setDraft}
            onCreated={() => {
              navigate('/experiments');
              toast('Experiment created');
            }}
          />
        </div>
        <aside className="col-5 sticky stack-2" style={{ alignSelf: 'start' }} aria-label="Help">
          <details className="card code-card">
            <summary>
              <span className="code-card__heading">
                <span className="t-h3">Starting a training run? Log it from code</span>
                <ChevronDown className="code-card__chevron" size={18} aria-hidden="true" />
              </span>
              <span className="t-small muted">
                The same experiment, created by your script, with live training curves. This snippet follows the form.
              </span>
            </summary>
            <CodeBlock
              label="train.py"
              code={initSnippet(project.name, {
                name: draft?.name,
                follows: draft?.follows,
                datasets: draft?.datasets.map((d) => datasetById(d)?.name ?? d),
                motivation: draft?.motivation,
                tags: draft?.tags,
              })}
            />
            <Link to="/settings" className="link t-small">
              Get your API key and install the SDK →
            </Link>
          </details>
          {tried.length > 0 && (
          <div className="card" aria-labelledby="tried-title">
            <h2 className="t-h3" id="tried-title">
              Tried before in this project
            </h2>
            <p className="t-small muted" style={{ margin: '4px 0 16px' }}>
              Ideas that were dropped or changed, so you don't repeat them.
            </p>
            <ul className="tried">
              {tried.map((e) => {
                const owner = personById(e.owner)!;
                return (
                  <li key={e.id}>
                    <Link to={`/experiments/${e.id}`} className="tried__title link" style={{ color: 'inherit' }}>
                      {e.id} · {e.name}
                    </Link>
                    <p className="t-small muted tried__meta">
                      {e.decision!.kind === 'dropped' ? 'Dropped' : 'Changed'} {fmtDate(e.decision!.date)} ·{' '}
                      {owner.name}
                    </p>
                    <p className="t-small">{capitalize(e.decision!.text.replace(/^(Dropped|Changed)[^:]*: /, ''))}</p>
                    <Link to={`/team/${owner.id}`} className="link t-small" style={{ display: 'inline-block', marginTop: 4 }}>
                      View {owner.name}'s profile →
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
          )}
        </aside>
      </div>
      )}
    </Page>
  );
}
