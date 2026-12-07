import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Link, useNavigate } from '../lib/router';
import { CalendarX, Database, Plus, UserPlus } from 'lucide-react';
import { fmtDate } from '../lib/format';
import { useLookups, useStore } from '../store';
import { Page } from '../components/AppShell';
import { Modal } from '../components/overlays';
import { Avatar, AvatarStack, EmptyState, ExperimentChip, InvitedChip, PageHeader, PersonChip } from '../components/ui';
import { DatasetDetailView } from '../views/DatasetDetailView';
import { MeetingNotesView } from '../views/MeetingNotesView';
import { MemberDetailView } from '../views/MemberDetailView';
import { InviteMemberForm, NewDatasetForm, ScheduleMeetingForm } from '../views/forms';
import { NotFound } from './NotFound';
import { fmtTimeRange, isUpcoming, toMinutes } from '../lib/time';

function useAutoClearHighlight() {
  const { highlight, clearHighlight } = useStore();
  useEffect(() => {
    if (!highlight) return;
    const t = window.setTimeout(clearHighlight, 6000);
    return () => window.clearTimeout(t);
  }, [highlight, clearHighlight]);
  return highlight;
}

/* ================================================================ Datasets */

export function DatasetsPage() {
  const navigate = useNavigate();
  const { experimentsUsing, personById } = useLookups();
  const { datasets, readOnly, toast } = useStore();
  const highlight = useAutoClearHighlight();
  const [open, setOpen] = useState(false);
  return (
    <Page crumbs={[{ label: 'Datasets' }]} title="Datasets">
      <PageHeader
        title="Datasets"
        subtitle="Every dataset in the project and the experiments that used it."
        action={
          readOnly ? undefined : (
            <button type="button" className="btn btn--primary" onClick={() => setOpen(true)} aria-haspopup="dialog">
              <Plus size={16} aria-hidden="true" />
              New dataset
            </button>
          )
        }
      />
      {datasets.length === 0 ? (
        <div className="card">
          <EmptyState title="No datasets yet" icon={<Database size={20} aria-hidden="true" />}>
            <span style={{ display: 'block', marginBottom: 12 }}>
              Add the data this project trains on. Experiments then link to it, and this page shows which runs used it.
            </span>
            {!readOnly && (
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setOpen(true)}>
                <Plus size={14} aria-hidden="true" /> New dataset
              </button>
            )}
          </EmptyState>
        </div>
      ) : (
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Dataset</th>
              <th scope="col">Description</th>
              <th scope="col">Location</th>
              <th scope="col">Added by</th>
              <th scope="col">Used by</th>
            </tr>
          </thead>
          <tbody>
            {datasets.map((d) => (
              <tr
                key={d.id}
                className={`is-clickable${highlight === d.id ? ' is-new' : ''}`}
                onClick={() => navigate(`/datasets/${d.id}`)}
              >
                <td className="cell-nowrap">
                  <Link to={`/datasets/${d.id}`} className="row-title" onClick={(e) => e.stopPropagation()}>
                    {d.name}
                  </Link>
                </td>
                <td className="cell-muted">{d.description}</td>
                <td>
                  <span className="mono muted">{d.location}</span>
                </td>
                <td>{personById(d.addedBy) && <PersonChip id={d.addedBy} />}</td>
                <td>
                  <div className="chips">
                    {experimentsUsing(d.id).map((e) => (
                      <ExperimentChip key={e.id} id={e.id} />
                    ))}
                    {experimentsUsing(d.id).length === 0 && <span className="t-small muted">Not used yet</span>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {open && (
        <Modal title="New dataset" description="Register the data once; experiments link to it by name." onClose={() => setOpen(false)}>
          <NewDatasetForm
            onCancel={() => setOpen(false)}
            onCreated={(d) => {
              setOpen(false);
              toast(`Dataset ${d.name} added`);
            }}
          />
        </Modal>
      )}
    </Page>
  );
}

export function DatasetPage() {
  const { id = '' } = useParams();
  const { datasetById } = useLookups();
  const d = datasetById(id);
  if (!d) return <NotFound section="Datasets" to="/datasets" />;
  return (
    <Page crumbs={[{ label: 'Datasets', to: '/datasets' }, { label: d.name }]} title={d.name}>
      <DatasetDetailView dataset={d} />
    </Page>
  );
}

/* ================================================================ Meetings */

export function MeetingsPage() {
  const { meetings, toast, readOnly } = useStore();
  const navigate = useNavigate();
  const highlight = useAutoClearHighlight();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(() => params.get('new') === '1' && !readOnly);
  useEffect(() => { if (params.get('new') === '1' && !readOnly) setOpen(true); }, [params, readOnly]);
  const close = () => {
    setOpen(false);
    if (params.has('new')) { const next = new URLSearchParams(params); next.delete('new'); setParams(next, { replace: true }); }
  };
  const upcoming = meetings.filter(isUpcoming).sort((a, b) => a.date.localeCompare(b.date) || (toMinutes(a.time) ?? 0) - (toMinutes(b.time) ?? 0));
  const past = meetings.filter((m) => !isUpcoming(m)).sort((a, b) => b.date.localeCompare(a.date));

  const table = (rows: typeof meetings, isPast: boolean) =>
    rows.length === 0 ? (
      <div className="card">
        <EmptyState title={isPast ? 'No past meetings' : 'Nothing scheduled'} icon={<CalendarX size={20} aria-hidden="true" />}>
          {isPast ? 'Notes appear here after each meeting.' : readOnly ? 'This project is archived.' : 'Use Schedule meeting to plan a kickoff.'}
        </EmptyState>
      </div>
    ) : (
    <div className="table-wrap">
      <table className="table" style={{ tableLayout: 'fixed' }}>
        <colgroup>
          <col style={{ width: 112 }} />
          <col style={{ width: 200 }} />
          <col />
          <col style={{ width: 144 }} />
          <col style={{ width: 128 }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Title</th>
            <th scope="col">{isPast ? 'Decision' : 'Time'}</th>
            <th scope="col">Attendees</th>
            <th scope="col" className="cell-right">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr
              key={m.id}
              className={`is-clickable${highlight === m.id ? ' is-new' : ''}`}
              onClick={() => navigate(`/meetings/${m.id}`)}
            >
              <td className="cell-nowrap" style={{ fontWeight: 600 }}>
                {fmtDate(m.date)}
              </td>
              <td className="row-title">{m.title}</td>
              <td className={isPast ? 'cell-clamp' : 'cell-muted'}>{isPast ? m.decisions[0] || 'No decision recorded' : fmtTimeRange(m.time, m.duration)}</td>
              <td>
                <AvatarStack ids={m.attendees} />
              </td>
              <td className="cell-right cell-nowrap">
                <Link to={`/meetings/${m.id}`} className="link" onClick={(e) => e.stopPropagation()}>
                  {isPast ? 'View notes' : 'View agenda'}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <Page crumbs={[{ label: 'Meetings' }]} title="Meetings">
      <PageHeader
        title="Meetings"
        action={
          readOnly ? undefined : (
            <button type="button" className="btn btn--primary" onClick={() => setOpen(true)} aria-haspopup="dialog">
              <Plus size={16} aria-hidden="true" />
              Schedule meeting
            </button>
          )
        }
      />
      <h2 className="t-h2 group-title">
        Upcoming <span className="count-pill">{upcoming.length}</span>
      </h2>
      {table(upcoming, false)}
      <h2 className="t-h2 group-title">
        Past <span className="count-pill">{past.length}</span>
      </h2>
      {table(past, true)}

      {open && (
        <Modal title="Schedule meeting" description="Attendees see it in their upcoming meetings." onClose={close}>
          <ScheduleMeetingForm
            onCancel={close}
            onScheduled={() => {
              close();
              toast('Meeting scheduled');
            }}
          />
        </Modal>
      )}
    </Page>
  );
}

export function MeetingPage() {
  const { id = '' } = useParams();
  const { meetingById } = useLookups();
  const m = meetingById(id);
  if (!m) return <NotFound section="Meetings" to="/meetings" />;
  return (
    <Page crumbs={[{ label: 'Meetings', to: '/meetings' }, { label: `${fmtDate(m.date)} · ${m.title}` }]} title={m.title}>
      <MeetingNotesView meeting={m} />
    </Page>
  );
}

/* ==================================================================== Team */

export function TeamPage() {
  const { members, toast, readOnly } = useStore();
  const { experimentsFor } = useLookups();
  const navigate = useNavigate();
  const highlight = useAutoClearHighlight();
  const [open, setOpen] = useState(false);

  return (
    <Page crumbs={[{ label: 'Team' }]} title="Team">
      <PageHeader
        title="Team"
        subtitle="Who is on the project and what they work on."
        action={
          readOnly ? undefined : (
            <button type="button" className="btn btn--primary" onClick={() => setOpen(true)} aria-haspopup="dialog">
              <UserPlus size={16} aria-hidden="true" />
              Invite member
            </button>
          )
        }
      />
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Member</th>
              <th scope="col">Role</th>
              <th scope="col">Experiments</th>
              <th scope="col">Joined</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr
                key={m.id}
                className={`is-clickable${highlight === m.id ? ' is-new' : ''}`}
                onClick={() => navigate(`/team/${m.id}`)}
              >
                <td>
                  <Link to={`/team/${m.id}`} className="row" onClick={(e) => e.stopPropagation()} style={{ gap: 8 }}>
                    <Avatar initials={m.initials} size={32} invited={m.invited} />
                    <span>
                      <span className="row-title">{m.name}</span>
                      <span className="t-small muted" style={{ display: 'block' }}>
                        {m.email}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="cell-muted">
                  {m.invited ? (
                    <span className="row" style={{ gap: 8 }}>
                      {m.projectRole} <InvitedChip />
                    </span>
                  ) : (
                    m.role
                  )}
                </td>
                <td>
                  <div className="chips">
                    {experimentsFor(m.id).map((e) => (
                      <ExperimentChip key={e.id} id={e.id} />
                    ))}
                    {!experimentsFor(m.id).length && <span className="muted">—</span>}
                  </div>
                </td>
                <td className="cell-muted">{m.invited ? 'Invited today' : fmtDate(m.joined)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <Modal title="Invite member" description="They get an email and see the project once they accept." onClose={() => setOpen(false)}>
          <InviteMemberForm
            onCancel={() => setOpen(false)}
            onSent={(m) => {
              setOpen(false);
              toast(`Invitation sent to ${m.name}`);
            }}
          />
        </Modal>
      )}
    </Page>
  );
}

export function MemberPage() {
  const { id = '' } = useParams();
  const { members } = useStore();
  const m = members.find((x) => x.id === id);
  if (!m) return <NotFound section="Team" to="/team" />;
  return (
    <Page crumbs={[{ label: 'Team', to: '/team' }, { label: m.name }]} title={m.name}>
      <MemberDetailView member={m} />
    </Page>
  );
}
