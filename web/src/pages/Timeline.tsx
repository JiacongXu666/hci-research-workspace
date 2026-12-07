import { useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link } from '../lib/router';
import { Calendar, FileText, GitBranch, Plus } from 'lucide-react';
import type { DecisionKind } from '../data/content';
import { EmptyState } from '../components/ui';
import { useStore } from '../store';
import { Page } from '../components/AppShell';
import { TimelineGraph } from '../components/TimelineGraph';
import { dayNum, fmtDate, monthShort } from '../lib/format';
import { isUpcoming } from '../lib/time';

interface NoteItem {
  key: string;
  date: string;
  kind: DecisionKind | 'meeting';
  source: string; // "Exp-05" or the meeting title
  text: string;
  to: string;
  expId?: string;
}

const NOTE_FILTERS: { key: string; label: string; match: (n: NoteItem) => boolean }[] = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'kept', label: 'Kept', match: (n) => n.kind === 'kept' || n.kind === 'merged' },
  { key: 'changed', label: 'Changed', match: (n) => n.kind === 'changed' },
  { key: 'dropped', label: 'Dropped', match: (n) => n.kind === 'dropped' },
  { key: 'meetings', label: 'Meetings', match: (n) => n.kind === 'meeting' },
];

const monthLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

export function TimelinePage() {
  const { experiments, meetings, readOnly } = useStore();
  const [hovered, setHovered] = useState<string | null>(null);
  // A hovered meeting keeps the experiments it discussed lit on the map.
  const [spotlight, setSpotlight] = useState<string[] | null>(null);
  const stripMeetings = [...meetings].sort((a, b) => a.date.localeCompare(b.date));
  // Start the strip at its newest end: the latest decisions and what's coming up.
  const stripRef = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    // Stay pinned to the end while the layout settles; stop once the user scrolls it.
    let touched = false;
    const toEnd = () => {
      if (!touched) el.scrollLeft = el.scrollWidth;
    };
    const touch = () => (touched = true);
    toEnd();
    const ro = new ResizeObserver(toEnd);
    ro.observe(el);
    el.addEventListener('wheel', touch, { passive: true });
    el.addEventListener('pointerdown', touch);
    el.addEventListener('keydown', touch);
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', touch);
      el.removeEventListener('pointerdown', touch);
      el.removeEventListener('keydown', touch);
    };
  }, [stripMeetings.length]);
  const [params, setParams] = useSearchParams();
  const noteFilter = NOTE_FILTERS.some((f) => f.key === params.get('notes')) ? params.get('notes')! : 'all';

  // Experiment decisions and meeting decisions share one list, newest first.
  const notes: NoteItem[] = [
    ...experiments
      .filter((e) => e.decision)
      .map((e) => ({
        key: `e-${e.id}`,
        date: e.decision!.date,
        kind: e.decision!.kind,
        source: e.id,
        text: e.decision!.headline,
        to: `/experiments/${e.id}`,
        expId: e.id,
      })),
    ...meetings.flatMap((m) =>
      m.decisions.map((d, i) => ({
        key: `m-${m.id}-${i}`,
        date: m.date,
        kind: 'meeting' as const,
        source: m.title,
        text: d,
        to: `/meetings/${m.id}`,
      })),
    ),
  ].sort((a, b) => b.date.localeCompare(a.date) || (a.kind === 'meeting' ? 1 : -1));

  const shown = notes.filter(NOTE_FILTERS.find((f) => f.key === noteFilter)!.match);
  const months: [string, NoteItem[]][] = [];
  for (const n of shown) {
    const m = monthLabel(n.date);
    const last = months[months.length - 1];
    if (last && last[0] === m) last[1].push(n);
    else months.push([m, [n]]);
  }

  return (
    <Page crumbs={[{ label: 'Timeline' }]} title="Timeline">
      <header className="page-header">
        <div>
          <h1 className="t-h1">Timeline</h1>
          <p className="muted">Follow the ideas, evidence and decisions behind the project.</p>
        </div>
      </header>

      {experiments.length === 0 ? (
        <div className="card">
          <EmptyState title="The timeline starts with the first experiment" icon={<GitBranch size={20} aria-hidden="true" />}>
            Experiments appear here as soon as they are logged, connected to the experiment they follow.{' '}
            <Link to="/settings" className="link">
              Log one from code
            </Link>
          </EmptyState>
        </div>
      ) : (
      <div className="timeline-layout">
        <div className="timeline-main">
          {stripMeetings.length > 0 && (
            <section className="card meeting-strip" aria-labelledby="strip-title">
              <div className="meeting-strip__head"><h2 className="t-label meeting-strip__title" id="strip-title">
                <Calendar size={14} aria-hidden="true" /> Meetings
              </h2><div className="row"><button type="button" className="btn btn--ghost meeting-scroll" aria-label="Show earlier meetings" onClick={() => stripRef.current?.scrollBy({ left: -428, behavior: 'smooth' })}>←</button><button type="button" className="btn btn--ghost meeting-scroll" aria-label="Show later meetings" onClick={() => stripRef.current?.scrollBy({ left: 428, behavior: 'smooth' })}>→</button></div></div>
              <ol className="meeting-strip__list" ref={stripRef}>
                {stripMeetings.map((m) => {
                  const upcoming = isUpcoming(m);
                  return (
                    <li key={m.id}>
                      <Link
                        to={`/meetings/${m.id}`}
                        className={`meeting-chip${upcoming ? ' is-upcoming' : ''}`}
                        onMouseEnter={() => setSpotlight(m.experiments)}
                        onMouseLeave={() => setSpotlight(null)}
                        onFocus={() => setSpotlight(m.experiments)}
                        onBlur={() => setSpotlight(null)}
                        aria-label={`${m.title}, ${fmtDate(m.date)}${
                          upcoming ? ', upcoming' : m.decisions.length ? ', has a decision' : ''
                        }. Discusses ${m.experiments.join(', ') || 'no experiments'}.`}
                      >
                        <span className="date-badge" aria-hidden="true">
                          <small>{monthShort(m.date)}</small>
                          <b>{dayNum(m.date)}</b>
                        </span>
                        <span className="meeting-chip__text">
                          <span className="meeting-chip__title">{m.title}</span>
                          <span className="meeting-chip__sub">
                            {upcoming ? 'Upcoming' : m.decisions.length ? 'Has a decision' : 'No decision'}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          <section className="card timeline-card" aria-label="Project timeline">
            <TimelineGraph experiments={experiments} hovered={hovered} onHover={setHovered} spotlight={spotlight} />
            <div className="timeline-key" aria-label="Key to the timeline">
              <span className="legend__item"><span className="legend__line" style={{ background: 'var(--color-accent)', height: 3 }} /> Main line</span>
              <span className="legend__item"><span className="legend__ring" aria-hidden="true" /> Completed</span>
              <span className="legend__item"><span className="legend__ring legend__ring--running" aria-hidden="true" /> Ongoing</span>
            </div>
            <details className="timeline-guide">
              <summary>How to read this map</summary>
              <p>Hover or focus an experiment to trace its history. Open a point to read the full experiment.</p>
              <div className="legend">
                <span className="legend__item"><span className="legend__bar" aria-hidden="true" /> Dropped idea</span>
                <span className="legend__item"><span className="legend__dash" aria-hidden="true" /> Adopted into the main line</span>
                <span className="legend__item"><FileText size={12} aria-hidden="true" /> Decision recorded</span>
                {!readOnly && <span className="legend__item"><Plus size={12} aria-hidden="true" /> Start a follow-up from a point</span>}
              </div>
              <p>Each branch keeps its own colour. A red ring signals a crashed run.</p>
            </details>
          </section>
        </div>

        <aside className="card notes-panel" aria-labelledby="notes-title">
          <h2 className="t-h3" id="notes-title" style={{ marginBottom: 4 }}>
            Decision notes
          </h2>
          <p className="t-small muted" style={{ marginBottom: 12 }}>
            Experiment and meeting decisions, newest first. Open one to read the full reasoning.
          </p>
          {notes.length > 0 && (
            <label className="notes-filter">
              <span className="t-small muted">Show</span>
              <select className="input" aria-label="Filter decision notes" value={noteFilter} onChange={(e) => setParams(e.target.value === 'all' ? {} : { notes: e.target.value }, { replace: true })}>
                {NOTE_FILTERS.map((f) => <option key={f.key} value={f.key}>{f.label === 'All' ? 'All decisions' : f.label} ({notes.filter(f.match).length})</option>)}
              </select>
            </label>
          )}
          {notes.length === 0 && <p className="t-small muted">No decisions recorded yet.</p>}
          {notes.length > 0 && shown.length === 0 && <p className="t-small muted">No notes of this kind yet.</p>}
          <div aria-labelledby="notes-title">
            {months.map(([month, items]) => (
              <section key={month} className="notes-month" aria-label={month}>
                <h3 className="notes-month__title t-label">{month}</h3>
                <ul className="stack-1">
                  {items.map((n) => (
                    <li key={n.key}>
                      <Link
                        to={n.to}
                        className={`note note--${n.kind}`}
                        onMouseEnter={() => n.expId && setHovered(n.expId)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => n.expId && setHovered(n.expId)}
                        onBlur={() => setHovered(null)}
                      >
                        <div className="note__meta">
                          {n.kind === 'meeting' ? <Calendar size={14} aria-hidden="true" /> : <FileText size={14} aria-hidden="true" />}
                          {fmtDate(n.date)} · {n.source}
                        </div>
                        <span className="note-kind">{{ kept: 'Kept', merged: 'Merged', changed: 'Changed', dropped: 'Dropped', meeting: 'Meeting decision' }[n.kind]}</span>
                        <div className="note__text">{n.text}</div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </aside>
      </div>
      )}
    </Page>
  );
}
