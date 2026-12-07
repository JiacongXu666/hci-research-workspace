import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AlertCircle, Check, ChevronDown, X } from 'lucide-react';

/* ---------------------------------------------------------------- Field */

export function Field({
  label,
  optional,
  error,
  help,
  htmlFor,
  labelId,
  children,
}: {
  label: string;
  optional?: boolean;
  error?: string | null;
  help?: string;
  htmlFor?: string;
  labelId?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={htmlFor} id={labelId}>
        {label} {optional && <span className="opt">(optional)</span>}
      </label>
      {children}
      {error ? (
        <span className="field__error" role="alert" id={htmlFor ? `${htmlFor}-error` : undefined}>
          <AlertCircle size={14} aria-hidden="true" />
          {error}
        </span>
      ) : (
        help && <span className="field__help">{help}</span>
      )}
    </div>
  );
}

/* ---------------------------------------------------- Click-fill input */

/** Normal text entry; examples are inserted only by an explicit action. */
export function FillInput({
  id,
  value,
  onChange,
  preset,
  placeholder,
  multiline,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  preset: string;
  placeholder?: string;
  multiline?: boolean;
  invalid?: boolean;
}) {
  const fill = () => {
    if (!value) onChange(preset);
  };
  const common = {
    id,
    value,
    placeholder,
    className: `input${invalid ? ' is-error' : ''}`,
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? `${id}-error` : undefined,
  };
  return (
    <div className="example-field">
      {multiline ? <textarea {...common} rows={3} onChange={(e) => onChange(e.target.value)} /> :
        <input {...common} type="text" autoComplete="off" onChange={(e) => onChange(e.target.value)} />}
      {preset && <div className="example-field__actions">{!value && <button type="button" className="example-field__button" onClick={() => { fill(); document.getElementById(id)?.focus(); }} aria-label={`Use example for ${id.replace(/^(exp|mt|ds|proj)-/, '').replace(/-/g, ' ')}`}>Use example</button>}</div>}
    </div>
  );
}

/* --------------------------------------------------------------- Select */

export interface Option {
  value: string;
  label: string;
  sub?: string;
}

function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, close]);
  return ref;
}

function useMenuKeys(open: boolean) {
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const first =
      menuRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
      menuRef.current?.querySelector<HTMLButtonElement>('button');
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  const onKeyDown = (e: KeyboardEvent) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[Math.min(i + 1, items.length - 1)]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[Math.max(i - 1, 0)]?.focus();
    }
  };
  return { menuRef, onKeyDown };
}

/** Single select. The menu closes after a choice, so each pick is exactly two clicks. */
export function Select({
  id,
  value,
  onChange,
  options,
  placeholder,
  invalid,
}: {
  id: string;
  value: string | null;
  onChange: (v: string) => void;
  options: Option[];
  placeholder: string;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useOutsideClose(open, close);
  const { menuRef, onKeyDown } = useMenuKeys(open);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value);

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div
      className="select"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`input select__trigger${open ? ' is-open' : ''}${invalid ? ' is-error' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        {selected ? (
          <span>
            {selected.label}
            {selected.sub && <span className="muted"> · {selected.sub}</span>}
          </span>
        ) : (
          <span className="placeholder">{placeholder}</span>
        )}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="select__menu" role="listbox" id={listId} ref={menuRef} onKeyDown={onKeyDown}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className="option"
              onClick={() => pick(o.value)}
            >
              <span>
                {o.label}
                {o.sub && <span className="option__sub"> · {o.sub}</span>}
              </span>
              {o.value === value && <Check size={16} className="option__check" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Multi-select. Picking an option toggles it and closes the menu (two clicks per pick). */
export function MultiSelect({
  id,
  values,
  onChange,
  options,
  placeholder,
  renderChip,
}: {
  id: string;
  values: string[];
  onChange: (v: string[]) => void;
  options: Option[];
  placeholder: string;
  renderChip?: (o: Option) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useOutsideClose(open, close);
  const { menuRef, onKeyDown } = useMenuKeys(open);
  const triggerRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.filter((o) => values.includes(o.value));

  const toggle = (v: string) => {
    onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div
      className="select"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <div
        ref={triggerRef}
        id={id}
        role="combobox"
        tabIndex={0}
        className={`input select__trigger${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {selected.length ? (
          <span className="select__value">
            {selected.map((o) => (
              <span key={o.value} className="chip chip--link">
                {renderChip ? renderChip(o) : o.label}
                <button
                  type="button"
                  className="chip-remove"
                  aria-label={`Remove ${o.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(values.filter((x) => x !== o.value));
                  }}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </span>
            ))}
          </span>
        ) : (
          <span className="placeholder">{placeholder}</span>
        )}
        <ChevronDown size={16} aria-hidden="true" />
      </div>
      {open && (
        <div
          className="select__menu"
          role="listbox"
          aria-multiselectable="true"
          id={listId}
          ref={menuRef}
          onKeyDown={onKeyDown}
        >
          {options.map((o) => {
            const on = values.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={on}
                className="option"
                onClick={() => toggle(o.value)}
              >
                <span>
                  {o.label}
                  {o.sub && <span className="option__sub"> · {o.sub}</span>}
                </span>
                {on && <Check size={16} className="option__check" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- Checkbox */

export function Checkbox({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="checkbox">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="checkbox__box" aria-hidden="true">
        {checked && <Check size={12} strokeWidth={3} />}
      </span>
      <span>{children}</span>
    </label>
  );
}
