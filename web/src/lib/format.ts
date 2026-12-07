const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parse(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** "2026-10-14" → "Oct 14" */
export function fmtDate(iso: string) {
  const d = parse(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "2026-10-14" → "Wed, Oct 14" */
export function fmtDay(iso: string) {
  const d = parse(iso);
  return `${WEEKDAYS[d.getUTCDay()]}, ${fmtDate(iso)}`;
}

export function monthShort(iso: string) {
  return MONTHS[parse(iso).getUTCMonth()];
}

export function dayNum(iso: string) {
  return parse(iso).getUTCDate();
}

export function fmtRange(start: string, end: string | null) {
  return `${fmtDate(start)} – ${end ? fmtDate(end) : 'now'}`;
}

/** Days between two ISO dates (b − a). */
export function daysBetween(a: string, b: string) {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);
}

export function addDays(iso: string, n: number) {
  const d = parse(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
