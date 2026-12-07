import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { setThemePref, useResolvedTheme, useThemePref, type ThemePref } from '../lib/theme';

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Match system', icon: Monitor },
];

/** Top-bar button: Light / Dark / Match system. */
export function ThemeMenu() {
  const pref = useThemePref();
  const shown = useResolvedTheme();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length]?.focus();
  };

  const choose = (value: ThemePref) => {
    setThemePref(value);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const Icon = shown === 'dark' ? Moon : Sun;
  const current = OPTIONS.find((o) => o.value === pref)!;

  return (
    <div className="theme-menu" ref={wrapRef} onKeyDown={onKey}>
      <button
        ref={buttonRef}
        type="button"
        className="btn btn--secondary btn--icon"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Appearance: ${current.label}`}
        title="Appearance"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="theme-menu__list" role="menu" aria-label="Appearance" ref={listRef}>
          <div className="theme-menu__label" aria-hidden="true">
            Appearance
          </div>
          {OPTIONS.map(({ value, label, icon: ItemIcon }) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={pref === value}
              className="theme-menu__item"
              onClick={() => choose(value)}
            >
              <ItemIcon size={16} aria-hidden="true" />
              {label}
              {pref === value && <Check size={16} className="theme-menu__check" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
