import type { ActionItem, Activity, Dataset, DecisionKind, Experiment, Meeting, Person, Role, Status } from './data/content';
import type { Member } from './store';
import { IS_DEMO } from './lib/deployment';

export type LabelPlace = 'below' | 'above' | 'right';

/** Optional hand-made timeline layout (FlickerFree's comes from the brief). */
export interface TimelineShape {
  main: string[];
  branches: Record<string, { lane: number; dropped?: boolean; mergeInto?: string }>;
  labels?: Record<string, LabelPlace>;
}

export interface ProjectData {
  id: string;
  name: string;
  tagline: string;
  goal: string;
  status: Status;
  lead: string;
  createdAt: string;
  timeline: TimelineShape | null;
  experiments: Experiment[];
  datasets: Dataset[];
  meetings: Meeting[];
  activity: Activity[];
  members: Member[];
  createdInSession?: boolean;
  archivedAt?: string | null;
}

/** Everything the web app reads from the server in one request. */
export interface LabState {
  today: string;
  signedIn: string;
  people: Person[]; // the lab directory
  projects: ProjectData[];
}

/** One series per metric key: [step, value, timestamp ms]. */
export type Series = Record<string, [number, number, number][]>;

export class ApiError extends Error {
  field?: string;
}

/** Meeting notes: each list given replaces the stored one. */
export interface MeetingPatch {
  agenda?: string[];
  notes?: string[];
  decisions?: string[];
  actions?: ActionItem[];
}

export interface ExperimentPatch {
  motivation?: string;
  results?: string;
  /** Recording a decision is what moves an experiment to Completed / Archived. */
  decision?: { kind: DecisionKind; text: string };
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (IS_DEMO) return (await import('./demo')).demoRequest<T>(method, path, body);
  const res = await fetch(`./api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new ApiError(data.error ?? `Request failed (${res.status})`);
    err.field = data.field;
    throw err;
  }
  return data as T;
}

const p = (pid: string) => `/projects/${encodeURIComponent(pid)}`;
const e = (pid: string, id: string) => `${p(pid)}/experiments/${encodeURIComponent(id)}`;

export const api = {
  state: () => request<LabState>('GET', '/state'),
  myKey: () => request<{ key: string; member: Person }>('GET', '/keys/me'),
  createProject: (body: { name: string; goal: string; members: string[] }) =>
    request<{ project: { id: string; name: string } }>('POST', '/projects', body),
  updateProject: (pid: string, patch: { name?: string; goal?: string; status?: Status }) =>
    request<{ project: { id: string; name: string; status: Status } }>('PATCH', p(pid), patch),
  deleteProject: (pid: string, confirmName: string) =>
    request<{ ok: boolean }>('DELETE', `${p(pid)}?confirm=${encodeURIComponent(confirmName)}`),
  metrics: (pid: string, id: string) => request<{ id: string; series: Series }>('GET', `${e(pid, id)}/metrics`),
  createExperiment: (
    pid: string,
    body: { name: string; follows: string | null; datasets: string[]; motivation: string; owner: string; tags: string[] },
  ) => request<{ experiment: Experiment; warnings: string[] }>('POST', `${p(pid)}/experiments`, body),
  updateExperiment: (pid: string, id: string, patch: ExperimentPatch) =>
    request<{ experiment: Experiment }>('PATCH', e(pid, id), patch),
  createDataset: (pid: string, body: { name: string; location: string; description: string; size: string }) =>
    request<{ dataset: Dataset; existed: boolean }>('POST', `${p(pid)}/datasets`, body),
  invite: (pid: string, personId: string, role: Role, experiments: string[]) =>
    request<{ member: Member }>('POST', `${p(pid)}/members/invite`, { personId, role, experiments }),
  scheduleMeeting: (pid: string, body: Omit<Meeting, 'id' | 'agenda' | 'notes' | 'decisions' | 'actions'>) =>
    request<{ meeting: Meeting }>('POST', `${p(pid)}/meetings`, body),
  updateMeeting: (pid: string, id: string, patch: MeetingPatch) =>
    request<{ meeting: Meeting }>('PATCH', `${p(pid)}/meetings/${encodeURIComponent(id)}`, patch),
  reset: () => request<{ ok: boolean }>('POST', '/reset'),
};

/**
 * Server-sent events: "state" when any record changes, "metrics" when a run
 * logs new points. EventSource reconnects by itself if the server restarts.
 */
export function subscribe(handlers: {
  state?: () => void;
  metrics?: (d: { project: string; id: string; step: number }) => void;
}) {
  if (IS_DEMO) {
    const onChange = () => handlers.state?.();
    window.addEventListener('rw-demo-change', onChange);
    const onStorage = (event: StorageEvent) => { if (event.key === 'rw-pages-state-v1') onChange(); };
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener('rw-demo-change', onChange); window.removeEventListener('storage', onStorage); };
  }
  const es = new EventSource('./api/events');
  if (handlers.state) es.addEventListener('state', () => handlers.state!());
  if (handlers.metrics)
    es.addEventListener('metrics', (ev) => handlers.metrics!(JSON.parse((ev as MessageEvent).data)));
  return () => es.close();
}
