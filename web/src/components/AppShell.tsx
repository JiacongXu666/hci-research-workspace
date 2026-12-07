import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Link, NavLink, useNavigate } from '../lib/router';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  Check,
  ChevronsUpDown,
  FolderPlus,
  LayoutList,
  Database,
  FlaskConical,
  GitBranch,
  LayoutGrid,
  Sparkles,
  Search,
  Settings2,
  TerminalSquare,
  Users,
  Menu,
  X,
} from 'lucide-react';
import { SIGNED_IN } from '../data/content';
import { useLab, useLookups, useStore } from '../store';
import { Avatar } from './ui';
import { Toasts } from './overlays';
import { AskAIPanel } from '../views/AskAIPanel';
import { SearchPalette } from './SearchPalette';
import { ThemeMenu } from './ThemeMenu';
import { useFocusTrap } from './overlays';
import { DemoNotice } from './DemoNotice';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/timeline', label: 'Timeline', icon: GitBranch },
  { to: '/experiments', label: 'Experiments', icon: FlaskConical },
  { to: '/datasets', label: 'Datasets', icon: Database },
  { to: '/meetings', label: 'Meetings', icon: Calendar },
  { to: '/team', label: 'Team', icon: Users },
];

/** Sidebar project switcher: jump between projects, see all, or start a new one. */
function ProjectSwitcher() {
  const { project } = useStore();
  const { projects } = useLab();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[aria-current="true"], a')?.focus();
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const close = () => setOpen(false);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      buttonRef.current?.focus();
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('a') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[e.key === 'ArrowDown' ? Math.min(i + 1, items.length - 1) : Math.max(i - 1, 0)]?.focus();
  };

  return (
    <div className="switcher" ref={wrapRef} onKeyDown={onKey}>
      <button
        ref={buttonRef}
        type="button"
        className="project-switch"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Project: ${project.name}. Switch project`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="project-switch__name">{project.name}</span>
        <ChevronsUpDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="switcher__menu" role="menu" ref={menuRef}>
          {[
            { label: 'Projects', items: projects.filter((p) => p.status !== 'archived') },
            { label: 'Archived', items: projects.filter((p) => p.status === 'archived') },
          ]
            .filter((g) => g.items.length)
            .map((g) => (
              <div key={g.label} role="group" aria-label={g.label}>
                <p className="switcher__label">{g.label}</p>
                {g.items.map((p) => (
                  <Link
                    key={p.id}
                    to={`/p/${p.id}`}
                    role="menuitem"
                    className={`switcher__item${p.status === 'archived' ? ' is-archived' : ''}`}
                    aria-current={p.id === project.id ? 'true' : undefined}
                    onClick={close}
                  >
                    <span className="switcher__item-name">{p.name}</span>
                    {p.id === project.id && <Check size={16} className="switcher__check" aria-hidden="true" />}
                  </Link>
                ))}
              </div>
            ))}
          <div className="switcher__sep" role="separator" />
          <Link to="/projects" role="menuitem" className="switcher__item" onClick={close}>
            <LayoutList size={16} aria-hidden="true" /> All projects
          </Link>
          <Link to="/projects?new=1" role="menuitem" className="switcher__item" onClick={close}>
            <FolderPlus size={16} aria-hidden="true" /> New project
          </Link>
        </div>
      )}
    </div>
  );
}

function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { personById } = useLookups();
  const drawerRef = useFocusTrap(open, onClose);
  const me = personById(SIGNED_IN)!;
  return (
    <aside className={`sidebar${open ? ' is-open' : ''}`} aria-label="Project navigation" ref={drawerRef} role={open ? 'dialog' : undefined} aria-modal={open || undefined}>
      <div className="workspace-brand"><span>Research workspace</span><span className="version-mark">D</span></div>
      <button type="button" className="btn btn--ghost btn--icon sidebar-close" onClick={onClose} aria-label="Close navigation"><X size={20} aria-hidden="true" /></button>
      <Link to="/projects" className="sidebar__back">
        <ArrowLeft size={12} aria-hidden="true" /> All projects
      </Link>
      <ProjectSwitcher />
      <nav className="nav" aria-label="Sections">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav__item${isActive ? ' is-active' : ''}`}>
            <Icon size={20} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
      <nav className="nav sidebar__foot" aria-label="Project tools">
        <NavLink to="/project-settings" className={({ isActive }) => `nav__item${isActive ? ' is-active' : ''}`}>
          <Settings2 size={20} aria-hidden="true" />
          Project settings
        </NavLink>
        <NavLink to="/settings" className={({ isActive }) => `nav__item${isActive ? ' is-active' : ''}`}>
          <TerminalSquare size={20} aria-hidden="true" />
          API key &amp; SDK
        </NavLink>
      </nav>
      <Link to={`/team/${me.id}`} className="sidebar__user" aria-label={`Signed in as ${me.name}`}>
        <Avatar initials={me.initials} size={32} />
        <span>
          {me.name}
          <span className="t-small muted">Signed in</span>
        </span>
      </Link>
    </aside>
  );
}

export function Layout() {
  const { pathname } = useLocation();
  const { searchOpen, setSearchOpen } = useStore();
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => { setNavOpen(false); }, [pathname]);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 901px)');
    const close = () => { if (media.matches) setNavOpen(false); };
    media.addEventListener('change', close);
    return () => media.removeEventListener('change', close);
  }, []);
  // ⌘K / Ctrl+K opens project search from anywhere in the project.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [setSearchOpen]);
  // Each route starts at the top of the page, like a new frame.
  useEffect(() => {
    document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);

  return (
    <div className="app">
      <button type="button" className="skip-link" onClick={() => document.getElementById('content')?.focus()}>Skip to content</button>
      <button type="button" className="btn btn--secondary btn--icon mobile-nav-toggle" onClick={() => setNavOpen(true)} aria-label="Open navigation" aria-expanded={navOpen}><Menu size={20} aria-hidden="true" /></button>
      {navOpen && <div className="mobile-nav-scrim" onMouseDown={() => setNavOpen(false)} aria-hidden="true" />}
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="main">
        <Outlet />
      </div>
      <AskAIPanel />
      {searchOpen && <SearchPalette onClose={() => setSearchOpen(false)} />}
      <Toasts />
    </div>
  );
}

export interface Crumb {
  label: string;
  to?: string;
}

/** Top bar: Back + breadcrumb on the left, Ask AI on the right. */
function TopBar({ crumbs, showBack }: { crumbs: Crumb[]; showBack: boolean }) {
  const navigate = useNavigate();
  const { setAiOpen, setSearchOpen, project } = useStore();
  const parent = [...crumbs].reverse().find((c) => c.to)?.to ?? '/';

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(parent);
  };

  return (
    <header className="topbar">
      <div className="topbar__left">
        {showBack && (
          <button type="button" className="btn btn--secondary btn--sm" onClick={goBack}>
            <ArrowLeft size={16} aria-hidden="true" />
            Back
          </button>
        )}
        <nav aria-label="Breadcrumb">
          <ol className="breadcrumb">
            {crumbs.map((c, i) => {
              const last = i === crumbs.length - 1;
              return (
                <Fragment key={`${c.label}-${i}`}>
                  {i > 0 && (
                    <li className="breadcrumb__sep" aria-hidden="true">
                      /
                    </li>
                  )}
                  <li>
                    {last || !c.to ? (
                      <span aria-current={last ? 'page' : undefined}>{c.label}</span>
                    ) : (
                      <Link to={c.to}>{c.label}</Link>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </nav>
      </div>
      <div className="topbar__right">
        <button
          type="button"
          className="search-trigger"
          onClick={() => setSearchOpen(true)}
          aria-haspopup="dialog"
          aria-label={`Search ${project.name}`}
          aria-keyshortcuts={IS_MAC ? 'Meta+K' : 'Control+K'}
        >
          <Search size={16} aria-hidden="true" />
          <span className="search-trigger__label">Search {project.name}</span>
          <kbd className="kbd" aria-hidden="true">
            {IS_MAC ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>
        <ThemeMenu />
        <button type="button" className="btn btn--secondary btn--ai" onClick={() => setAiOpen(true)} aria-haspopup="dialog" aria-label="Open project assistant">
          <Sparkles size={16} aria-hidden="true" />
          <span className="assistant-trigger-label">Project assistant</span>
        </button>
      </div>
    </header>
  );
}

/** Shown on every page of an archived (read-only) project. */
function ArchivedBanner() {
  const { project, readOnly, isLead, members } = useStore();
  const { updateProject, toast } = useLab();
  const [busy, setBusy] = useState(false);
  if (!readOnly) return null;
  const lead = members.find((m) => m.id === project.lead);
  const unarchive = async () => {
    setBusy(true);
    try {
      await updateProject(project.id, { status: 'ongoing' });
      toast(`${project.name} is active again`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="archived-banner" role="status">
      <Archive size={16} aria-hidden="true" />
      <span>
        <strong>This project is archived.</strong> Everything is read-only.
        {!isLead && ` Ask ${lead?.name ?? 'the project lead'} to unarchive it.`}
      </span>
      {isLead && (
        <button type="button" className="btn btn--secondary btn--sm" onClick={unarchive} disabled={busy}>
          <ArchiveRestore size={14} aria-hidden="true" />
          Unarchive
        </button>
      )}
    </div>
  );
}

/** Every screen is a Page: identical top bar + 32 px margins. */
export function Page({
  crumbs,
  showBack = true,
  showDemoNotice = true,
  title,
  children,
}: {
  crumbs: Crumb[];
  showBack?: boolean;
  showDemoNotice?: boolean;
  title: string;
  children: ReactNode;
}) {
  const projectName = useStore().project.name;
  useEffect(() => {
    document.title = `${title} · ${projectName}`;
  }, [title, projectName]);
  return (
    <>
      <TopBar crumbs={crumbs} showBack={showBack} />
      {showDemoNotice && <DemoNotice />}
      <ArchivedBanner />
      <main className="page" id="content" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
