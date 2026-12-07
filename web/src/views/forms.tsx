import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, AlertTriangle, CalendarCheck } from 'lucide-react';
import { DURATIONS, fmtDuration, fmtTimeRange, localDate, overlapping, TIME_SLOTS } from '../lib/time';
import { fmtDate, fmtDay } from '../lib/format';
import { presets, roles, SIGNED_IN, type Role } from '../data/content';
import { useStore } from '../store';
import { Checkbox, Field, FillInput, MultiSelect, Select } from '../components/fields';
import type { Dataset, Experiment, Meeting } from '../data/content';
import { CodeBlock } from '../components/CodeBlock';
import { registerDatasetSnippet } from '../lib/snippets';
import type { Member } from '../store';

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="notice notice--error" role="alert">
      <AlertCircle size={16} aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

/* ===================================================== New experiment */

export interface ExperimentDraft {
  name: string;
  follows: string | null;
  datasets: string[];
  motivation: string;
  tags: string[];
}

export function NewExperimentForm({
  onCancel,
  onCreated,
  onDraftChange,
  initialFollows = null,
}: {
  /** Pre-fills Follows ("Branch out from here" on an experiment page). */
  initialFollows?: string | null;
  onCancel: () => void;
  onCreated: (exp: Experiment) => void;
  /** Lets the page mirror the form as an equivalent `rw.init(...)` snippet. */
  onDraftChange?: (draft: ExperimentDraft) => void;
}) {
  const { experiments, addExperiment, members, datasets } = useStore();
  const [name, setName] = useState('');
  const [follows, setFollows] = useState<string | null>(
    initialFollows && experiments.some((x) => x.id === initialFollows) ? initialFollows : null,
  );
  const [ds, setDs] = useState<string[]>([]);
  const [motivation, setMotivation] = useState('');
  const [owner, setOwner] = useState(SIGNED_IN);
  const [tags, setTags] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const tagList = tags
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  useEffect(() => {
    onDraftChange?.({ name, follows, datasets: ds, motivation, tags: tagList });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, follows, ds, motivation, tags]);

  const nameError = submitted && !name.trim() ? 'Give the experiment a name' : null;
  const motivationError =
    submitted && !motivation.trim() ? 'Add a motivation so others know why this was run' : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!name.trim() || !motivation.trim()) {
      document.getElementById(!name.trim() ? 'exp-name' : 'exp-motivation')?.focus({ preventScroll: false });
      return;
    }
    setBusy(true);
    setServerError(null);
    try {
      const exp = await addExperiment({
        name: name.trim(),
        follows,
        datasets: ds,
        motivation: motivation.trim(),
        owner,
        tags: tagList,
      });
      onCreated(exp);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const expOptions = [...experiments]
    .sort((a, b) => b.start.localeCompare(a.start))
    .map((x) => ({ value: x.id, label: x.id, sub: x.name }));

  return (
    <form className="form" onSubmit={submit} noValidate aria-label="New experiment">
      <Field label="Name" htmlFor="exp-name" error={nameError}>
        <FillInput
          id="exp-name"
          value={name}
          onChange={setName}
          preset={presets.experimentName}
          placeholder="e.g. Follow-up experiment"
          invalid={!!nameError}
        />
      </Field>

      <Field
        label="Follows"
        htmlFor="exp-follows"
        help={
          expOptions.length
            ? 'The experiment this one builds on. It appears on the timeline as the parent.'
            : undefined
        }
      >
        {expOptions.length ? (
          <Select
            id="exp-follows"
            value={follows}
            onChange={setFollows}
            options={expOptions}
            placeholder="Choose the experiment this builds on"
          />
        ) : (
          <div id="exp-follows" className="input is-readonly muted">
            Nothing yet. This will be the project's first experiment, the start of its timeline.
          </div>
        )}
      </Field>

      <Field label="Datasets" htmlFor="exp-datasets">
        {datasets.length ? (
          <MultiSelect
            id="exp-datasets"
            values={ds}
            onChange={setDs}
            options={datasets.map((d) => ({ value: d.id, label: d.name, sub: d.description }))}
            placeholder="Choose one or more datasets"
          />
        ) : (
          <div id="exp-datasets" className="input is-readonly muted">
            No datasets in this project yet. Add one on the Datasets page, or from code with rw.register_dataset(…).
          </div>
        )}
      </Field>

      <Field label="Motivation" htmlFor="exp-motivation" error={motivationError} help="Why are you running this? Future you and collaborators will thank you.">
        <FillInput
          id="exp-motivation"
          value={motivation}
          onChange={setMotivation}
          preset={presets.experimentMotivation}
          placeholder="Why are you running this?"
          multiline
          invalid={!!motivationError}
        />
      </Field>

      <Field label="Conducted by" htmlFor="exp-owner">
        <Select
          id="exp-owner"
          value={owner}
          onChange={setOwner}
          options={members.filter((m) => !m.invited).map((m) => ({ value: m.id, label: m.name, sub: m.role }))}
          placeholder="Choose who runs it"
        />
      </Field>

      <Field label="Tags" optional htmlFor="exp-tags">
        <FillInput id="exp-tags" value={tags} onChange={setTags} preset={presets.experimentTags} placeholder="Add tags" />
      </Field>

      <FormError message={serverError} />
      <div className="form-actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create experiment'}
        </button>
      </div>
    </form>
  );
}

/* ====================================================== Invite member */

export function InviteMemberForm({ onCancel, onSent }: { onCancel: () => void; onSent: (m: Member) => void }) {
  const { experiments, members, candidates, inviteMember } = useStore();
  const [person, setPerson] = useState<string | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [assign, setAssign] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const available = candidates.filter((c) => !members.some((m) => m.id === c.id));
  const ongoing = experiments.filter((e) => e.status === 'ongoing' && !e.createdInSession);

  const personError = submitted && !person ? 'Choose who to invite' : null;
  const roleError = submitted && !role ? 'Choose a role' : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!person || !role) return;
    setBusy(true);
    try {
      onSent(await inviteMember(person, role, assign));
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={submit} noValidate aria-label="Invite member">
      <Field label="Person" htmlFor="inv-person" error={personError}>
        <Select
          id="inv-person"
          value={person}
          onChange={setPerson}
          options={available.map((c) => ({ value: c.id, label: c.name, sub: c.email }))}
          placeholder="Choose a lab member"
          invalid={!!personError}
        />
      </Field>
      <Field label="Role" htmlFor="inv-role" error={roleError}>
        <Select
          id="inv-role"
          value={role}
          onChange={(v) => setRole(v as Role)}
          options={roles.map((r) => ({
            value: r,
            label: r,
            sub: r === 'Viewer' ? 'Can read everything' : r === 'Contributor' ? 'Can add experiments and notes' : 'Can manage the team',
          }))}
          placeholder="Choose a role"
          invalid={!!roleError}
        />
      </Field>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field__label" style={{ marginBottom: 6 }}>
          Assign to experiments
        </legend>
        {ongoing.map((e) => (
          <Checkbox
            key={e.id}
            checked={assign.includes(e.id)}
            onChange={(on) => setAssign((a) => (on ? [...a, e.id] : a.filter((x) => x !== e.id)))}
          >
            {e.id} · {e.name}
          </Checkbox>
        ))}
      </fieldset>
      <FormError message={serverError} />
      <div className="form-actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Sending…' : 'Send invite'}
        </button>
      </div>
    </form>
  );
}

/* ==================================================== Schedule meeting */

export function ScheduleMeetingForm({ onCancel, onScheduled }: { onCancel: () => void; onScheduled: (m: Meeting) => void }) {
  const { experiments, members, meetings, scheduleMeeting, now } = useStore();
  const today = localDate(now);
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState<string | null>('10:00 AM');
  const [duration, setDuration] = useState<string | null>('60');
  const [location, setLocation] = useState('');
  const [attendees, setAttendees] = useState<string[]>([]);
  const [linked, setLinked] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const titleError = submitted && !title.trim() ? 'Give the meeting a title' : null;
  const dateError = !submitted
    ? null
    : !date
      ? 'Pick a date'
      : date < today
        ? `Pick ${fmtDate(today)} or later`
        : null;
  const timeError = submitted && !time ? 'Pick a start time' : null;
  const minutes = Number(duration ?? 60);
  const clashes = date && time ? overlapping(meetings, date, time, minutes) : [];
  const attendeesError = submitted && !attendees.length ? 'Add at least one attendee' : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!title.trim() || !date || date < today || !time || !attendees.length) return;
    setBusy(true);
    try {
      onScheduled(
        await scheduleMeeting({
          title: title.trim(),
          purpose: purpose.trim(),
          date,
          time: time!,
          duration: minutes,
          location: location.trim() || 'Lab meeting room',
          attendees,
          experiments: linked,
        }),
      );
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={submit} noValidate aria-label="Schedule meeting">
      <Field label="Title" htmlFor="mt-title" error={titleError}>
        <FillInput id="mt-title" value={title} onChange={setTitle} preset={presets.meetingTitle} placeholder="e.g. Kickoff" invalid={!!titleError} />
      </Field>
      <Field label="Purpose" htmlFor="mt-purpose">
        <FillInput id="mt-purpose" value={purpose} onChange={setPurpose} preset={presets.meetingPurpose} placeholder="What should this meeting decide?" multiline />
      </Field>
      <div className="when-row">
        <Field label="Date" htmlFor="mt-date" error={dateError}>
          <input
            id="mt-date"
            type="date"
            className={`input${dateError ? ' is-error' : ''}`}
            value={date}
            min={today}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={!!dateError || undefined}
            aria-describedby={dateError ? 'mt-date-error' : 'mt-when-summary'}
          />
        </Field>
        <Field label="Start" htmlFor="mt-time" error={timeError}>
          <Select id="mt-time" value={time} onChange={setTime} options={TIME_SLOTS.map((t) => ({ value: t, label: t }))} placeholder="Time" invalid={!!timeError} />
        </Field>
        <Field label="Length" htmlFor="mt-duration">
          <Select
            id="mt-duration"
            value={duration}
            onChange={setDuration}
            options={DURATIONS.map((d) => ({ value: String(d), label: fmtDuration(d) }))}
            placeholder="Length"
          />
        </Field>
      </div>
      <p className="when-summary" id="mt-when-summary" aria-live="polite">
        {date && time ? (
          <>
            <CalendarCheck size={14} aria-hidden="true" /> {fmtDay(date)} · {fmtTimeRange(time, minutes)}
          </>
        ) : (
          'Pick a date and a start time.'
        )}
      </p>
      {clashes.length > 0 && (
        <div className="notice notice--warning" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            Overlaps with{' '}
            {clashes.map((m, i) => (
              <span key={m.id}>
                {i > 0 && ', '}
                <b className="notice__em">{m.title}</b> ({fmtTimeRange(m.time, m.duration ?? 60)})
              </span>
            ))}
            . You can still schedule it.
          </span>
        </div>
      )}
      <Field label="Location or link" htmlFor="mt-loc">
        <FillInput id="mt-loc" value={location} onChange={setLocation} preset={presets.meetingLocation} placeholder="Room or video link" />
      </Field>
      <Field label="Attendees" htmlFor="mt-attendees" error={attendeesError}>
        <MultiSelect
          id="mt-attendees"
          values={attendees}
          onChange={setAttendees}
          options={members.map((m) => ({ value: m.id, label: m.name, sub: m.invited ? 'Invited' : m.role }))}
          placeholder="Choose people"
        />
      </Field>
      <Field label="Link experiments" optional htmlFor="mt-exps">
        <MultiSelect
          id="mt-exps"
          values={linked}
          onChange={setLinked}
          options={[...experiments]
            .sort((a, b) => b.start.localeCompare(a.start))
            .map((x) => ({ value: x.id, label: x.id, sub: x.name }))}
          placeholder="Choose experiments to discuss"
        />
      </Field>
      <FormError message={serverError} />
      <div className="form-actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Scheduling…' : 'Schedule meeting'}
        </button>
      </div>
    </form>
  );
}

/* ======================================================== New dataset */

export function NewDatasetForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (d: Dataset) => void;
}) {
  const { addDataset, project } = useStore();
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [size, setSize] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nameServerError, setNameServerError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const nameError = (submitted && !name.trim() ? 'Give the dataset a name' : null) ?? nameServerError;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setNameServerError(null);
    setServerError(null);
    if (!name.trim()) {
      document.getElementById('ds-name')?.focus();
      return;
    }
    setBusy(true);
    try {
      onCreated(await addDataset({ name: name.trim(), location: location.trim(), description: description.trim(), size: size.trim() }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if ((err as { field?: string }).field === 'name') {
        setNameServerError(message);
        document.getElementById('ds-name')?.focus();
      } else setServerError(message);
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={submit} noValidate aria-label="New dataset">
      <Field label="Name" htmlFor="ds-name" error={nameError} help="Experiments link to it by this name, e.g. datasets=[&quot;Name&quot;].">
        <FillInput
          id="ds-name"
          value={name}
          onChange={(v) => {
            setName(v);
            setNameServerError(null);
          }}
          preset={presets.datasetName}
          placeholder="e.g. Kinetics-700 subset"
          invalid={!!nameError}
        />
      </Field>
      <Field label="Location" htmlFor="ds-location" optional help="Where the files live: a path, bucket or URL. Only the location is stored, not the data.">
        <FillInput id="ds-location" value={location} onChange={setLocation} preset={presets.datasetLocation} placeholder="/data/…" />
      </Field>
      <Field label="Description" htmlFor="ds-description" optional>
        <FillInput
          id="ds-description"
          value={description}
          onChange={setDescription}
          preset={presets.datasetDescription}
          placeholder="What's in it, in one line"
        />
      </Field>
      <Field label="Size" htmlFor="ds-size" optional>
        <FillInput id="ds-size" value={size} onChange={setSize} preset={presets.datasetSize} placeholder="e.g. 160 GB" />
      </Field>
      <details className="code-hint">
        <summary className="t-small">Prefer code?</summary>
        <CodeBlock
          label="train.py"
          code={registerDatasetSnippet(project.name, { name: name.trim(), location: location.trim(), description: description.trim(), size: size.trim() })}
        />
      </details>
      <FormError message={serverError} />
      <div className="form-actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Adding…' : 'Add dataset'}
        </button>
      </div>
    </form>
  );
}
