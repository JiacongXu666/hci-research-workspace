import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { AlertCircle, Archive, ArchiveRestore, Folder, FolderPlus, Lock, MoreHorizontal, SearchX, Settings2, Trash2 } from 'lucide-react';
import type { ProjectData } from '../api';
import { useLab } from '../store';
import { Avatar, EmptyState, StatusChip } from '../components/ui';
import { Field, FillInput, MultiSelect } from '../components/fields';
import { Modal, Toasts } from '../components/overlays';
import { CodeBlock } from '../components/CodeBlock';
import { createProjectSnippet } from '../lib/snippets';
import { fmtDate } from '../lib/format';
import { ThemeMenu } from '../components/ThemeMenu';
import { MiniTimeline } from '../components/MiniTimeline';
import { DemoNotice } from '../components/DemoNotice';

const PRESET_NAME = 'Long-video coherence';
const PRESET_GOAL = 'Measure how well generated videos stay coherent over 30+ seconds.';

/** Lab-level frame (no project yet): the Projects list and its dialogs. */
function LabShell({ children, title }: { children: ReactNode; title: string }) {
  const { people, signedIn } = useLab();
  const me = people.find((p) => p.id === signedIn)!;
  useEffect(() => {
    document.title = `${title} · Lab workspace`;
  }, [title]);
  return (
    <div className="app app--lab">
      <aside className="sidebar" aria-label="Lab navigation">
        <div className="brand">Lab workspace</div>
        <nav className="nav" aria-label="Lab">
          <Link to="/projects" className="nav__item is-active" aria-current="page">
            <Folder size={20} aria-hidden="true" />
            Projects
          </Link>
        </nav>
        <div className="sidebar__user" style={{ cursor: 'default' }}>
          <Avatar initials={me.initials} size={32} />
          <span>
            {me.name}
            <span className="t-small muted">Signed in</span>
          </span>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <nav aria-label="Breadcrumb">
            <ol className="breadcrumb">
              <li>
                <span aria-current="page">{title}</span>
              </li>
            </ol>
          </nav>
          <ThemeMenu />
        </header>
        <DemoNotice />
        <main className="page">{children}</main>
      </div>
      <Toasts />
    </div>
  );
}

/* ---------------------------------------------------------- new project */

function NewProjectForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string, name: string) => void }) {
  const { people, signedIn, createProject } = useLab();
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nameServerError, setNameServerError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const nameError = (submitted && !name.trim() ? 'Give the project a name' : null) ?? nameServerError;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setNameServerError(null);
    setServerError(null);
    if (!name.trim()) {
      document.getElementById('proj-name')?.focus();
      return;
    }
    setBusy(true);
    try {
      const project = await createProject({ name: name.trim(), goal: goal.trim(), members });
      onCreated(project.id, project.name);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if ((err as { field?: string }).field === 'name') {
        setNameServerError(message);
        document.getElementById('proj-name')?.focus();
      } else setServerError(message);
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={submit} noValidate aria-label="New project">
      <Field label="Name" htmlFor="proj-name" error={nameError} help="Shown in the sidebar and used in code: rw.init(&quot;Name&quot;, …).">
        <FillInput
          id="proj-name"
          value={name}
          onChange={(v) => {
            setName(v);
            setNameServerError(null);
          }}
          preset={PRESET_NAME}
          placeholder="e.g. Long-video coherence"
          invalid={!!nameError}
        />
      </Field>
      <Field label="Goal" htmlFor="proj-goal" optional help="One line. It heads the project's Overview.">
        <FillInput id="proj-goal" value={goal} onChange={setGoal} preset={PRESET_GOAL} placeholder="What should this project achieve?" />
      </Field>
      <Field label="Invite people" htmlFor="proj-members" optional help="They join as contributors. You are the project lead.">
        <MultiSelect
          id="proj-members"
          values={members}
          onChange={setMembers}
          options={people.filter((p) => p.id !== signedIn).map((p) => ({ value: p.id, label: p.name, sub: p.role || p.email }))}
          placeholder="Choose lab members"
        />
      </Field>
      <details className="code-hint">
        <summary className="t-small">Prefer the terminal?</summary>
        <CodeBlock language="shell" label="terminal" code={createProjectSnippet(name.trim() || PRESET_NAME)} />
      </details>
      {serverError && (
        <div className="notice notice--error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create project'}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ projects */

/** A project card: the whole card opens the project; ⋯ holds quick actions. */
function ProjectCard({ p, leadName, updated }: { p: ProjectData; leadName: string; updated: string }) {
  const { signedIn, updateProject, toast } = useLab();
  const [menu, setMenu] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const isLead = p.lead === signedIn;
  const isArchived = p.status === 'archived';
  const members = p.members.filter((m) => !m.invited).length;

  useEffect(() => {
    if (!menu) return;
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
    const onDown = (e: MouseEvent) => !wrapRef.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menu]);

  const toggleArchive = async () => {
    setMenu(false);
    try {
      await updateProject(p.id, { status: isArchived ? 'ongoing' : 'archived' });
      toast(
        isArchived ? `${p.name} is active again` : `${p.name} archived`,
        isArchived ? undefined : { label: 'Undo', run: () => updateProject(p.id, { status: 'ongoing' }) },
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className={`project-card${isArchived ? ' project-card--archived' : ''}`}>
      <div className="project-card__map">
        <MiniTimeline experiments={p.experiments} timeline={p.timeline} archived={isArchived} />
      </div>
      <div className="project-card__title">
        <Link to={`/p/${p.id}`} className="t-h3 project-card__link">
          <Folder size={20} aria-hidden="true" />
          {p.name}
        </Link>
        <span className="row" style={{ gap: 6 }}>
          {p.createdInSession && <span className="chip chip--status chip--new">New</span>}
          <StatusChip status={p.status} />
          <span
            className="card-menu"
            ref={wrapRef}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setMenu(false);
            }}
          >
            <button
              type="button"
              className="btn btn--ghost btn--icon card-menu__button"
              aria-haspopup="menu"
              aria-expanded={menu}
              aria-label={`Actions for ${p.name}`}
              onClick={() => setMenu((m) => !m)}
            >
              <MoreHorizontal size={18} aria-hidden="true" />
            </button>
            {menu && (
              <span className="switcher__menu card-menu__list" role="menu">
                <Link to={`/p/${p.id}/project-settings`} role="menuitem" className="switcher__item">
                  <Settings2 size={16} aria-hidden="true" /> Project settings
                </Link>
                {isLead ? (
                  <button type="button" role="menuitem" className="switcher__item" onClick={toggleArchive}>
                    {isArchived ? <ArchiveRestore size={16} aria-hidden="true" /> : <Archive size={16} aria-hidden="true" />}
                    {isArchived ? 'Unarchive' : 'Archive'}
                  </button>
                ) : (
                  <span role="menuitem" aria-disabled="true" className="switcher__item is-disabled">
                    <Lock size={16} aria-hidden="true" />
                    <span>
                      {isArchived ? 'Unarchive' : 'Archive'}
                      <span className="t-small muted" style={{ display: 'block' }}>
                        Only {leadName} (lead)
                      </span>
                    </span>
                  </span>
                )}
                {isLead && isArchived && (
                  <Link to={`/p/${p.id}/project-settings`} role="menuitem" className="switcher__item switcher__item--danger">
                    <Trash2 size={16} aria-hidden="true" /> Delete…
                  </Link>
                )}
              </span>
            )}
          </span>
        </span>
      </div>
      <p className="muted" style={{ marginTop: 8 }}>
        {p.tagline}
      </p>
      <p className="t-small" style={{ marginTop: 8 }}>
        Lead: {leadName} · {members} member{members === 1 ? '' : 's'} · {p.experiments.length} experiment
        {p.experiments.length === 1 ? '' : 's'}
      </p>
      <p className="t-small muted" style={{ marginTop: 4 }}>
        {isArchived && p.archivedAt ? `Archived ${fmtDate(p.archivedAt)}` : `Updated ${fmtDate(updated)}`}
      </p>
    </div>
  );
}

export function ProjectsPage() {
  const { projects, people, toast } = useLab();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const open = params.get('new') === '1';
  const setOpen = (on: boolean) => setParams(on ? { new: '1' } : {}, { replace: true });
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? '—';

  const updated = (p: ProjectData) => p.activity[0]?.date ?? p.createdAt;
  const byUpdated = (x: ProjectData, y: ProjectData) => updated(y).localeCompare(updated(x));
  const active = projects.filter((p) => p.status !== 'archived').sort(byUpdated);
  const archived = projects.filter((p) => p.status === 'archived').sort(byUpdated);

  return (
    <LabShell title="Projects">
      <header className="page-header">
        <div>
          <h1 className="t-h1">Projects</h1>
          <p className="muted">Each project keeps its own experiments, datasets, meetings, team and timeline.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setOpen(true)} aria-haspopup="dialog">
          <FolderPlus size={16} aria-hidden="true" />
          New project
        </button>
      </header>

      <h2 className="t-h2 group-title">
        Active <span className="count-pill">{active.length}</span>
      </h2>
      <div className="project-grid">
        {active.map((p) => (
          <ProjectCard key={p.id} p={p} leadName={nameOf(p.lead)} updated={updated(p)} />
        ))}
        <button type="button" className="project-card project-card--new" onClick={() => setOpen(true)}>
          <FolderPlus size={20} aria-hidden="true" />
          <span className="t-h3">New project</span>
          <span className="t-small muted">Or from code: rw project create "Name"</span>
        </button>
      </div>

      {archived.length > 0 && (
        <>
          <h2 className="t-h2 group-title">
            Archived <span className="count-pill">{archived.length}</span>
          </h2>
          <p className="muted" style={{ marginTop: -4, marginBottom: 12 }}>
            Read-only. Open one to look back, or unarchive it from its menu.
          </p>
          <div className="project-grid">
            {archived.map((p) => (
              <ProjectCard key={p.id} p={p} leadName={nameOf(p.lead)} updated={updated(p)} />
            ))}
          </div>
        </>
      )}

      {open && (
        <Modal title="New project" description="Start an empty workspace for a new line of research." onClose={() => setOpen(false)}>
          <NewProjectForm
            onCancel={() => setOpen(false)}
            onCreated={(id, name) => {
              navigate(`/p/${id}`);
              toast(`Project ${name} created`);
            }}
          />
        </Modal>
      )}
    </LabShell>
  );
}

/** /p/<unknown>: say so, and offer the closest project. */
export function ProjectNotFound({ pid }: { pid: string }) {
  const { projects } = useLab();
  const close = projects.find((p) => p.id.includes(pid.toLowerCase()) || pid.toLowerCase().includes(p.id));
  return (
    <LabShell title="Project not found">
      <div className="card">
        <EmptyState title={`There is no project "${pid}"`} icon={<SearchX size={20} aria-hidden="true" />}>
          {close ? (
            <>
              Did you mean{' '}
              <Link to={`/p/${close.id}`} className="link">
                {close.name}
              </Link>
              ?{' '}
            </>
          ) : null}
          <Link to="/projects" className="link">
            See all projects
          </Link>
        </EmptyState>
      </div>
    </LabShell>
  );
}
