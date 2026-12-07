import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, CircleDot, Clock, MapPin, NotebookPen, Plus, Trash2 } from 'lucide-react';
import type { ActionItem, Meeting } from '../data/content';
import { fmtDate, fmtDay } from '../lib/format';
import { DecisionNote, ExperimentChip, PersonChip } from '../components/ui';
import { Checkbox, Field, Select } from '../components/fields';
import { fmtTimeRange, isUpcoming } from '../lib/time';
import { useStore } from '../store';

/** Action items with a tick box. Ticking saves at once (no Save button). */
export function ActionItemList({ meeting }: { meeting: Meeting }) {
  const { setActionDone, readOnly, toast } = useStore();
  const [busy, setBusy] = useState<number | null>(null);
  const toggle = async (i: number, done: boolean) => {
    setBusy(i);
    try {
      await setActionDone(meeting.id, i, done);
      if (done) toast(`Done: ${meeting.actions[i].task}`);
    } finally {
      setBusy(null);
    }
  };
  return (
    <ul className="action-items">
      {meeting.actions.map((a, i) => (
        <li key={`${a.task}-${i}`} className={a.done ? 'is-done' : undefined} aria-busy={busy === i || undefined}>
          {readOnly ? (
            <span className="action-items__task">
              {a.done ? <CheckCircle2 size={16} aria-hidden="true" /> : <CircleDot size={16} aria-hidden="true" />}
              <span className="action-items__label">
                {a.task}
                <span className="sr-only">{a.done ? ' (done)' : ' (open)'}</span>
              </span>
            </span>
          ) : (
            <Checkbox checked={!!a.done} onChange={(v) => toggle(i, v)}>
              <span className="action-items__label">{a.task}</span>
            </Checkbox>
          )}
          <PersonChip id={a.owner} />
        </li>
      ))}
    </ul>
  );
}

const toLines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);

/** Edit agenda, discussion notes, decisions and action items in one form. */
function MeetingNotesForm({ meeting, onDone }: { meeting: Meeting; onDone: () => void }) {
  const { updateMeeting, members, toast } = useStore();
  const [agenda, setAgenda] = useState(meeting.agenda.join('\n'));
  const [notes, setNotes] = useState(meeting.notes.join('\n'));
  const [decisions, setDecisions] = useState(meeting.decisions.join('\n'));
  const [actions, setActions] = useState<ActionItem[]>(
    meeting.actions.length ? meeting.actions : [{ task: '', owner: '', done: false }],
  );
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  // Names only: the owner column is narrow and names are unique in a project.
  const people = members.filter((m) => !m.invited).map((m) => ({ value: m.id, label: m.name }));
  const ownerMissing = (a: ActionItem) => a.task.trim() !== '' && !a.owner;
  const setAction = (i: number, patch: Partial<ActionItem>) =>
    setActions((xs) => xs.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const missing = actions.findIndex(ownerMissing);
    if (missing >= 0) {
      document.getElementById(`mt-action-owner-${missing}`)?.focus();
      return;
    }
    setBusy(true);
    setServerError(null);
    try {
      await updateMeeting(meeting.id, {
        agenda: toLines(agenda),
        notes: toLines(notes),
        decisions: toLines(decisions),
        actions: actions.filter((a) => a.task.trim()),
      });
      toast('Meeting notes saved');
      onDone();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <form className="form card" onSubmit={submit} noValidate aria-label="Meeting notes">
      <Field label="Agenda" htmlFor="mt-agenda-input" help="One item per line.">
        <textarea id="mt-agenda-input" className="input" rows={3} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
      </Field>
      <Field label="Discussion notes" htmlFor="mt-notes-input" help="One point per line.">
        <textarea id="mt-notes-input" className="input" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <Field
        label="Decisions"
        htmlFor="mt-decisions-input"
        help="One decision per line. Each one appears in the Timeline's decision notes."
      >
        <textarea
          id="mt-decisions-input"
          className="input"
          rows={2}
          value={decisions}
          onChange={(e) => setDecisions(e.target.value)}
        />
      </Field>

      <fieldset className="field action-editor">
        <legend className="field__label">Action items</legend>
        {actions.map((a, i) => {
          const err = submitted && ownerMissing(a) ? 'Choose who owns this' : null;
          return (
            <div key={i} className="action-editor__row">
              <input
                className="input"
                aria-label={`Action item ${i + 1}`}
                placeholder="What needs doing"
                value={a.task}
                onChange={(e) => setAction(i, { task: e.target.value })}
              />
              <div className="action-editor__owner">
                <label htmlFor={`mt-action-owner-${i}`} className="sr-only">
                  Owner of action item {i + 1}
                </label>
                <Select
                  id={`mt-action-owner-${i}`}
                  value={a.owner || null}
                  onChange={(v) => setAction(i, { owner: v })}
                  options={people}
                  placeholder="Owner"
                  invalid={!!err}
                />
                {err && (
                  <span className="field__error" role="alert">
                    <AlertCircle size={14} aria-hidden="true" />
                    {err}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                aria-label={`Remove action item ${i + 1}`}
                onClick={() => setActions((xs) => xs.filter((_, j) => j !== i))}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setActions((xs) => [...xs, { task: '', owner: '', done: false }])}
        >
          <Plus size={14} aria-hidden="true" />
          Add action item
        </button>
      </fieldset>

      {serverError && (
        <div className="notice notice--error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn--secondary" onClick={onDone} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          Save notes
        </button>
      </div>
    </form>
  );
}

/** Meeting notes (shared component). Upcoming meetings show the agenda only. */
export function MeetingNotesView({ meeting }: { meeting: Meeting }) {
  const { readOnly } = useStore();
  const [editing, setEditing] = useState(false);
  const upcoming = isUpcoming(meeting);
  const hasNotes = meeting.notes.length + meeting.decisions.length + meeting.actions.length > 0;

  return (
    <article>
      <header className="page-header">
        <div>
          <div className="page-header__title">
            <h1 className="t-h1">{meeting.title}</h1>
            {upcoming && <span className="chip chip--status chip--ongoing">Upcoming</span>}
          </div>
          <p className="muted row wrap" style={{ gap: 16 }}>
            <span className="row" style={{ gap: 4 }}>
              <Clock size={14} aria-hidden="true" /> {fmtDay(meeting.date)} · {fmtTimeRange(meeting.time, meeting.duration)}
            </span>
            <span className="row" style={{ gap: 4 }}>
              <MapPin size={14} aria-hidden="true" /> {meeting.location}
            </span>
          </p>
        </div>
        {!readOnly && !editing && (
          <button
            type="button"
            className={`btn ${hasNotes ? 'btn--secondary' : 'btn--primary'}`}
            onClick={() => setEditing(true)}
          >
            <NotebookPen size={16} aria-hidden="true" />
            {hasNotes ? 'Edit notes' : 'Add notes'}
          </button>
        )}
      </header>

      <div className="grid-12">
        <div className="col-8">
          {meeting.purpose && (upcoming || !hasNotes) && (
            <section className="section">
              <h2 className="t-h3">Purpose</h2>
              <p className="prose">{meeting.purpose}</p>
            </section>
          )}

          {editing ? (
            <section className="section" aria-label="Edit meeting notes">
              <MeetingNotesForm meeting={meeting} onDone={() => setEditing(false)} />
            </section>
          ) : (
            <>
              {meeting.agenda.length > 0 && (
                <section className="section" aria-labelledby="mt-agenda">
                  <h2 className="t-h3" id="mt-agenda">
                    Agenda
                  </h2>
                  <ol className="ordered">
                    {meeting.agenda.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ol>
                </section>
              )}

              {!hasNotes ? (
                <section className="section">
                  <div className="note note--empty">
                    {upcoming
                      ? 'Notes, decisions and action items will appear here once someone adds them, during or after the meeting.'
                      : 'No notes were taken for this meeting yet.'}
                  </div>
                </section>
              ) : (
                <>
                  {meeting.notes.length > 0 && (
                    <section className="section" aria-labelledby="mt-notes">
                      <h2 className="t-h3" id="mt-notes">
                        Discussion notes
                      </h2>
                      <ul className="bullets">
                        {meeting.notes.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {meeting.decisions.length > 0 && (
                    <section className="section" aria-labelledby="mt-decisions">
                      <h2 className="t-h3" id="mt-decisions">
                        Decisions
                      </h2>
                      <div className="stack-1">
                        {meeting.decisions.map((d) => (
                          <DecisionNote key={d} date={meeting.date} kind="meeting" source={meeting.title}>
                            {d}
                          </DecisionNote>
                        ))}
                      </div>
                    </section>
                  )}

                  {meeting.actions.length > 0 && (
                    <section className="section" aria-labelledby="mt-actions">
                      <h2 className="t-h3" id="mt-actions">
                        Action items{' '}
                        <span className="count-pill">
                          {meeting.actions.filter((a) => !a.done).length} open
                        </span>
                      </h2>
                      <ActionItemList meeting={meeting} />
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <aside className="col-4" aria-label="Meeting details">
          <div className="card card--surface">
            <dl className="meta-list">
              <div>
                <dt>Date</dt>
                <dd>
                  {fmtDate(meeting.date)} · {fmtTimeRange(meeting.time, meeting.duration)}
                </dd>
              </div>
              <div>
                <dt>Attendees</dt>
                <dd className="stack-1">
                  {meeting.attendees.map((id) => (
                    <div key={id}>
                      <PersonChip id={id} />
                    </div>
                  ))}
                </dd>
              </div>
              <div>
                <dt>Linked experiments</dt>
                <dd className="chips">
                  {meeting.experiments.length ? (
                    meeting.experiments.map((id) => <ExperimentChip key={id} id={id} />)
                  ) : (
                    <span className="muted">None</span>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </article>
  );
}
