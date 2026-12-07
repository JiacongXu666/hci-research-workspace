import { Link } from '../lib/router';
import { ArrowRight, CalendarPlus, FlaskConical, Plus, TerminalSquare, ClipboardCheck, AlertCircle, CheckSquare } from 'lucide-react';
import { dayNum, fmtDate, monthShort } from '../lib/format';
import { isLive, useLookups, useStore } from '../store';
import { Page } from '../components/AppShell';
import { Avatar, EmptyState, STATUS_COLOR } from '../components/ui';
import { timelineShape } from '../lib/lineage';
import { fmtTimeRange, isUpcoming, localDate, toMinutes } from '../lib/time';
import { needsAttention, needsDecision } from '../lib/experiment';
import { OpenActionItems } from '../views/OpenActionItems';

export function OverviewPage() {
  const { project, experiments, meetings, activity, datasets, now, readOnly, members, signedIn } = useStore();
  const { personById, experimentById, actionsFor } = useLookups();
  const pending = experiments.filter(needsDecision);
  const alerts = experiments.filter((e) => needsAttention(e, now));
  const openActions = actionsFor(signedIn).filter((a) => !a.action.done);
  const ongoing = experiments.filter((e) => e.status === 'ongoing').length;
  const liveCount = experiments.filter((e) => isLive(e, now)).length;
  const upcoming = meetings.filter(isUpcoming).sort((a, b) => a.date.localeCompare(b.date) || (toMinutes(a.time) ?? 0) - (toMinutes(b.time) ?? 0));
  const next = upcoming[0];
  const linkedExps = experiments.filter((e) => e.datasets.length > 0).length;
  const main = timelineShape(project.timeline, experiments)
    .main.map((id) => experimentById(id))
    .filter((e): e is NonNullable<typeof e> => !!e);

  return (
    <Page crumbs={[{ label: 'Overview' }]} showBack={false} title="Overview">
      <header className="page-header">
        <div>
          <div className="page-header__title">
            <h1 className="t-h1">{project.name}</h1>
            {project.status === 'archived' && <span className="chip chip--status chip--archived">Archived</span>}
          </div>
          <p className="muted">{project.goal || project.tagline}</p>
        </div>
      </header>

      <div className="stack-3">
        <section className="focus-section" aria-labelledby="focus-title">
          <div className="section__head">
            <h2 id="focus-title" className="t-h3">Your next steps</h2>
            <span className="t-small muted">{localDate(now)} · Project workspace</span>
          </div>
          <div className="focus-grid">
            <Link to="/experiments?status=decision" className="focus-card">
              <ClipboardCheck size={20} aria-hidden="true" />
              <span><strong>{pending.length} need a decision</strong><small>{pending.length ? pending.map((e) => e.id).slice(0, 3).join(', ') : 'No finished runs waiting for review'}</small></span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/experiments?status=attention" className={`focus-card${alerts.length ? ' has-alert' : ''}`}>
              <AlertCircle size={20} aria-hidden="true" />
              <span><strong>{alerts.length} training alerts</strong><small>{alerts.length ? 'Check crashes or missing updates' : 'No crashes or stale connections reported'}</small></span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link to={`/team/${signedIn}`} className="focus-card">
              <CheckSquare size={20} aria-hidden="true" />
              <span><strong>{openActions.length} open action items</strong><small>Assigned to you in meeting notes</small></span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
        <div className="stat-grid">
          <Link to="/experiments" className="stat">
            <span className="stat__label t-label">
              Experiments <ArrowRight size={16} aria-hidden="true" />
            </span>
            <div className="stat__value">{experiments.length}</div>
            <div className="stat__sub">
              {experiments.length ? `${ongoing} ongoing` : 'None yet'}
              {liveCount > 0 && (
                <>
                  {' · '}
                  <span className="live-dot" aria-hidden="true" /> {liveCount} training live
                </>
              )}
            </div>
          </Link>
          <Link to="/datasets" className="stat">
            <span className="stat__label t-label">
              Datasets <ArrowRight size={16} aria-hidden="true" />
            </span>
            <div className="stat__value">{datasets.length}</div>
            <div className="stat__sub">{datasets.length ? `Linked to ${linkedExps} experiments` : 'None yet'}</div>
          </Link>
          <Link to={next ? `/meetings/${next.id}` : '/meetings'} className="stat">
            <span className="stat__label t-label">
              Next meeting <ArrowRight size={16} aria-hidden="true" />
            </span>
            <div className="stat__value">{next ? fmtDate(next.date) : '—'}</div>
            <div className="stat__sub">{next ? next.title : 'Nothing scheduled'}</div>
          </Link>
        </div>

        <section className="card" aria-labelledby="progress-title">
          <div className="card__head">
            <h2 className="t-h3" id="progress-title">
              Project progress
            </h2>
            {main.length > 0 && (
              <Link to="/timeline" className="link link-inline">
                View timeline <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </div>
          {main.length ? (
            <>
              <p className="t-small muted" style={{ marginBottom: 16 }}>
                Main line of the model, from the first baseline to the current runs.
              </p>
              <ol className={`strip${main.length === 1 ? ' strip--single' : ''}`} aria-label="Main line">
                {main.map((e) => (
                  <li
                    key={e.id}
                    className="strip__point"
                    style={{ ['--dot' as string]: STATUS_COLOR[e.status] }}
                    aria-label={`${e.id}, ${fmtDate(e.start)}, ${e.status}`}
                  >
                    <Link to={`/experiments/${e.id}`} className="strip__link">
                    <span className="strip__dot" aria-hidden="true" />
                    <span className="t-label" style={{ fontWeight: 600 }}>
                      {e.id}
                    </span>
                    <span className="t-small muted">{fmtDate(e.start)}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <EmptyState title="No experiments yet" icon={<FlaskConical size={20} aria-hidden="true" />}>
              <span style={{ display: 'block', marginBottom: 12 }}>
                Start the first one from your training script, or add it here. It becomes the start of the timeline.
              </span>
              <span className="row" style={{ justifyContent: 'center' }}>
                <Link to="/settings" className="btn btn--secondary btn--sm">
                  <TerminalSquare size={14} aria-hidden="true" /> Log from code
                </Link>
                {!readOnly && (
                  <Link to="/experiments/new" className="btn btn--primary btn--sm">
                    <Plus size={14} aria-hidden="true" /> New experiment
                  </Link>
                )}
              </span>
            </EmptyState>
          )}
        </section>

        <div className="grid-12">
          <section className="card col-7" aria-labelledby="activity-title">
            <div className="card__head">
              <h2 className="t-h3" id="activity-title">
                Recent activity
              </h2>
            </div>
            <ul className="activity">
              {activity.slice(0, 5).map((a) => {
                const p = personById(a.who);
                return (
                  <li key={a.id}>
                    <Link to={a.link}>
                      {p && <Avatar initials={p.initials} />}
                      <span>
                        <span className="activity__text">{a.text}</span>
                        <span className="t-small muted" style={{ display: 'block' }}>
                          {a.date === localDate(now) ? 'Today' : fmtDate(a.date)}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="col-5 stack-3" style={{ alignSelf: 'start' }}>
          {members.some((m) => m.id === signedIn) && (
            <section className="card" aria-labelledby="open-items-title">
              <div className="card__head">
                <h2 className="t-h3" id="open-items-title">
                  Your open items
                </h2>
              </div>
              <p className="t-small muted" style={{ margin: '-4px 0 8px' }}>
                Action items assigned to you in meeting notes.
              </p>
              <OpenActionItems personId={signedIn} emptyText="Nothing open. Action items from meeting notes show up here." />
            </section>
          )}
          <section className="card overview-upcoming" aria-labelledby="upcoming-title">
            <div className="card__head">
              <h2 className="t-h3" id="upcoming-title">
                Upcoming meetings
              </h2>
              <Link to="/meetings" className="link t-small">
                All meetings
              </Link>
            </div>
            {upcoming.length ? (
              <ul className="activity">
                {upcoming.map((m) => (
                  <li key={m.id}>
                    <Link to={`/meetings/${m.id}`} aria-label={`${m.title}, ${fmtDate(m.date)}. Open meeting`}>
                      <span className="date-badge" aria-hidden="true">
                        <small>{monthShort(m.date)}</small>
                        <b>{dayNum(m.date)}</b>
                      </span>
                      <span>
                        <span className="activity__text">{m.title}</span>
                        <span className="t-small muted" style={{ display: 'block' }}>
                          {m.attendees.length >= 4 ? 'All members' : `${m.attendees.length} members`} · {fmtTimeRange(m.time, m.duration)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nothing scheduled" icon={<CalendarPlus size={20} aria-hidden="true" />}>
                {readOnly ? 'This project is archived.' : <Link to="/meetings?new=1" className="link">Schedule a meeting</Link>}
              </EmptyState>
            )}
          </section>


          </div>
        </div>
      </div>
    </Page>
  );
}
