import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

const KEYWORDS = new Set(['import', 'as', 'from', 'for', 'in', 'if', 'else', 'def', 'return', 'with', 'True', 'False', 'None']);

/** Minimal Python/shell highlighter: strings, comments, keywords, numbers. */
function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\b(\d+(?:\.\d+)?(?:e-?\d+)?)\b|\b([A-Za-z_]+)\b/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(code))) {
    if (m.index > last) out.push(code.slice(last, m.index));
    if (m[1]) out.push(<span key={k++} className="tok-comment">{m[1]}</span>);
    else if (m[2]) out.push(<span key={k++} className="tok-string">{m[2]}</span>);
    else if (m[3]) out.push(<span key={k++} className="tok-number">{m[3]}</span>);
    else if (m[4] && KEYWORDS.has(m[4])) out.push(<span key={k++} className="tok-keyword">{m[4]}</span>);
    else out.push(m[0]);
    last = re.lastIndex;
  }
  out.push(code.slice(last));
  return out;
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* clipboard unavailable: the text is still selectable */
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button type="button" className="btn btn--ghost btn--sm code__copy" onClick={copy} aria-live="polite">
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

export function CodeBlock({ code, label, language = 'python' }: { code: string; label?: string; language?: string }) {
  return (
    <figure className="code">
      <figcaption className="code__head">
        <span className="t-label muted">{label ?? language}</span>
        <CopyButton text={code} />
      </figcaption>
      <pre>
        <code>{highlight(code)}</code>
      </pre>
    </figure>
  );
}
