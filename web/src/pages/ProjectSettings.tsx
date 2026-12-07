import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Archive, ArchiveRestore, Lock, Trash2 } from 'lucide-react';
import { useLab, useLookups, useStore } from '../store';
import { Page } from '../components/AppShell';
import { PageHeader } from '../components/ui';
import { Field } from '../components/fields';
import { Modal } from '../components/overlays';
import { fmtDate } from '../lib/format';

/**
 * Project settings: details, archive, delete.
 *
 * Archive is the everyday "we're done" action: reversible, one click, with
 * Undo. Delete is permanent, so it sits in a danger zone behind three
 * safeguards: lead only, the project must be archived first, and the name
 * must be typed to confirm.
 */
export function ProjectSettingsPage() {
  const { project, experiments, meetings, datasets, readOnly, isLead, now } = useStore();
  const { updateProject, toast, reload } = useLab();
  const { personById } = useLookups();
  const navigate = useNavigate();
  const lead = personById(project.lead);
  const leadOnly = `Only ${lead?.name ?? 'the project lead'} (lead) can`;
  const liveRuns = experiments.filter((e) => e.run?.status === 'running' && e.run.heartbeat && now - e.run.heartbeat < 30_000);

  const [name, setName] = useState(project.name);
  const [goal, setGoal] = useState(project.goal);
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const detailsChanged = name.trim() !== project.name || goal.trim() !== project.goal;
  const renamed = name.trim() !== project.name;

  const saveDetails = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setDetailsError('Give the project a name');
    setSavingDetails(true);
    setDetailsError(null);
    try {
      await updateProject(project.id, { name: name.trim(), goal: goal.trim() });
      toast('Project details saved');
    } catch (err) {
      setDetailsError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingDetails(false);
    }
  };

  const setArchived = async (archived: boolean) => {
    setBusy(true);
    try {
      await updateProject(project.id, { status: archived ? 'archived' : 'ongoing' });
      toast(
        archived ? `${project.name} archived` : `${project.name} is active again`,
        archived ? { label: 'Undo', run: () => updateProject(project.id, { status: 'ongoing' }) } : undefined,
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page crumbs={[{ label: 'Project settings' }]} title="Project settings">
      <PageHeader title="Project settings" subtitle={`Details, archiving and deletion for ${project.name}.`} />

      {!isLead && (
        <div className="notice" style={{ marginBottom: 24 }}>
          <Lock size={16} aria-hidden="true" />
          <span>
            {leadOnly} change these settings. You can still read everything{readOnly ? '' : ' and log runs'} in this project.
          </span>
        </div>
      )}

      <div className="stack-3" style={{ maxWidth: 760 }}>
        {/* ------------------------------------------------------ details */}
        <section className="card" aria-labelledby="details-title">
          <h2 className="t-h3" id="details-title" style={{ marginBottom: 16 }}>
            Details
          </h2>
          <form className="form" onSubmit={saveDetails} noValidate>
            <Field
              label="Name"
              htmlFor="ps-name"
              error={detailsError}
              help={
                renamed
                  ? `Scripts that call rw.init("${project.name}") will need the new name. Links keep working.`
                  : 'Used in code as rw.init("Name", …).'
              }
            >
              <input
                id="ps-name"
                className={`input${detailsError ? ' is-error' : ''}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!isLead || readOnly}
              />
            </Field>
            <Field label="Goal" htmlFor="ps-goal" optional>
              <input
                id="ps-goal"
                className="input"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                disabled={!isLead || readOnly}
                placeholder="One line on what the project should achieve"
              />
            </Field>
            {isLead && !readOnly && (
              <div className="form-actions">
                <button type="submit" className="btn btn--primary" disabled={!detailsChanged || savingDetails}>
                  {savingDetails ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            )}
          </form>
        </section>

        {/* ------------------------------------------------------ archive */}
        <section className="card" aria-labelledby="archive-title">
          <div className="settings-row">
            <div>
              <h2 className="t-h3" id="archive-title">
                {readOnly ? 'This project is archived' : 'Archive this project'}
              </h2>
              {readOnly ? (
                <p className="muted">
                  Archived{project.archivedAt ? ` on ${fmtDate(project.archivedAt)}` : ''}. Everything stays readable;
                  nothing new can be added. Unarchive to log runs again.
                </p>
              ) : (
                <ul className="bullets muted settings-list">
                  <li>Everything stays readable: experiments, curves, decisions, meetings.</li>
                  <li>Nothing new can start: no new experiments, edits, meetings or invites, from the web or from code.</li>
                  <li>It moves to the Archived group on the Projects page. You can unarchive at any time.</li>
                  {liveRuns.length > 0 && (
                    <li className="settings-warn">
                      {liveRuns.length} run{liveRuns.length === 1 ? ' is' : 's are'} still training (
                      {liveRuns.map((e) => e.id).join(', ')}). {liveRuns.length === 1 ? 'It' : 'They'} can finish, but no new
                      runs can start.
                    </li>
                  )}
                </ul>
              )}
            </div>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setArchived(!readOnly)}
              disabled={!isLead || busy}
              title={!isLead ? `${leadOnly} ${readOnly ? 'unarchive' : 'archive'} this project.` : undefined}
            >
              {readOnly ? <ArchiveRestore size={16} aria-hidden="true" /> : <Archive size={16} aria-hidden="true" />}
              {readOnly ? 'Unarchive project' : 'Archive project'}
            </button>
          </div>
        </section>

        {/* ------------------------------------------------------- delete */}
        <section className="card card--danger" aria-labelledby="delete-title">
          <div className="settings-row">
            <div>
              <h2 className="t-h3" id="delete-title">
                Delete this project
              </h2>
              <p className="muted">
                Permanently removes {experiments.length} experiment{experiments.length === 1 ? '' : 's'} with their training
                curves, {datasets.length} dataset record{datasets.length === 1 ? '' : 's'} and {meetings.length} meeting
                {meetings.length === 1 ? '' : 's'}. This can't be undone.
              </p>
              {!readOnly && isLead && <p className="t-small settings-hint">Archive the project first. Archived projects can be deleted.</p>}
              {!isLead && <p className="t-small settings-hint">{leadOnly} delete this project.</p>}
            </div>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => setDeleting(true)}
              disabled={!isLead || !readOnly}
              aria-haspopup="dialog"
            >
              <Trash2 size={16} aria-hidden="true" />
              Delete project…
            </button>
          </div>
        </section>
      </div>

      {deleting && (
        <DeleteProjectDialog
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            const name = project.name;
            navigate('/projects');
            reload();
            toast(`${name} deleted`);
          }}
        />
      )}
    </Page>
  );
}

function DeleteProjectDialog({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => void }) {
  const { project, experiments, meetings, datasets } = useStore();
  const { deleteProject } = useLab();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed === project.name;
  const runs = experiments.filter((e) => e.run).length;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!matches) return;
    setBusy(true);
    try {
      await deleteProject(project.id, typed);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={`Delete ${project.name}?`} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <div className="notice notice--error">
          <AlertTriangle size={16} aria-hidden="true" />
          <div>
            <strong>This permanently deletes:</strong>
            <ul className="bullets" style={{ marginTop: 4 }}>
              <li>
                {experiments.length} experiment{experiments.length === 1 ? '' : 's'}
                {runs ? `, including ${runs} training run${runs === 1 ? '' : 's'} and their curves` : ''}
              </li>
              <li>
                {datasets.length} dataset record{datasets.length === 1 ? '' : 's'} (the files on disk are not touched)
              </li>
              <li>
                {meetings.length} meeting{meetings.length === 1 ? '' : 's'}, decisions and the activity history
              </li>
            </ul>
            <p style={{ marginTop: 8 }}>It can't be undone. To keep the record but stop new work, leave the project archived.</p>
          </div>
        </div>
        <Field label={`Type "${project.name}" to confirm`} htmlFor="del-confirm" error={error}>
          <input
            id="del-confirm"
            className="input"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            data-autofocus
            placeholder={project.name}
          />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            Keep project
          </button>
          <button type="submit" className="btn btn--danger" disabled={!matches || busy}>
            {busy ? 'Deleting…' : 'Delete project'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
