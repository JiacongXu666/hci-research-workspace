import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, CornerDownLeft, Database, FlaskConical, Search, User } from 'lucide-react';
import { useNavigate } from '../lib/router';
import { fmtDate } from '../lib/format';
import { useLookups, useStore } from '../store';
import { useFocusTrap } from './overlays';

/**
 * Project search (⌘K / Ctrl+K). Looks through the text people actually
 * remember: an experiment's motivation, results and decision, a meeting's
 * notes, decisions and action items, dataset paths and who to ask. So
 * "why did we stop the temporal loss?" is one search, not a hunt.
 */

type Group = 'Experiments' | 'Meetings' | 'Datasets' | 'People';

interface Doc {
  id: string;
  group: Group;
  to: string;
  title: string;
  sub: string;
  /** Matched first and ranked higher. */
  head: string;
  /** Longer text: matched, and quoted in the result when the hit is here. */
  body: { label: string; text: string }[];
}

interface Hit extends Doc {
  score: number;
  snippet: { label: string; text: string; at: number; len: number } | null;
}

const GROUP_ICON: Record<Group, ReactNode> = {
  Experiments: <FlaskConical size={16} aria-hidden="true" />,
  Meetings: <Calendar size={16} aria-hidden="true" />,
  Datasets: <Database size={16} aria-hidden="true" />,
  People: <User size={16} aria-hidden="true" />,
};
const GROUPS: Group[] = ['Experiments', 'Meetings', 'Datasets', 'People'];
const PER_GROUP = 5;

function useDocs(): Doc[] {
  const { experiments, meetings, datasets, members } = useStore();
  const { personById, datasetById } = useLookups();
  return useMemo(() => {
    const docs: Doc[] = [];
    for (const e of experiments) {
      const owner = personById(e.owner)?.name ?? '';
      docs.push({
        id: `e:${e.id}`,
        group: 'Experiments',
        to: `/experiments/${e.id}`,
        title: `${e.id} · ${e.name}`,
        sub: `${e.status[0].toUpperCase()}${e.status.slice(1)} · ${owner}`,
        head: [e.id, e.name, ...e.tags, owner].join(' '),
        body: [
          ...(e.decision ? [{ label: 'Decision', text: e.decision.text }] : []),
          { label: 'Motivation', text: e.motivation },
          { label: 'Results', text: e.results },
          { label: 'Datasets', text: e.datasets.map((d) => datasetById(d)?.name ?? d).join(', ') },
        ],
      });
    }
    for (const m of meetings) {
      docs.push({
        id: `m:${m.id}`,
        group: 'Meetings',
        to: `/meetings/${m.id}`,
        title: `${m.title} · ${fmtDate(m.date)}`,
        sub: `${m.time} · ${m.location}`,
        head: m.title,
        body: [
          ...m.decisions.map((text) => ({ label: 'Decision', text })),
          { label: 'Purpose', text: m.purpose },
          ...m.notes.map((text) => ({ label: 'Notes', text })),
          ...m.agenda.map((text) => ({ label: 'Agenda', text })),
          ...m.actions.map((a) => ({ label: 'Action item', text: `${a.task} (${personById(a.owner)?.name ?? ''})` })),
        ],
      });
    }
    for (const d of datasets) {
      docs.push({
        id: `d:${d.id}`,
        group: 'Datasets',
        to: `/datasets/${d.id}`,
        title: d.name,
        sub: d.location,
        head: d.name,
        body: [
          { label: 'Description', text: d.description },
          { label: 'Location', text: d.location },
        ],
      });
    }
    for (const p of members) {
      docs.push({
        id: `p:${p.id}`,
        group: 'People',
        to: `/team/${p.id}`,
        title: p.name,
        sub: p.invited ? `${p.projectRole} · invited` : p.role,
        head: `${p.name} ${p.email}`,
        body: [
          { label: 'Role', text: p.role },
          ...(p.focus ? [{ label: 'Ask about', text: p.focus }] : []),
        ],
      });
    }
    return docs;
  }, [experiments, meetings, datasets, members, personById, datasetById]);
}

function search(docs: Doc[], query: string): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: Hit[] = [];
  for (const d of docs) {
    const head = d.head.toLowerCase();
    const bodies = d.body.map((b) => b.text.toLowerCase());
    // Every word has to appear somewhere in the record.
    if (!words.every((w) => head.includes(w) || bodies.some((b) => b.includes(w)))) continue;
    const inHead = words.filter((w) => head.includes(w)).length;
    let score = inHead * 10 + (head.startsWith(words[0]) ? 5 : 0);
    // Quote the body field that holds the most words (only if the title doesn't explain the hit).
    let snippet: Hit['snippet'] = null;
    if (inHead < words.length) {
      let best = 0;
      d.body.forEach((b, i) => {
        const found = words.filter((w) => bodies[i].includes(w));
        if (found.length > best) {
          best = found.length;
          snippet = { label: b.label, text: b.text, at: bodies[i].indexOf(found[0]), len: found[0].length };
        }
      });
      score += best;
    }
    hits.push({ ...d, score, snippet });
  }
  return hits.sort((a, b) => b.score - a.score);
}

/** The matched word in context, cut to about one line. */
function Snippet({ s }: { s: NonNullable<Hit['snippet']> }) {
  const start = Math.max(0, s.at - 36);
  const end = Math.min(s.text.length, s.at + s.len + 60);
  return (
    <span className="search__snippet">
      <span className="search__snippet-label">{s.label}:</span> {start > 0 && '…'}
      {s.text.slice(start, s.at)}
      <mark>{s.text.slice(s.at, s.at + s.len)}</mark>
      {s.text.slice(s.at + s.len, end)}
      {end < s.text.length && '…'}
    </span>
  );
}

export function SearchPalette({ onClose }: { onClose: () => void }) {
  const { project } = useStore();
  const navigate = useNavigate();
  const docs = useDocs();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const trapRef = useFocusTrap(true, onClose);

  const hits = useMemo(() => search(docs, query), [docs, query]);
  // Group in a fixed order, at most PER_GROUP each; `flat` is the keyboard order.
  const grouped = GROUPS.map((g) => [g, hits.filter((h) => h.group === g).slice(0, PER_GROUP)] as const).filter(
    ([, xs]) => xs.length,
  );
  const flat = grouped.flatMap(([, xs]) => xs);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const open = (h: Hit) => {
    onClose();
    navigate(h.to);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, flat.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && flat[active]) {
      e.preventDefault();
      open(flat[active]);
    }
  };

  let n = -1;
  return createPortal(
    <>
      <div className="scrim" aria-hidden="true" />
      <div
        className="modal-layer search-layer"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="search" role="dialog" aria-modal="true" aria-label={`Search ${project.name}`} ref={trapRef}>
          <div className="search__bar">
            <Search size={18} aria-hidden="true" />
            <input
              data-autofocus
              type="text"
              role="combobox"
              aria-expanded={flat.length > 0}
              aria-controls="search-results"
              aria-activedescendant={flat[active] ? `search-opt-${flat[active].id}` : undefined}
              aria-autocomplete="list"
              placeholder={`Search ${project.name}: experiments, decisions, meetings, people`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKey}
            />
            <kbd className="kbd">Esc</kbd>
          </div>

          <div className="search__results" id="search-results" role="listbox" aria-label="Results" ref={listRef}>
            {!query.trim() ? (
              <p className="search__hint">
                Searches names, motivations, results, decisions, meeting notes and action items.
                <br />
                Try <button type="button" className="link" onClick={() => setQuery('flicker')}>flicker</button>,{' '}
                <button type="button" className="link" onClick={() => setQuery('compute')}>compute</button> or{' '}
                <button type="button" className="link" onClick={() => setQuery('DAVIS')}>DAVIS</button>.
              </p>
            ) : flat.length === 0 ? (
              <p className="search__hint">Nothing in {project.name} matches "{query}".</p>
            ) : (
              grouped.map(([g, xs]) => (
                <Fragment key={g}>
                  <div className="search__group" role="presentation">
                    {g}
                  </div>
                  {xs.map((h) => {
                    n += 1;
                    const i = n;
                    return (
                      <div
                        key={h.id}
                        id={`search-opt-${h.id}`}
                        role="option"
                        aria-selected={i === active}
                        className="search__item"
                        onMouseMove={() => setActive(i)}
                        onClick={() => open(h)}
                      >
                        <span className="search__icon">{GROUP_ICON[h.group]}</span>
                        <span className="search__text">
                          <span className="search__title">{h.title}</span>
                          {h.snippet ? <Snippet s={h.snippet} /> : <span className="search__sub">{h.sub}</span>}
                        </span>
                        {i === active && <CornerDownLeft size={14} className="search__enter" aria-hidden="true" />}
                      </div>
                    );
                  })}
                </Fragment>
              ))
            )}
          </div>
          <div className="search__foot t-small muted" aria-hidden="true">
            <span>
              <kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> to move
            </span>
            <span>
              <kbd className="kbd">↵</kbd> to open
            </span>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
