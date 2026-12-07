import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Pencil } from 'lucide-react';

/**
 * A section whose text can be edited in place. Used for fields that may
 * have been written from code (motivation, results) so the web app can
 * always correct or complete them. Empty values show a prompt instead.
 */
export function EditableSection({
  id,
  title,
  value,
  preset,
  emptyTitle,
  emptyHint,
  addLabel,
  onSave,
  readOnly = false,
  children,
}: {
  id: string;
  title: string;
  value: string;
  preset: string;
  emptyTitle: string;
  emptyHint: string;
  addLabel: string;
  onSave: (v: string) => Promise<void>;
  /** Archived projects: show the text, no edit controls. */
  readOnly?: boolean;
  children?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  const start = () => {
    setDraft(value);
    setError(null);
    setEditing(true);
  };
  const save = async () => {
    if (!draft.trim()) {
      setError(`${title} can't be empty.`);
      return;
    }
    setSaving(true);
    try {
      await onSave(draft.trim());
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="section" aria-labelledby={id}>
      <div className="section__head">
        <h2 className="t-h3" id={id}>
          {title}
        </h2>
        {value && !editing && !readOnly && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={start} aria-label={`Edit ${title.toLowerCase()}`}>
            <Pencil size={14} aria-hidden="true" />
            Edit
          </button>
        )}
      </div>
      {editing ? (
        <div className="stack-1">
          <textarea
            ref={ref}
            className={`input${error ? ' is-error' : ''}`}
            rows={3}
            value={draft}
            placeholder={preset}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(false);
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
            }}
            aria-label={title}
          />
          {error && (
            <span className="field__error" role="alert">
              {error}
            </span>
          )}
          <div className="row">
            <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setEditing(false)}>
              Cancel
            </button>
            {!draft && <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDraft(preset)}>Use example</button>}
            <span className="t-small muted">⌘↵ to save · Esc to cancel</span>
          </div>
        </div>
      ) : value ? (
        children ?? <p className="prose">{value}</p>
      ) : readOnly ? (
        <p className="muted">{emptyTitle}.</p>
      ) : (
        <div className="notice notice--warning">
          <AlertTriangle size={16} aria-hidden="true" />
          <div>
            <strong>{emptyTitle}</strong>
            <p>{emptyHint}</p>
            <button type="button" className="btn btn--secondary btn--sm" onClick={start} style={{ marginTop: 8 }}>
              {addLabel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
