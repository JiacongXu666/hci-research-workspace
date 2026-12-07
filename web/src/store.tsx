import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Loader2, ServerCrash } from 'lucide-react';
import { api, subscribe, type ExperimentPatch, type LabState, type MeetingPatch, type ProjectData } from './api';
import type { AIScript, Dataset, Experiment, Meeting, Person, Role } from './data/content';

/**
 * Version C store, in two layers:
 *   - LabProvider: the whole lab (all projects) from the server, kept in sync
 *     through server-sent events, plus toasts.
 *   - ProjectScope: one project, selected by the URL (/p/<project>/…). Pages
 *     inside a project read it with useStore(), exactly as in Version A.
 */

export interface Member extends Person {
  invited?: boolean;
  projectRole?: Role | 'Lead';
  assigned: string[]; // experiment ids assigned (beyond ownership)
}

export interface Toast {
  id: number;
  message: string;
  /** Optional inline action, e.g. Undo after archiving. */
  action?: { label: string; run: () => void };
}

interface NewExperimentInput {
  name: string;
  follows: string | null;
  datasets: string[];
  motivation: string;
  owner: string;
  tags: string[];
}

interface NewMeetingInput {
  title: string;
  purpose: string;
  date: string;
  time: string;
  duration: number;
  location: string;
  attendees: string[];
  experiments: string[];
}

/* ================================================================ lab */

interface Lab extends LabState {
  toasts: Toast[];
  toast: (message: string, action?: Toast['action']) => void;
  dismissToast: (id: number) => void;
  /** Bumps for "<project>/<experiment>" whenever that run logs new points. */
  metricsTick: Record<string, number>;
  /** Wall clock, refreshed every few seconds, for "live" indicators. */
  now: number;
  reload: () => Promise<void>;
  createProject: (input: { name: string; goal: string; members: string[] }) => Promise<{ id: string; name: string }>;
  updateProject: (pid: string, patch: { name?: string; goal?: string; status?: ProjectData['status'] }) => Promise<void>;
  deleteProject: (pid: string, confirmName: string) => Promise<void>;
}

const LabContext = createContext<Lab | null>(null);

export const LIVE_WINDOW_MS = 30_000;
export function isLive(exp: Experiment, now: number) {
  const run = exp.run;
  return !!run && run.status === 'running' && !!run.heartbeat && now - run.heartbeat < LIVE_WINDOW_MS;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LabState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [metricsTick, setMetricsTick] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const toastId = useRef(0);
  const refetchTimer = useRef<number | null>(null);

  const reload = useCallback(async () => {
    try {
      setState(await api.state());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  /** Coalesces bursts of events (a run logging every second) into one fetch. */
  const scheduleRefetch = useCallback(
    (delay = 150) => {
      if (refetchTimer.current) return;
      refetchTimer.current = window.setTimeout(() => {
        refetchTimer.current = null;
        reload();
      }, delay);
    },
    [reload],
  );

  useEffect(() => {
    reload();
    const off = subscribe({
      state: () => scheduleRefetch(150),
      metrics: ({ project, id }) => {
        const key = `${project}/${id}`;
        setMetricsTick((t) => ({ ...t, [key]: (t[key] ?? 0) + 1 }));
        scheduleRefetch(1000);
      },
    });
    const clock = window.setInterval(() => setNow(Date.now()), 5000);
    return () => {
      off();
      window.clearInterval(clock);
    };
  }, [reload, scheduleRefetch]);

  const dismissToast = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (message: string, action?: Toast['action']) => {
      const id = ++toastId.current;
      setToasts((ts) => [...ts, { id, message, action }]);
      // Toasts with an action (Undo) stay a little longer.
      window.setTimeout(() => dismissToast(id), action ? 8000 : 4000);
    },
    [dismissToast],
  );

  const createProject = useCallback(
    async (input: { name: string; goal: string; members: string[] }) => {
      const { project } = await api.createProject(input);
      await reload();
      return project;
    },
    [reload],
  );

  const updateProject = useCallback(
    async (pid: string, patch: { name?: string; goal?: string; status?: ProjectData['status'] }) => {
      await api.updateProject(pid, patch);
      await reload();
    },
    [reload],
  );

  /** Deletes on the server only; the caller leaves the project, then reloads. */
  const deleteProject = useCallback(async (pid: string, confirmName: string) => {
    await api.deleteProject(pid, confirmName);
  }, []);

  const value = useMemo<Lab | null>(
    () =>
      state && { ...state, toasts, toast, dismissToast, metricsTick, now, reload, createProject, updateProject, deleteProject },
    [state, toasts, toast, dismissToast, metricsTick, now, reload, createProject, updateProject, deleteProject],
  );

  if (!value) {
    return (
      <div className="boot" role={error ? 'alert' : 'status'}>
        {error ? (
          <>
            <ServerCrash size={24} aria-hidden="true" />
            <strong>Can't reach the workspace server</strong>
            <span className="muted">{error}</span>
            <button type="button" className="btn btn--secondary" onClick={reload}>
              Try again
            </button>
          </>
        ) : (
          <>
            <Loader2 size={24} className="spin" aria-hidden="true" />
            <span className="muted">Loading workspace…</span>
          </>
        )}
      </div>
    );
  }
  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
}

export function useLab() {
  const ctx = useContext(LabContext);
  if (!ctx) throw new Error('useLab must be used inside <StoreProvider>');
  return ctx;
}

/* ============================================================ project */

export interface ProjectInfo {
  id: string;
  name: string;
  tagline: string;
  goal: string;
  status: ProjectData['status'];
  lead: string;
  createdAt: string;
  timeline: ProjectData['timeline'];
  archivedAt?: string | null;
}

interface Store {
  project: ProjectInfo;
  today: string;
  signedIn: string;
  experiments: Experiment[];
  meetings: Meeting[];
  members: Member[];
  datasets: ProjectData['datasets'];
  activity: ProjectData['activity'];
  /** Lab members who are not on this project yet (invite picker). */
  candidates: Person[];
  /** Archived projects are read-only. */
  readOnly: boolean;
  /** The signed-in user leads this project (may rename, archive, delete). */
  isLead: boolean;
  toasts: Toast[];
  aiOpen: boolean;
  aiThread: AIScript[];
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  highlight: string | null;
  /** Bumps for an experiment id whenever its run logs new points. */
  metricsTick: Record<string, number>;
  now: number;
  addExperiment: (input: NewExperimentInput) => Promise<Experiment>;
  updateExperiment: (id: string, patch: ExperimentPatch) => Promise<void>;
  scheduleMeeting: (input: NewMeetingInput) => Promise<Meeting>;
  updateMeeting: (id: string, patch: MeetingPatch) => Promise<void>;
  /** Ticks an action item on or off (meeting id + index in its list). */
  setActionDone: (meetingId: string, index: number, done: boolean) => Promise<void>;
  inviteMember: (personId: string, role: Role, experimentIds: string[]) => Promise<Member>;
  addDataset: (input: { name: string; location: string; description: string; size: string }) => Promise<Dataset>;
  toast: (message: string, action?: Toast['action']) => void;
  dismissToast: (id: number) => void;
  setAiOpen: (open: boolean) => void;
  askAI: (message: AIScript) => void;
  clearHighlight: () => void;
}

const StoreContext = createContext<Store | null>(null);

/** Provides one project to everything under /p/<pid>. Remount per project. */
export function ProjectScope({ pid, children, fallback }: { pid: string; children: ReactNode; fallback: ReactNode }) {
  const lab = useLab();
  const [aiOpen, setAiOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [aiThread, setAiThread] = useState<AIScript[]>([]);
  const [highlight, setHighlight] = useState<string | null>(null);
  const data = lab.projects.find((p) => p.id === pid);

  const addExperiment = useCallback(
    async (input: NewExperimentInput) => {
      const { experiment } = await api.createExperiment(pid, input);
      await lab.reload();
      setHighlight(experiment.id);
      return experiment;
    },
    [pid, lab],
  );
  const updateExperiment = useCallback(
    async (id: string, patch: ExperimentPatch) => {
      await api.updateExperiment(pid, id, patch);
      await lab.reload();
    },
    [pid, lab],
  );
  const scheduleMeeting = useCallback(
    async (input: NewMeetingInput) => {
      const { meeting } = await api.scheduleMeeting(pid, { ...input, createdInSession: true });
      await lab.reload();
      setHighlight(meeting.id);
      return meeting;
    },
    [pid, lab],
  );
  const updateMeeting = useCallback(
    async (id: string, patch: MeetingPatch) => {
      await api.updateMeeting(pid, id, patch);
      await lab.reload();
    },
    [pid, lab],
  );
  const setActionDone = useCallback(
    async (meetingId: string, index: number, done: boolean) => {
      const meeting = data?.meetings.find((m) => m.id === meetingId);
      if (!meeting) return;
      const actions = meeting.actions.map((a, i) => (i === index ? { ...a, done } : a));
      await api.updateMeeting(pid, meetingId, { actions });
      await lab.reload();
    },
    [pid, lab, data],
  );
  const inviteMember = useCallback(
    async (personId: string, role: Role, experimentIds: string[]) => {
      const { member } = await api.invite(pid, personId, role, experimentIds);
      await lab.reload();
      setHighlight(personId);
      return member;
    },
    [pid, lab],
  );
  const addDataset = useCallback(
    async (input: { name: string; location: string; description: string; size: string }) => {
      const { dataset } = await api.createDataset(pid, input);
      await lab.reload();
      setHighlight(dataset.id);
      return dataset;
    },
    [pid, lab],
  );
  const askAI = useCallback((message: AIScript) => setAiThread((thread) => [...thread, message]), []);
  const clearHighlight = useCallback(() => setHighlight(null), []);

  const value = useMemo<Store | null>(() => {
    if (!data) return null;
    const prefix = `${pid}/`;
    const metricsTick: Record<string, number> = {};
    for (const [k, v] of Object.entries(lab.metricsTick)) if (k.startsWith(prefix)) metricsTick[k.slice(prefix.length)] = v;
    const { experiments, meetings, members, datasets, activity, ...info } = data;
    return {
      project: info,
      today: lab.today,
      signedIn: lab.signedIn,
      experiments,
      meetings,
      members,
      datasets,
      activity,
      candidates: lab.people.filter((p) => !members.some((m) => m.id === p.id)),
      readOnly: info.status === 'archived',
      isLead: info.lead === lab.signedIn,
      toasts: lab.toasts,
      aiOpen,
      aiThread,
      searchOpen,
      setSearchOpen,
      highlight,
      metricsTick,
      now: lab.now,
      addExperiment,
      updateExperiment,
      scheduleMeeting,
      updateMeeting,
      setActionDone,
      inviteMember,
      addDataset,
      toast: lab.toast,
      dismissToast: lab.dismissToast,
      setAiOpen,
      askAI,
      clearHighlight,
    };
  }, [data, pid, lab, aiOpen, aiThread, searchOpen, highlight, addExperiment, updateExperiment, scheduleMeeting, updateMeeting, setActionDone, inviteMember, addDataset, askAI, clearHighlight]);

  if (!value) return <>{fallback}</>;
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <ProjectScope>');
  return ctx;
}

/* ------------------------------------------------------------ lookups */

export function useLookups() {
  const { experiments, meetings, members, candidates, datasets } = useStore();
  return useMemo(() => {
    const personById = (id: string): Person | undefined =>
      members.find((m) => m.id === id) ?? candidates.find((c) => c.id === id);
    const experimentById = (id: string) => experiments.find((e) => e.id === id);
    const datasetById = (id: string) => datasets.find((d) => d.id === id);
    const meetingById = (id: string) => meetings.find((m) => m.id === id);
    const experimentsUsing = (datasetId: string) =>
      experiments.filter((e) => e.datasets.includes(datasetId)).sort((a, b) => a.start.localeCompare(b.start));
    const experimentsFor = (personId: string) => {
      const m = members.find((x) => x.id === personId);
      return experiments
        .filter((e) => e.owner === personId || m?.assigned.includes(e.id))
        .sort((a, b) => a.start.localeCompare(b.start));
    };
    const meetingsFor = (personId: string) => meetings.filter((mt) => mt.attendees.includes(personId));
    const meetingsDiscussing = (expId: string) =>
      meetings.filter((mt) => mt.experiments.includes(expId)).sort((a, b) => a.date.localeCompare(b.date));
    /** Every action item a person owns, newest meeting first. */
    const actionsFor = (personId: string) =>
      [...meetings]
        .sort((a, b) => b.date.localeCompare(a.date))
        .flatMap((meeting) =>
          meeting.actions.map((action, index) => ({ meeting, action, index })).filter((x) => x.action.owner === personId),
        );
    /** Experiments that follow this one (its branches on the timeline). */
    const childrenOf = (expId: string) =>
      experiments.filter((e) => e.follows === expId).sort((a, b) => a.start.localeCompare(b.start));
    return {
      personById,
      experimentById,
      datasetById,
      meetingById,
      experimentsUsing,
      experimentsFor,
      meetingsFor,
      meetingsDiscussing,
      actionsFor,
      childrenOf,
    };
  }, [experiments, meetings, members, candidates, datasets]);
}
