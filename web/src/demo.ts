import { ApiError, type ExperimentPatch, type LabState, type MeetingPatch, type ProjectData, type Series } from './api';
import type { Dataset, Experiment, Meeting, Person, Role } from './data/content';
import type { Member } from './store';
import { localDate } from './lib/time';

const STORAGE_KEY = 'rw-pages-state-v1';
let seedPromise: Promise<LabState> | undefined;

interface Input {
  name?: string; goal?: string; status?: ProjectData['status']; members?: string[];
  follows?: string | null; datasets?: string[]; motivation?: string; owner?: string; tags?: string[];
  results?: string; decision?: ExperimentPatch['decision'];
  description?: string; location?: string; size?: string;
  personId?: string; role?: Role; experiments?: string[];
  title?: string; purpose?: string; date?: string; time?: string; duration?: number; attendees?: string[];
  agenda?: string[]; notes?: string[]; decisions?: string[]; actions?: Meeting['actions'];
}

function fail(message: string, field?: string): never {
  const error = new ApiError(message);
  error.field = field;
  throw error;
}

async function seed() {
  seedPromise ??= fetch(`${import.meta.env.BASE_URL}demo/state.json`).then(async (response) => {
    if (!response.ok) throw new Error('The demo could not load. Refresh the page to try again.');
    return response.json() as Promise<LabState>;
  }).catch((error) => { seedPromise = undefined; throw error; });
  return seedPromise;
}

async function read(): Promise<LabState> {
  const initial = await seed();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as LabState | null;
    if (saved && Array.isArray(saved.projects) && Array.isArray(saved.people) && saved.signedIn === initial.signedIn) {
      return { ...saved, today: localDate() };
    }
  } catch { /* Start from the samples when browser storage is unavailable or invalid. */ }
  return { ...structuredClone(initial), today: localDate() };
}

function save(state: LabState) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch { fail('Your browser could not save this change. Free some browser storage or allow site storage, then try again.'); }
  window.dispatchEvent(new Event('rw-demo-change'));
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const member = (person: Person, extra: Partial<Member> = {}): Member => ({ ...person, assigned: [], invited: false, ...extra });

function activity(project: ProjectData, state: LabState, text: string, link: string) {
  project.activity.unshift({ id: crypto.randomUUID(), who: state.signedIn, text, date: state.today, link });
}

/** The UI's API contract backed by local browser storage, without server or credentials. */
export async function demoRequest<T>(method: string, route: string, body?: unknown): Promise<T> {
  const state = await read();
  const input = (body ?? {}) as Input;
  const url = new URL(route, 'https://demo.invalid');
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  let result: unknown;

  if (method === 'GET' && parts[0] === 'state') result = state;
  else if (method === 'POST' && parts[0] === 'reset') {
    const fresh = { ...structuredClone(await seed()), today: localDate() };
    save(fresh);
    result = { ok: true };
  } else if (method === 'GET' && url.pathname === '/keys/me') {
    // Presentation-only placeholder; never copy a real local-server credential into the static site.
    result = { key: 'rw_demo_local_workspace_000000000000', member: state.people.find((p) => p.id === state.signedIn) };
  } else if (method === 'POST' && parts.length === 1 && parts[0] === 'projects') {
    const name = String(input.name ?? '').trim();
    if (!name || name.length > 60 || !slug(name)) fail('Use a project name of 1–60 characters with letters or numbers.', 'name');
    const id = slug(name);
    if (state.projects.some((p) => p.id === id || p.name.toLowerCase() === name.toLowerCase())) fail('A project with this name already exists.', 'name');
    const ids = [...new Set([state.signedIn, ...(input.members ?? [])])];
    const project: ProjectData = {
      id, name, goal: input.goal?.trim() ?? '', tagline: input.goal?.trim() ?? '', status: 'ongoing', lead: state.signedIn,
      createdAt: state.today, timeline: null, experiments: [], datasets: [], meetings: [], activity: [], createdInSession: true,
      members: ids.map((id) => {
        const person = state.people.find((p) => p.id === id);
        if (!person) fail('Choose a member from the lab directory.', 'members');
        return member(person, { projectRole: id === state.signedIn ? 'Lead' : 'Contributor', invited: id !== state.signedIn, joined: state.today });
      }),
    };
    activity(project, state, `Created ${name}`, '/');
    state.projects.push(project);
    save(state);
    result = { project: { id, name } };
  } else if (parts[0] === 'projects' && parts[1]) {
    const project = state.projects.find((p) => p.id === parts[1]);
    if (!project) fail('This project no longer exists. Return to All projects.');
    const requireLead = () => { if (project.lead !== state.signedIn) fail('Only the project lead can make this change.'); };
    if (parts.length === 2 && method === 'DELETE') {
      requireLead();
      if (project.status !== 'archived') fail('Archive the project before deleting it.');
      if (url.searchParams.get('confirm') !== project.name) fail('Type the project name to confirm.', 'confirm');
      state.projects = state.projects.filter((p) => p.id !== project.id);
      save(state);
      result = { ok: true };
    } else if (parts.length === 2 && method === 'PATCH') {
      requireLead();
      if (input.status && !['ongoing', 'archived'].includes(input.status)) fail('Choose an active or archived project status.');
      if (project.status === 'archived' && (input.name !== undefined || input.goal !== undefined)) fail('Unarchive this project before editing it.');
      if (input.name !== undefined) {
        const name = input.name.trim();
        if (!name || name.length > 60) fail('Use a project name of 1–60 characters.', 'name');
        if (state.projects.some((p) => p.id !== project.id && p.name.toLowerCase() === name.toLowerCase())) fail('A project with this name already exists.', 'name');
        project.name = name;
      }
      if (input.goal !== undefined) project.goal = input.goal.trim();
      if (input.status) { project.status = input.status; project.archivedAt = input.status === 'archived' ? state.today : null; }
      save(state);
      result = { project };
    } else {
      if (method !== 'GET' && project.status === 'archived') fail('This project is archived. Unarchive it before making changes.');
      if (parts[2] === 'experiments') {
        if (method === 'POST' && parts.length === 3) {
          const name = input.name?.trim();
          if (!name) fail('Give the experiment a name.', 'name');
          if (!input.motivation?.trim()) fail('Add a motivation so others know why this was run.', 'motivation');
          if (input.follows && !project.experiments.some((e) => e.id === input.follows)) fail('Choose an existing parent experiment.', 'follows');
          const datasets = [...new Set(input.datasets ?? [])];
          if (datasets.some((id) => !project.datasets.some((d) => d.id === id))) fail('Choose datasets from this project.', 'datasets');
          const owner = input.owner ?? state.signedIn;
          if (!project.members.some((m) => m.id === owner)) fail('Choose an experiment owner from this project.', 'owner');
          const number = Math.max(0, ...project.experiments.map((e) => Number(e.id.match(/(\d+)$/)?.[1] ?? 0))) + 1;
          const experiment: Experiment = { id: `Exp-${String(number).padStart(2, '0')}`, name, status: 'ongoing', owner, start: state.today, end: null, follows: input.follows ?? null, datasets, motivation: input.motivation.trim(), results: 'Just started. No results yet.', decision: null, tags: input.tags ?? [], meetings: [], source: 'ui', run: null, createdInSession: true };
          project.experiments.unshift(experiment);
          activity(project, state, `Created ${experiment.id} · ${name}`, `/experiments/${experiment.id}`);
          save(state);
          result = { experiment, warnings: [] };
        } else {
          const experiment = project.experiments.find((e) => e.id === parts[3]);
          if (!experiment) fail('This experiment no longer exists.');
          if (method === 'GET' && parts[4] === 'metrics') {
            if (project.id === 'flickerfree' && experiment.source === 'code') {
              const response = await fetch(`${import.meta.env.BASE_URL}demo/metrics/${encodeURIComponent(project.id)}/${encodeURIComponent(experiment.id)}.json`);
              if (!response.ok) fail('The sample metrics could not load. Refresh the page to try again.');
              result = await response.json() as { id: string; series: Series };
            } else result = { id: experiment.id, series: {} };
          } else if (method === 'PATCH' && parts.length === 4) {
            const patch = input as ExperimentPatch;
            if (patch.decision) {
              const { kind, text } = patch.decision;
              if (!['kept', 'merged', 'changed', 'dropped'].includes(kind) || !text?.trim()) fail('Choose a decision and add a short reason.', 'decision');
              experiment.decision = { kind, text: text.trim(), headline: text.trim().slice(0, 90), date: state.today };
              experiment.status = kind === 'dropped' ? 'archived' : 'completed';
              experiment.end ??= state.today;
            }
            if (patch.motivation !== undefined) experiment.motivation = patch.motivation;
            if (patch.results !== undefined) experiment.results = patch.results;
            activity(project, state, patch.decision ? `Recorded a decision on ${experiment.id}` : `Updated ${experiment.id}`, `/experiments/${experiment.id}`);
            save(state);
            result = { experiment };
          }
        }
      } else if (parts[2] === 'datasets' && method === 'POST') {
        const name = input.name?.trim();
        if (!name || name.length > 80 || !slug(name)) fail('Use a dataset name of 1–80 characters with letters or numbers.', 'name');
        if (project.datasets.some((d) => d.id === slug(name) || d.name.toLowerCase() === name.toLowerCase())) fail(`This project already has a dataset called "${name}".`, 'name');
        const dataset: Dataset = { id: slug(name), name, description: input.description?.trim() || 'No description yet.', location: input.location?.trim() || '—', size: input.size?.trim() || '—', addedBy: state.signedIn, added: state.today, createdInSession: true };
        project.datasets.push(dataset);
        activity(project, state, `Added dataset ${name}`, `/datasets/${dataset.id}`);
        save(state);
        result = { dataset, existed: false };
      } else if (parts[2] === 'members' && parts[3] === 'invite' && method === 'POST') {
        const person = state.people.find((p) => p.id === input.personId);
        if (!person || project.members.some((m) => m.id === person.id)) fail('Choose a lab member who is not already on this project.');
        const invited = member(person, { invited: true, projectRole: input.role ?? 'Contributor', assigned: input.experiments ?? [], joined: state.today });
        project.members.push(invited);
        activity(project, state, `Invited ${person.name}`, `/team/${person.id}`);
        save(state);
        result = { member: invited };
      } else if (parts[2] === 'meetings') {
        if (method === 'POST' && parts.length === 3) {
          if (!input.title?.trim()) fail('Give the meeting a title.', 'title');
          if (!input.date || input.date < state.today) fail('Pick today or a later date.', 'date');
          if (!input.time || !input.attendees?.length) fail('Choose a time and at least one attendee.');
          const meeting: Meeting = { id: `m-${crypto.randomUUID()}`, title: input.title.trim(), date: input.date, time: input.time, duration: input.duration ?? 60, purpose: input.purpose ?? '', location: input.location ?? '', attendees: input.attendees, experiments: input.experiments ?? [], agenda: [], notes: [], decisions: [], actions: [], createdInSession: true };
          project.meetings.push(meeting);
          activity(project, state, `Scheduled ${meeting.title}`, `/meetings/${meeting.id}`);
          save(state);
          result = { meeting };
        } else if (method === 'PATCH' && parts.length === 4) {
          const meeting = project.meetings.find((m) => m.id === parts[3]);
          if (!meeting) fail('This meeting no longer exists.');
          const patch = input as MeetingPatch;
          for (const key of ['agenda', 'notes', 'decisions'] as const) if (patch[key] !== undefined) meeting[key] = patch[key];
          if (patch.actions !== undefined) meeting.actions = patch.actions;
          activity(project, state, `Updated notes for ${meeting.title}`, `/meetings/${meeting.id}`);
          save(state);
          result = { meeting };
        }
      }
    }
  }
  if (result === undefined) fail('This operation requires the local workspace server.');
  return structuredClone(result) as T;
}
