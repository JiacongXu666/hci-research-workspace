import type { Meeting } from '../data/content';

export function localDate(now: number | Date = new Date()) {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** "10:00 AM" → 600 (minutes after midnight). */
export function toMinutes(time: string): number | null {
  const m = time.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === 'PM') h += 12;
  return h * 60 + Number(m[2]);
}

/** 600 → "10:00 AM" */
export function fromMinutes(total: number) {
  const h24 = Math.floor(total / 60) % 24;
  const mm = String(total % 60).padStart(2, '0');
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${suffix}`;
}

/** Start times offered when scheduling: 8:00 AM to 7:30 PM, every 30 minutes. */
export const TIME_SLOTS = Array.from({ length: 24 }, (_, i) => fromMinutes(8 * 60 + i * 30));

export const DURATIONS = [30, 45, 60, 90, 120];

export function fmtDuration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/** "10:00 AM" + 60 → "10:00 – 11:00 AM"; crossing noon keeps both suffixes. */
export function fmtTimeRange(time: string, duration?: number | null) {
  const start = toMinutes(time);
  if (start === null || !duration) return time;
  const a = fromMinutes(start);
  const b = fromMinutes(start + duration);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} – ${b}` : `${a} – ${b}`;
}

/** Meetings stay upcoming while in progress, using the browser's local time. */
export function isUpcoming(m: Meeting) {
  const now = Date.now();
  const date = localDate(now);
  if (m.date !== date) return m.date > date;
  const start = toMinutes(m.time);
  if (start === null) return true;
  const clock = new Date(now);
  return start + (m.duration ?? 60) > clock.getHours() * 60 + clock.getMinutes();
}

/** Meetings on the same day whose time overlaps (unknown lengths count as 1 h). */
export function overlapping(meetings: Meeting[], date: string, time: string, duration: number) {
  const start = toMinutes(time);
  if (!date || start === null) return [];
  const end = start + duration;
  return meetings.filter((m) => {
    if (m.date !== date) return false;
    const s = toMinutes(m.time);
    if (s === null) return false;
    const e = s + (m.duration ?? 60);
    return s < end && start < e;
  });
}
