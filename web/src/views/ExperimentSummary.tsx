import type { Experiment } from '../data/content';
import { METRIC_INFO, needsDecision } from '../lib/experiment';
import { formatStep, formatValue } from '../components/LineChart';
import { RunStatusChip } from './TrainingPanel';

export function ExperimentSummary({ exp, parent }: { exp: Experiment; parent?: Experiment }) {
  const metric = ['val/fvd', 'val/flicker', 'train/loss'].find((key) => Number.isFinite(exp.run?.summary[key]));
  const value = metric ? exp.run!.summary[metric] : undefined;
  const reference = metric ? parent?.run?.summary[metric] : undefined;
  const decision = exp.decision ? ({ kept: 'Kept', merged: 'Merged', changed: 'Changed', dropped: 'Dropped' })[exp.decision.kind] : null;
  return (
    <section className="experiment-summary" aria-label="Experiment at a glance">
      <div>
        <span className="summary-label">Training status</span>
        <div className="summary-value">{exp.run ? <RunStatusChip exp={exp} /> : 'Not connected'}</div>
        <span className="summary-detail">{exp.run ? `Step ${formatStep(exp.run.lastStep)}${exp.run.totalSteps ? ` / ${formatStep(exp.run.totalSteps)}` : ''}` : 'Add metrics from your script'}</span>
      </div>
      <div>
        <span className="summary-label">{metric ? METRIC_INFO[metric].label : 'Latest metric'}</span>
        <div className="summary-value tabular">{value === undefined ? '—' : formatValue(value, Math.abs(value))}</div>
        <span className="summary-detail">{metric ? 'Latest logged value · lower is better' : 'No metrics logged yet'}</span>
      </div>
      <div>
        <span className="summary-label">Parent reference{parent ? ` · ${parent.id}` : ''}</span>
        <div className="summary-value tabular">{reference === undefined ? '—' : formatValue(reference, Math.abs(reference))}</div>
        <span className="summary-detail">{reference !== undefined ? `Run at step ${formatStep(parent!.run!.lastStep)} · metric steps may differ` : parent ? 'No matching metric yet' : 'First experiment in this line'}</span>
      </div>
      <div>
        <span className="summary-label">Research decision</span>
        <div className={`summary-value${needsDecision(exp) ? ' summary-value--pending' : ''}`}>{decision ?? (needsDecision(exp) ? 'Needs decision' : 'Not recorded')}</div>
        <span className="summary-detail">{exp.decision ? exp.decision.headline : needsDecision(exp) ? 'Training finished · record the reason below' : 'Record what the team learns below'}</span>
      </div>
    </section>
  );
}
