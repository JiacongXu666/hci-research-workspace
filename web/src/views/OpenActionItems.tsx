import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Link } from '../lib/router';
import { fmtDate } from '../lib/format';
import { useLookups, useStore } from '../store';
import { Checkbox } from '../components/fields';

/**
 * A person's open action items from meeting notes, with a tick box each.
 * Items ticked here stay in the list (struck through) until the page is left,
 * so a slip of the mouse can be undone in place.
 */
export function OpenActionItems({ personId, emptyText }: { personId: string; emptyText: string }) {
  const { actionsFor } = useLookups();
  const { setActionDone, readOnly, toast } = useStore();
  const [justDone, setJustDone] = useState<string[]>([]);
  const key = (meetingId: string, task: string) => `${meetingId}\u0000${task}`;
  const items = actionsFor(personId).filter((x) => !x.action.done || justDone.includes(key(x.meeting.id, x.action.task)));

  if (!items.length)
    return (
      <p className="t-small muted row" style={{ gap: 6 }}>
        <CheckCircle2 size={16} aria-hidden="true" /> {emptyText}
      </p>
    );

  const toggle = async (meetingId: string, index: number, task: string, done: boolean) => {
    if (done) setJustDone((xs) => [...xs, key(meetingId, task)]);
    await setActionDone(meetingId, index, done);
    if (done) toast(`Done: ${task}`);
  };

  return (
    <ul className="open-items">
      {items.map(({ meeting, action, index }) => (
        <li key={key(meeting.id, action.task)} className={action.done ? 'is-done' : undefined}>
          {readOnly ? (
            <span className="action-items__label">{action.task}</span>
          ) : (
            <Checkbox checked={!!action.done} onChange={(v) => toggle(meeting.id, index, action.task, v)}>
              <span className="action-items__label">{action.task}</span>
            </Checkbox>
          )}
          <Link to={`/meetings/${meeting.id}`} className="open-items__from t-small">
            From {meeting.title}, {fmtDate(meeting.date)}
          </Link>
        </li>
      ))}
    </ul>
  );
}
