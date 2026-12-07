import { useNavigate, Link } from '../lib/router';
import { Copy, Database } from 'lucide-react';
import type { Dataset } from '../data/content';
import { fmtDate, fmtRange } from '../lib/format';
import { useLookups, useStore } from '../store';
import { EmptyState, PersonChip, StatusChip } from '../components/ui';

/** Dataset detail (shared component). */
export function DatasetDetailView({ dataset }: { dataset: Dataset }) {
  const { experimentsUsing } = useLookups();
  const { toast } = useStore();
  const navigate = useNavigate();
  const used = experimentsUsing(dataset.id);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(dataset.location);
    } catch {
      /* clipboard may be unavailable; the toast still confirms the action */
    }
    toast('Path copied');
  };

  return (
    <article>
      <header className="page-header">
        <div>
          <div className="page-header__title">
            <h1 className="t-h1">{dataset.name}</h1>
          </div>
          <p className="muted">{dataset.description}</p>
        </div>
      </header>

      <div className="grid-12">
        <div className="col-8">
          <section className="section" aria-labelledby="ds-location">
            <h2 className="t-h3" id="ds-location">
              Location
            </h2>
            <div className="path">
              <Database size={16} className="muted" aria-hidden="true" />
              <code>{dataset.location}</code>
              <button type="button" className="btn btn--ghost btn--icon" onClick={copy} aria-label="Copy path">
                <Copy size={16} aria-hidden="true" />
              </button>
            </div>
          </section>

          <section className="section" aria-labelledby="ds-used">
            <h2 className="t-h3" id="ds-used">
              Experiments that used it <span className="count-pill">{used.length}</span>
            </h2>
            {used.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">ID</th>
                      <th scope="col">Name</th>
                      <th scope="col">Status</th>
                      <th scope="col">Conducted by</th>
                      <th scope="col">Dates</th>
                    </tr>
                  </thead>
                  <tbody>
                    {used.map((e) => (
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
                        <td>
                          <PersonChip id={e.owner} />
                        </td>
                        <td className="cell-muted">{fmtRange(e.start, e.end)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="card">
                <EmptyState title="Not used yet">No experiment links to this dataset.</EmptyState>
              </div>
            )}
          </section>
        </div>

        <aside className="col-4" aria-label="Dataset details">
          <div className="card card--surface">
            <dl className="meta-list">
              <div>
                <dt>Added by</dt>
                <dd>
                  <PersonChip id={dataset.addedBy} />
                </dd>
              </div>
              <div>
                <dt>Added on</dt>
                <dd>{fmtDate(dataset.added)}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>{dataset.size}</dd>
              </div>
              <div>
                <dt>Description</dt>
                <dd>{dataset.description}</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </article>
  );
}
