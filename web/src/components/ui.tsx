import { type ReactNode } from 'react';
import { Link } from '../lib/router';
import { Calendar, Database, FileText, FlaskConical, Inbox } from 'lucide-react';
import type { DecisionKind, Status } from '../data/content';
import { fmtDate } from '../lib/format';
import { useLookups } from '../store';

/* ------------------------------------------------------------ Status */

const STATUS_LABEL: Record<Status, string> = {
  ongoing: 'Ongoing',
  completed: 'Completed',
  archived: 'Archived',
};

export const STATUS_COLOR: Record<Status, string> = {
  ongoing: 'var(--color-ongoing)',
  completed: 'var(--color-completed)',
  archived: 'var(--color-archived)',
};

export function StatusChip({ status }: { status: Status }) {
  return <span className={`chip chip--status chip--${status}`}>{STATUS_LABEL[status]}</span>;
}

export function InvitedChip() {
  return <span className="chip chip--status chip--invited">Invited</span>;
}

/* ------------------------------------------------------------ People */

export function Avatar({
  initials,
  size = 24,
  invited,
}: {
  initials: string;
  size?: 24 | 32 | 48;
  invited?: boolean;
}) {
  const cls = ['avatar', size !== 24 && `avatar--${size}`, invited && 'avatar--invited'].filter(Boolean).join(' ');
  return (
    <span className={cls} aria-hidden="true">
      {initials}
    </span>
  );
}

/** Person chip: avatar + name. Links to the member's page in Team. */
export function PersonChip({ id, link = true }: { id: string; link?: boolean }) {
  const { personById } = useLookups();
  const p = personById(id);
  if (!p) return null;
  const inner = (
    <>
      <Avatar initials={p.initials} />
      <span>{p.name}</span>
    </>
  );
  if (!link) return <span className="person">{inner}</span>;
  return (
    <Link
      to={`/team/${p.id}`}
      className="person"
      onClick={(e) => e.stopPropagation()}
      aria-label={`${p.name}, open member page`}
    >
      {inner}
    </Link>
  );
}

export function AvatarStack({ ids }: { ids: string[] }) {
  const { personById } = useLookups();
  const names = ids.map((id) => personById(id)?.name).filter(Boolean).join(', ');
  return (
    <span className="avatar-stack" title={names} aria-label={names} role="img">
      {ids.map((id) => {
        const p = personById(id);
        return p ? <Avatar key={id} initials={p.initials} /> : null;
      })}
    </span>
  );
}

/* --------------------------------------------------- Linked-item chips */

export function ExperimentChip({ id }: { id: string }) {
  return (
    <Link to={`/experiments/${id}`} className="chip chip--link" onClick={(e) => e.stopPropagation()}>
      <FlaskConical size={12} aria-hidden="true" />
      {id}
    </Link>
  );
}

export function DatasetChip({ id }: { id: string }) {
  const { datasetById } = useLookups();
  const d = datasetById(id);
  if (!d) return null;
  return (
    <Link to={`/datasets/${id}`} className="chip chip--link" onClick={(e) => e.stopPropagation()}>
      <Database size={12} aria-hidden="true" />
      {d.name}
    </Link>
  );
}

export function MeetingChip({ id }: { id: string }) {
  const { meetingById } = useLookups();
  const m = meetingById(id);
  if (!m) return null;
  return (
    <Link to={`/meetings/${id}`} className="chip chip--link" onClick={(e) => e.stopPropagation()}>
      <Calendar size={12} aria-hidden="true" />
      {fmtDate(m.date)} · {m.title}
    </Link>
  );
}

export function TagChip({ label }: { label: string }) {
  return <span className="chip chip--tag">{label}</span>;
}

/* ------------------------------------------------------ Decision note */

export function DecisionNote({
  date,
  kind,
  source,
  children,
  to,
  cta,
}: {
  date: string;
  kind: DecisionKind | 'meeting';
  source: string;
  children: ReactNode;
  to?: string;
  cta?: string;
}) {
  const body = (
    <>
      <div className="note__meta">
        <FileText size={14} aria-hidden="true" />
        <span>
          {fmtDate(date)} · {source}
        </span>
      </div>
      <div className="note__text">{children}</div>
      {to && cta && <span className="note__go">{cta} →</span>}
    </>
  );
  if (to)
    return (
      <Link to={to} className={`note note--${kind}`}>
        {body}
      </Link>
    );
  return <div className={`note note--${kind}`}>{body}</div>;
}

/* ------------------------------------------------------------- Misc */

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty__icon">{icon ?? <Inbox size={20} aria-hidden="true" />}</span>
      <strong>{title}</strong>
      {children && <span className="t-small">{children}</span>}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  badge,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <div className="page-header__title">
          <h1 className="t-h1">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
