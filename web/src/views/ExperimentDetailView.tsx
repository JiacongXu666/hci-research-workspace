import { Link } from '../lib/router';
import { Calendar, ChevronRight, FlaskConical, GitBranchPlus } from 'lucide-react';
import type { Experiment } from '../data/content';
import { fmtDate, fmtRange } from '../lib/format';
import { useLookups, useStore } from '../store';
import { DatasetChip, ExperimentChip, PersonChip, StatusChip, TagChip } from '../components/ui';
import { DecisionSection } from './DecisionSection';
import { presets } from '../data/content';
import { EditableSection } from '../components/EditableText';
import { RunCard, TrainingPanel } from './TrainingPanel';
import { isUpcoming } from '../lib/time';
import { ExperimentSummary } from './ExperimentSummary';

/** Experiment detail (shared component: full page in A, side panel in B). */
export function ExperimentDetailView({ exp }: { exp: Experiment }) {
  const { experimentById, meetingsDiscussing, childrenOf } = useLookups();
  const { updateExperiment, toast, readOnly } = useStore();
  const parent = exp.follows ? experimentById(exp.follows) : undefined;
  const discussed = meetingsDiscussing(exp.id);
  const next = childrenOf(exp.id);

  const save = (field: 'motivation' | 'results') => async (value: string) => {
    await updateExperiment(exp.id, { [field]: value });
    toast(field === 'motivation' ? 'Motivation saved' : 'Results saved');
  };

  return (
    <article>
      <header className="page-header">
        <div className="page-header__title">
          <h1 className="t-h1">
            {exp.id} · {exp.name}
          </h1>
          <StatusChip status={exp.status} />
          {exp.createdInSession && <span className="chip chip--status chip--new">New</span>}
        </div>
        {!readOnly && (
          <Link to={`/experiments/new?follows=${encodeURIComponent(exp.id)}`} className="btn btn--secondary">
            <GitBranchPlus size={16} aria-hidden="true" />
            Branch out from here
          </Link>
        )}
      </header>

      <ExperimentSummary exp={exp} parent={parent} />

      <div className="grid-12">
        <div className="col-8">
          <EditableSection
            id="exp-motivation"
            title="Motivation"
            value={exp.motivation}
            preset={presets.experimentMotivation}
            emptyTitle="No motivation recorded"
            emptyHint="This run was started from code without one. Add a line so others know why it was run."
            addLabel="Add motivation"
            onSave={save('motivation')}
            readOnly={readOnly}
          />

          <EditableSection
            id="exp-results"
            title="Results"
            value={exp.results}
            preset="One line on what happened"
            emptyTitle="No results yet"
            emptyHint="Summarize what this run showed."
            addLabel="Add results"
            onSave={save('results')}
            readOnly={readOnly}
          />

          {/* Decision sits above the charts so the "record a decision" prompt
              is visible without scrolling past the training curves. */}
          <DecisionSection exp={exp} />

          <TrainingPanel exp={exp} />

          <section className="section" aria-labelledby="exp-discussed">
            <h2 className="t-h3" id="exp-discussed">
              Discussed in
            </h2>
            {discussed.length ? (
              <ul className="link-list">
                {discussed.map((m) => (
                  <li key={m.id}>
                    <Link to={`/meetings/${m.id}`} className="link-row">
                      <Calendar size={16} aria-hidden="true" />
                      <span className="link-row__title">
                        {fmtDate(m.date)} · {m.title}
                      </span>
                      {isUpcoming(m) ? (
                        <span className="chip chip--status chip--ongoing">Upcoming</span>
                      ) : (
                        m.decisions[0] && <span className="t-small muted">{m.decisions[0]}</span>
                      )}
                      <ChevronRight size={16} className="link-row__chev" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Not discussed in a meeting yet.</p>
            )}
          </section>

          <section className="section" aria-labelledby="exp-next">
            <h2 className="t-h3" id="exp-next">
              What came next
            </h2>
            {next.length ? (
              <ul className="link-list">
                {next.map((c) => (
                  <li key={c.id}>
                    <Link to={`/experiments/${c.id}`} className="link-row">
                      <FlaskConical size={16} aria-hidden="true" />
                      <span className="link-row__title">
                        {c.id} · {c.name}
                      </span>
                      {c.decision ? (
                        <span className="t-small muted">{c.decision.headline}</span>
                      ) : (
                        <StatusChip status={c.status} />
                      )}
                      <ChevronRight size={16} className="link-row__chev" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                Nothing builds on {exp.id} yet.
                {!readOnly && (
                  <>
                    {' '}
                    <Link to={`/experiments/new?follows=${encodeURIComponent(exp.id)}`} className="link">
                      Branch out from here
                    </Link>
                  </>
                )}
              </p>
            )}
          </section>
        </div>

        <aside className="col-4" aria-label="Experiment details">
          <div className="card card--surface">
            <dl className="meta-list">
              <div>
                <dt>Conducted by</dt>
                <dd>
                  <PersonChip id={exp.owner} />
                </dd>
              </div>
              <div>
                <dt>Dates</dt>
                <dd>{fmtRange(exp.start, exp.end)}</dd>
              </div>
              <div>
                <dt>Linked datasets</dt>
                <dd className="chips">
                  {exp.datasets.length ? (
                    exp.datasets.map((d) => <DatasetChip key={d} id={d} />)
                  ) : (
                    <span className="muted">None</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Follows</dt>
                <dd>
                  {parent ? (
                    <span className="chips">
                      <ExperimentChip id={parent.id} />
                      <span className="t-small muted" style={{ alignSelf: 'center' }}>
                        {parent.name}
                      </span>
                    </span>
                  ) : (
                    <span className="muted">None (first experiment)</span>
                  )}
                </dd>
              </div>
              {next.length > 0 && (
                <div>
                  <dt>Followed by</dt>
                  <dd className="chips">
                    {next.map((c) => (
                      <ExperimentChip key={c.id} id={c.id} />
                    ))}
                  </dd>
                </div>
              )}
              <div>
                <dt>Tags</dt>
                <dd className="chips">
                  {exp.tags.length ? exp.tags.map((t) => <TagChip key={t} label={t} />) : <span className="muted">None</span>}
                </dd>
              </div>
            </dl>
          </div>
          <div style={{ marginTop: 16 }}>
            <RunCard exp={exp} />
          </div>
        </aside>
      </div>
    </article>
  );
}
