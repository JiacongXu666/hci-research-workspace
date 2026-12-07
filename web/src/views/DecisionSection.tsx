import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ClipboardCheck } from 'lucide-react';
import { decisionPresets, type DecisionKind, type Experiment } from '../data/content';
import { useStore } from '../store';
import { DecisionNote } from '../components/ui';

const KINDS: { kind: DecisionKind; label: string; hint: string; status: string }[] = [
  { kind: 'kept', label: 'Kept', hint: 'Keep the idea in the main setup', status: 'Completed' },
  { kind: 'merged', label: 'Merged', hint: 'Fold it into the main model', status: 'Completed' },
  { kind: 'changed', label: 'Changed', hint: 'Adjust the setup because of it', status: 'Completed' },
  { kind: 'dropped', label: 'Dropped', hint: 'Stop pursuing this idea', status: 'Archived' },
];

/**
 * Decision section (Version C). Finishing a training run leaves the experiment
 * Ongoing; recording a decision here (or from code via run.finish(decision=…))
 * is what marks it Completed, or Archived when dropped.
 */
export function DecisionSection({ exp }: { exp: Experiment }) {
  const { updateExperiment, toast, readOnly } = useStore();
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<DecisionKind | null>(null);
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Move focus into the form without making a choice look pre-selected.
    if (editing) formRef.current?.focus();
  }, [editing]);

  const runFinished = exp.run?.status === 'finished';
  const kindError = submitted && !kind ? 'Choose what the team decided' : null;
  const textError = submitted && !text.trim() ? 'Add a short reason so others know why' : null;
  const target = KINDS.find((k) => k.kind === kind);

  const save = async () => {
    setSubmitted(true);
    if (!kind || !text.trim()) return;
    setSaving(true);
    setServerError(null);
    try {
      await updateExperiment(exp.id, { decision: { kind, text: text.trim() } });
      toast(`Decision recorded · ${exp.id} is now ${target!.status.toLowerCase()}`);
      setEditing(false);
    } catch (e) {
      setServerError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="section" aria-labelledby="exp-decision">
      <div className="section__head">
        <h2 className="t-h3" id="exp-decision">
          Decision
        </h2>
      </div>

      {exp.decision ? (
        <DecisionNote date={exp.decision.date} kind={exp.decision.kind} source={exp.id}>
          {exp.decision.text}
        </DecisionNote>
      ) : readOnly ? (
        <div className="note note--empty">No decision was recorded before the project was archived.</div>
      ) : editing ? (
        <div className="card decision-form" role="group" aria-labelledby="decision-kind-label" ref={formRef} tabIndex={-1}>
          <p className="field__label" id="decision-kind-label">
            What did the team decide?
          </p>
          <div className="choice-grid" role="radiogroup" aria-labelledby="decision-kind-label">
            {KINDS.map((k) => (
              <label key={k.kind} className={`choice${kind === k.kind ? ' is-selected' : ''} choice--${k.kind}`}>
                <input
                  type="radio"
                  name="decision-kind"
                  value={k.kind}
                  checked={kind === k.kind}
                  onChange={() => {
                    setKind(k.kind);
                  }}
                />
                <span className="choice__label">{k.label}</span>
                <span className="choice__hint">{k.hint}</span>
              </label>
            ))}
          </div>
          {kindError && (
            <span className="field__error" role="alert">
              {kindError}
            </span>
          )}

          <label className="field__label" htmlFor="decision-text" style={{ marginTop: 16, display: 'block' }}>
            Why
          </label>
          <textarea
            id="decision-text"
            className={`input${textError ? ' is-error' : ''}`}
            rows={2}
            value={text}
            placeholder={kind ? decisionPresets[kind] : 'One or two lines on why'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(false);
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
            }}
            aria-invalid={!!textError || undefined}
            style={{ marginTop: 6 }}
          />
          {textError && (
            <span className="field__error" role="alert">
              {textError}
            </span>
          )}
          {serverError && (
            <div className="notice notice--error" role="alert" style={{ marginTop: 8 }}>
              {serverError}
            </div>
          )}

          <div className="decision-form__foot">
            <span className="t-small muted">
              {target ? (
                <>
                  Saving marks {exp.id} as <strong>{target.status}</strong> and adds the note to the Timeline.
                </>
              ) : (
                'The decision appears on the Timeline and sets the experiment status.'
              )}
            </span>
            <div className="row">
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={saving}>
                {saving ? 'Saving…' : 'Record decision'}
              </button>
            </div>
          </div>
        </div>
      ) : runFinished ? (
        <div className="notice notice--accent">
          <ClipboardCheck size={16} aria-hidden="true" />
          <div>
            <strong>Training finished. What did the team decide?</strong>
            <p>{exp.id} stays Ongoing until a decision is recorded. That keeps the reason next to the result.</p>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditing(true)} style={{ marginTop: 8 }}>
              <CheckCircle2 size={14} aria-hidden="true" />
              Record decision
            </button>
          </div>
        </div>
      ) : (
        <div className="note note--empty decision-empty">
          <span>No decision recorded yet.</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(true)}>
            Record decision
          </button>
        </div>
      )}
    </section>
  );
}
