import { Link, useNavigate } from '../lib/router';
import { Calendar, ChevronRight, Mail } from 'lucide-react';
import { SIGNED_IN } from '../data/content';
import { fmtDate, fmtRange } from '../lib/format';
import { useLookups, type Member } from '../store';
import { Avatar, EmptyState, InvitedChip, StatusChip } from '../components/ui';
import { isUpcoming } from '../lib/time';
import { OpenActionItems } from './OpenActionItems';

/** Member detail (shared component). */
export function MemberDetailView({ member }: { member: Member }) {
  const { experimentsFor, meetingsFor } = useLookups();
  const navigate = useNavigate();
  const exps = experimentsFor(member.id);
  const meets = meetingsFor(member.id)
    .filter((m) => !isUpcoming(m))
    .slice(0, 4);

  return (
    <article>
      <header className="page-header">
        <div className="row" style={{ gap: 16 }}>
          <Avatar initials={member.initials} size={48} invited={member.invited} />
          <div>
            <div className="page-header__title">
              <h1 className="t-h1">{member.name}</h1>
              {member.invited && <InvitedChip />}
              {member.id === SIGNED_IN && <span className="chip chip--status chip--new">You</span>}
            </div>
            <p className="muted">{member.role}</p>
          </div>
        </div>
      </header>

      <div className="grid-12">
        <div className="col-8">
          <section className="section" aria-labelledby="mb-exps">
            <h2 className="t-h3" id="mb-exps">
              Experiments <span className="count-pill">{exps.length}</span>
            </h2>
            {exps.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">ID</th>
                      <th scope="col">Name</th>
                      <th scope="col">Status</th>
                      <th scope="col">Dates</th>
                      <th scope="col">Involvement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exps.map((e) => (
                      <tr key={e.id} className="is-clickable" onClick={() => navigate(`/experiments/${e.id}`)}>
                        <td className="cell-nowrap">
                          <Link to={`/experiments/${e.id}`} className="row-title" onClick={(ev) => ev.stopPropagation()}>
                            {e.id}
                          </Link>
                        </td>
                        <td>{e.name}</td>
                        <td>
                          <StatusChip status={e.status} />
                        </td>
                        <td className="cell-muted">{fmtRange(e.start, e.end)}</td>
                        <td className="cell-muted">{e.owner === member.id ? 'Conducted by' : 'Assigned'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="card">
                <EmptyState title="No experiments yet" />
              </div>
            )}
          </section>

          {!member.invited && (
            <section className="section" aria-labelledby="mb-actions">
              <h2 className="t-h3" id="mb-actions">
                Open action items
              </h2>
              <OpenActionItems
                personId={member.id}
                emptyText={`Nothing open for ${member.name.split(' ')[0]}.`}
              />
            </section>
          )}

          {!member.invited && (
            <section className="section" aria-labelledby="mb-meetings">
              <h2 className="t-h3" id="mb-meetings">
                Recent meetings
              </h2>
              <ul className="link-list">
                {meets.map((m) => (
                  <li key={m.id}>
                    <Link to={`/meetings/${m.id}`} className="link-row">
                      <Calendar size={16} aria-hidden="true" />
                      <span className="link-row__title">
                        {fmtDate(m.date)} · {m.title}
                      </span>
                      <span className="t-small muted">{m.decisions[0]}</span>
                      <ChevronRight size={16} className="link-row__chev" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="col-4" aria-label="Member details">
          <div className="card card--surface">
            <dl className="meta-list">
              <div>
                <dt>Role</dt>
                <dd>{member.invited ? member.projectRole : member.role}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd className="row" style={{ gap: 6 }}>
                  <Mail size={14} className="muted" aria-hidden="true" />
                  {member.email}
                </dd>
              </div>
              <div>
                <dt>{member.invited ? 'Invited' : 'Joined'}</dt>
                <dd>{fmtDate(member.joined)}</dd>
              </div>
              {member.focus && (
                <div>
                  <dt>Ask them about</dt>
                  <dd>{member.focus}</dd>
                </div>
              )}
            </dl>
          </div>
        </aside>
      </div>
    </article>
  );
}
