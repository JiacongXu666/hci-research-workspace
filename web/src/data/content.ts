/**
 * Sample project content for the FlickerFree workspace.
 *
 * This file is the single source of truth for every name, date, note and
 * number shown in the prototype. It follows the design brief's
 * "Sample project content" word for word and doubles as the answer key for
 * testing.
 */

export type Status = 'ongoing' | 'completed' | 'archived';
export type DecisionKind = 'kept' | 'merged' | 'changed' | 'dropped';

export interface Person {
  id: string;
  name: string;
  initials: string;
  role: string;
  email: string;
  joined: string; // ISO date
  focus: string; // what to ask them about
}

export interface Decision {
  date: string; // ISO date
  kind: DecisionKind;
  headline: string; // short line shown on the Timeline notes panel
  text: string; // full reasoning shown on the experiment page
}

export interface Experiment {
  id: string;
  name: string;
  status: Status;
  owner: string; // person id
  start: string; // ISO date
  end: string | null; // null = still running
  datasets: string[]; // dataset ids
  follows: string | null; // experiment id
  motivation: string;
  results: string;
  decision: Decision | null;
  tags: string[];
  meetings: string[]; // meeting ids where it was discussed
  createdInSession?: boolean;
  /** Version C: where the record came from and its training run, if any. */
  source?: 'code' | 'ui';
  run?: RunInfo | null;
}

export type RunStatus = 'running' | 'finished' | 'crashed';

export interface RunInfo {
  status: RunStatus;
  source: 'code';
  lastStep: number;
  totalSteps: number | null;
  metricKeys: string[];
  summary: Record<string, number>; // latest value per metric
  config: Record<string, unknown>;
  git: { commit: string; branch: string | null; dirty: boolean } | null;
  command: string | null;
  host: string | null;
  python: string | null;
  startedAt: number | null;
  heartbeat: number | null; // ms; null for seeded (non-live) runs
  finishedAt: number | null;
}

export interface Dataset {
  id: string;
  name: string;
  description: string;
  location: string;
  addedBy: string;
  added: string; // ISO date
  size: string;
  createdInSession?: boolean;
}

export interface ActionItem {
  task: string;
  owner: string;
  /** Version C: ticked off on the meeting page, the Overview or a member page. */
  done?: boolean;
}

export interface Meeting {
  id: string;
  date: string; // ISO date
  time: string; // start, e.g. "10:00 AM"
  duration?: number | null; // minutes (Version C scheduling)
  title: string;
  attendees: string[];
  location: string;
  purpose: string;
  agenda: string[];
  notes: string[];
  decisions: string[];
  actions: ActionItem[];
  experiments: string[];
  createdInSession?: boolean;
}


export const project = {
  id: 'flickerfree',
  name: 'FlickerFree',
  tagline: 'Temporally consistent video generation',
  goal: 'Generate video with less frame-to-frame flicker.',
};

export const otherProjects = [
  {
    id: 'motionbench',
    name: 'MotionBench',
    tagline: 'Benchmark for motion quality in generated video',
    status: 'ongoing' as Status,
    meta: 'Lead: Lena Ortiz · 3 members · 5 experiments',
    updated: 'Updated Nov 12',
  },
  {
    id: 'caption-to-clip',
    name: 'Caption-to-Clip',
    tagline: 'Text-conditioned short clip retrieval',
    status: 'archived' as Status,
    meta: 'Lead: Maya Chen · 2 members · 6 experiments',
    updated: 'Updated Aug 30',
  },
];

/** Signed-in user: Daniel Park (Persona 1). */
export const SIGNED_IN = 'p2';
export const PROJECT_LEAD = 'p1';

export const people: Person[] = [
  {
    id: 'p1',
    name: 'Maya Chen',
    initials: 'MC',
    role: 'Postdoc, project lead',
    email: 'maya.chen@jhu.edu',
    joined: '2026-09-22',
    focus: 'Project direction, compute budget and the human study',
  },
  {
    id: 'p2',
    name: 'Daniel Park',
    initials: 'DP',
    role: 'PhD student (you)',
    email: 'daniel.park@jhu.edu',
    joined: '2026-09-22',
    focus: 'Motion-guided attention and the 512 px decoder',
  },
  {
    id: 'p3',
    name: 'Arjun Rao',
    initials: 'AR',
    role: "Master's student",
    email: 'arjun.rao@jhu.edu',
    joined: '2026-09-22',
    focus: 'Datasets (UCF-101, DAVIS-2017) and the early pilots',
  },
  {
    id: 'p4',
    name: 'Lena Ortiz',
    initials: 'LO',
    role: 'PhD student',
    email: 'lena.ortiz@jhu.edu',
    joined: '2026-09-22',
    focus: 'Training setup, learning-rate schedule and long clips',
  },
];

/**
 * Lab members who are not yet on the project (invite modal).
 * Sam Lee and Priya Nair are invited during testing; the other two are decoys.
 * Listed alphabetically so no task set gets a head start.
 */
export const candidates: Person[] = [
  { id: 'p7', name: 'Grace Liu', initials: 'GL', email: 'grace.liu@jhu.edu' },
  { id: 'p8', name: 'Omar Haddad', initials: 'OH', email: 'omar.haddad@jhu.edu' },
  { id: 'p6', name: 'Priya Nair', initials: 'PN', email: 'priya.nair@jhu.edu' },
  { id: 'p5', name: 'Sam Lee', initials: 'SL', email: 'sam.lee@jhu.edu' },
].map((c) => ({ ...c, role: '', joined: '', focus: '' }));

export const roles = ['Viewer', 'Contributor', 'Lead'] as const;
export type Role = (typeof roles)[number];

export const datasets: Dataset[] = [
  {
    id: 'webvid',
    name: 'WebVid-10M subset',
    description: '200k text–video clips',
    location: '/data/webvid_200k',
    addedBy: 'p1',
    added: '2026-09-20',
    size: '1.9 TB',
  },
  {
    id: 'ucf101',
    name: 'UCF-101',
    description: '13k action clips',
    location: '/data/ucf101',
    addedBy: 'p3',
    added: '2026-09-28',
    size: '6.5 GB',
  },
  {
    id: 'davis2017',
    name: 'DAVIS-2017',
    description: '150 high-motion videos',
    location: '/data/davis2017',
    addedBy: 'p3',
    added: '2026-10-05',
    size: '2.1 GB',
  },
  {
    id: 'kinetics',
    name: 'Kinetics-600 subset',
    description: '50k action clips',
    location: '/data/kinetics_50k',
    addedBy: 'p4',
    added: '2026-10-29',
    size: '410 GB',
  },
];

export const experiments: Experiment[] = [
  {
    id: 'Baseline-01',
    name: 'Baseline video diffusion',
    status: 'completed',
    owner: 'p1',
    start: '2026-09-22',
    end: '2026-10-03',
    datasets: ['webvid'],
    follows: null,
    motivation:
      'Set up a plain video diffusion model so every later idea has a fair reference point.',
    results:
      'Trains stably on 4 A100s. Clear flicker between frames, worst on fast motion. FVD 412.',
    decision: {
      date: '2026-10-03',
      kind: 'kept',
      headline: 'Kept as the reference baseline.',
      text: 'Kept as the reference baseline. Every later run is compared to this one.',
    },
    tags: ['baseline'],
    meetings: [],
  },
  {
    id: 'Pilot-02',
    name: 'Frame interpolation head',
    status: 'archived',
    owner: 'p3',
    start: '2026-09-29',
    end: '2026-10-05',
    datasets: ['ucf101'],
    follows: 'Baseline-01',
    motivation:
      'Check whether predicting in-between frames with a separate head smooths motion between frames.',
    results:
      'FVD 408 against 412 for the baseline, within noise. Flicker looked about the same.',
    decision: {
      date: '2026-10-06',
      kind: 'dropped',
      headline: 'Dropped the frame interpolation head.',
      text: 'Dropped: no quality gain over the baseline.',
    },
    tags: ['architecture', 'pilot'],
    meetings: [],
  },
  {
    id: 'Pilot-03',
    name: 'Temporal-consistency loss',
    status: 'archived',
    owner: 'p3',
    start: '2026-10-06',
    end: '2026-10-13',
    datasets: ['davis2017'],
    follows: 'Baseline-01',
    motivation: 'Reduce frame-to-frame flicker without a separate post-processing step.',
    results:
      'Flicker dropped only slightly. Training time doubled, and fast motion came out blurred.',
    decision: {
      date: '2026-10-14',
      kind: 'dropped',
      headline: 'Dropped the temporal-consistency loss.',
      text: 'Dropped: reduced flicker only slightly, doubled training time and blurred fast motion.',
    },
    tags: ['loss', 'pilot'],
    meetings: ['m-oct14'],
  },
  {
    id: 'Exp-04',
    name: 'Motion-guided attention',
    status: 'completed',
    owner: 'p2',
    start: '2026-10-15',
    end: '2026-10-28',
    datasets: ['webvid'],
    follows: 'Baseline-01',
    motivation:
      'Use motion cues to guide attention, so moving objects stay consistent from frame to frame.',
    results:
      'FVD 371 against 412 for the baseline. Visibly less flicker on moving objects at about the same training cost.',
    decision: {
      date: '2026-10-29',
      kind: 'merged',
      headline: 'Merged motion-guided attention into the main model.',
      text: 'Merged into the main model.',
    },
    tags: ['attention', 'motion'],
    meetings: ['m-oct28'],
  },
  {
    id: 'Exp-05',
    name: 'Longer clips (32 frames)',
    status: 'completed',
    owner: 'p4',
    start: '2026-10-30',
    end: '2026-11-04',
    datasets: ['kinetics'],
    follows: 'Exp-04',
    motivation: 'Check whether training on 32-frame clips keeps motion smooth over longer videos.',
    results: 'Long clips look noticeably smoother. FVD 362. Each step takes about 30% longer.',
    decision: {
      date: '2026-11-04',
      kind: 'kept',
      headline: 'Kept 32-frame training in the main setup.',
      text: 'Kept: smoother long clips.',
    },
    tags: ['data', 'clip length'],
    meetings: ['m-nov03'],
  },
  {
    id: 'Ablation-07',
    name: 'Cosine learning-rate schedule',
    status: 'completed',
    owner: 'p4',
    start: '2026-11-03',
    end: '2026-11-07',
    datasets: ['kinetics'],
    follows: 'Exp-05',
    motivation:
      'Quick sanity check before the longer runs: would a cosine learning-rate schedule make training more stable?',
    results:
      "Loss spiked after step 40k with the cosine schedule. We reran it twice to make sure it wasn't a fluke.",
    decision: {
      date: '2026-11-07',
      kind: 'changed',
      headline: 'Switched to linear warm-up then constant rate.',
      text: 'Changed: switched to linear warm-up then constant rate, because cosine caused loss spikes after step 40k.',
    },
    tags: ['learning rate', 'ablation'],
    meetings: [],
  },
  {
    id: 'Exp-06',
    name: 'Higher-resolution decoder (512 px)',
    status: 'ongoing',
    owner: 'p2',
    start: '2026-11-10',
    end: null,
    datasets: ['webvid'],
    follows: 'Exp-05',
    motivation: 'Raise the decoder output to 512 px and check that fine detail stays stable without new flicker.',
    results: 'Running. At step 30k, detail is sharper; flicker not measured yet.',
    decision: null,
    tags: ['decoder', 'resolution'],
    meetings: ['m-nov10', 'm-nov17'],
  },
  {
    id: 'Exp-08',
    name: 'Motion-guided attention v2',
    status: 'ongoing',
    owner: 'p1',
    start: '2026-11-17',
    end: null,
    datasets: ['webvid', 'davis2017'],
    follows: 'Exp-06',
    motivation: 'Extend motion-guided attention so fast, high-motion scenes stay steady too.',
    results: 'Running. Early samples on DAVIS-2017 look steadier on fast motion; no FVD yet.',
    decision: null,
    tags: ['attention', 'motion'],
    meetings: ['m-nov17'],
  },
];

const ALL = ['p1', 'p2', 'p3', 'p4'];

export const meetings: Meeting[] = [
  {
    id: 'm-dec04',
    date: '2026-12-04',
    time: '2:00 PM',
    title: 'Paper outline',
    attendees: ALL,
    location: 'Lab meeting room',
    purpose: 'Agree on the story of the paper and the figures we need.',
    agenda: ['Main claim and contributions', 'Figure and table list', 'Who writes which section'],
    notes: [],
    decisions: [],
    actions: [],
    experiments: [],
  },
  {
    id: 'm-dec01',
    date: '2026-12-01',
    time: '10:00 AM',
    title: 'Weekly sync',
    attendees: ALL,
    location: 'Lab meeting room',
    purpose: 'Weekly check-in on running experiments.',
    agenda: ['Exp-06 flicker numbers', 'Exp-08 first results', 'Paper outline prep'],
    notes: [],
    decisions: [],
    actions: [],
    experiments: ['Exp-06', 'Exp-08'],
  },
  {
    id: 'm-nov17',
    date: '2026-11-17',
    time: '10:00 AM',
    title: 'Weekly sync',
    attendees: ALL,
    location: 'Lab meeting room',
    purpose: 'Weekly check-in on running experiments.',
    agenda: ['Exp-06 progress', 'Plan for high-motion cases', 'Next experiments'],
    notes: [
      'Daniel showed Exp-06: detail is sharper at 512 px; flicker not measured yet.',
      'Fast-motion clips still flicker more than the rest.',
      'Arjun suggested reusing DAVIS-2017 for the high-motion cases.',
      'Maya will run the next attention variant on WebVid plus DAVIS.',
    ],
    decisions: ['Start Exp-08 using DAVIS-2017 for high-motion cases.'],
    actions: [
      { task: 'Start Exp-08', owner: 'p1' },
      { task: 'Measure flicker on Exp-06', owner: 'p2' },
      { task: 'Share the DAVIS-2017 data loader', owner: 'p3' },
    ],
    experiments: ['Exp-06', 'Exp-08'],
  },
  {
    id: 'm-nov10',
    date: '2026-11-10',
    time: '3:00 PM',
    title: 'Compute budget',
    attendees: ['p1', 'p2', 'p4'],
    location: 'Lab meeting room',
    purpose: 'Agree how GPU time is shared before the 512 px runs.',
    agenda: ['GPU use last month', 'Budget for the 512 px runs'],
    notes: [
      'October runs used about 40% more GPU hours than planned.',
      'Exp-06 at 512 px needs more memory per run.',
      'Long runs block the queue for everyone else.',
    ],
    decisions: ["Cap each run at 4 A100 GPUs and 48 hours; longer runs need Maya's sign-off."],
    actions: [
      { task: 'Post the cap in the lab channel', owner: 'p1' },
      { task: 'Fit Exp-06 into 48 hours', owner: 'p2' },
      { task: 'Track GPU hours weekly', owner: 'p4' },
    ],
    experiments: ['Exp-06'],
  },
  {
    id: 'm-nov03',
    date: '2026-11-03',
    time: '10:00 AM',
    title: 'Evaluation planning',
    attendees: ALL,
    location: 'Lab meeting room',
    purpose: 'Decide how results will be measured for the paper.',
    agenda: ['Which metrics go in the paper', 'Human study size and setup', 'Timeline to the paper outline'],
    notes: [
      'FVD alone misses flicker that people notice.',
      'Lena showed Exp-05 clips: long clips look smoother.',
      'We can recruit about 20 people from the department.',
      'Maya will draft the study protocol.',
    ],
    decisions: ['Report FVD plus a 20-person human preference study.'],
    actions: [
      { task: 'Draft the human study protocol', owner: 'p1' },
      { task: 'Compute FVD for Exp-04 and Exp-05', owner: 'p4' },
      { task: 'Book a room for the study', owner: 'p2' },
    ],
    experiments: ['Exp-05'],
  },
  {
    id: 'm-oct28',
    date: '2026-10-28',
    time: '10:00 AM',
    title: 'Weekly sync',
    attendees: ALL,
    location: 'Lab meeting room',
    purpose: 'Weekly check-in on running experiments.',
    agenda: ['Exp-04 results', 'What to try next'],
    notes: [
      'Daniel showed Exp-04: FVD 371 against 412 for the baseline.',
      'Less flicker on moving objects at about the same training cost.',
      'Lena proposed training on longer clips as the next step.',
    ],
    decisions: ['Merge motion-guided attention into the main model.'],
    actions: [
      { task: 'Merge Exp-04 into the main model', owner: 'p2' },
      { task: 'Set up a 32-frame data loader', owner: 'p4' },
    ],
    experiments: ['Exp-04'],
  },
  {
    id: 'm-oct14',
    date: '2026-10-14',
    time: '10:00 AM',
    title: 'Weekly sync',
    attendees: ALL,
    location: 'Lab meeting room',
    purpose: 'Weekly check-in on running experiments.',
    agenda: ['Pilot-03 results', 'Keep or drop the temporal-consistency loss'],
    notes: [
      'Arjun: flicker dropped only slightly with the temporal-consistency loss.',
      'Training time doubled compared with the baseline.',
      'Fast motion came out blurred in most samples.',
      'The group agreed the cost is not worth it.',
    ],
    decisions: ['Drop the temporal-consistency loss.'],
    actions: [
      { task: 'Archive Pilot-03 with its results', owner: 'p3' },
      { task: 'Try motion-guided attention instead', owner: 'p2' },
    ],
    experiments: ['Pilot-03'],
  },
];

export interface Activity {
  id: string;
  who: string;
  text: string;
  date: string;
  link: string; // route
}

export const activity: Activity[] = [
  { id: 'a1', who: 'p1', text: 'Maya started Exp-08', date: '2026-11-17', link: '/experiments/Exp-08' },
  { id: 'a2', who: 'p2', text: 'Daniel started Exp-06', date: '2026-11-10', link: '/experiments/Exp-06' },
  {
    id: 'a3',
    who: 'p4',
    text: 'Lena changed Ablation-07: switched to linear warm-up',
    date: '2026-11-07',
    link: '/experiments/Ablation-07',
  },
  { id: 'a4', who: 'p4', text: 'Lena completed Exp-05', date: '2026-11-04', link: '/experiments/Exp-05' },
  {
    id: 'a5',
    who: 'p2',
    text: "Daniel's Exp-04 merged into the main model",
    date: '2026-10-29',
    link: '/experiments/Exp-04',
  },
];

/* ---------------------------------------------------------------- Ask AI */

export interface AISource {
  label: string;
  kind: 'experiment' | 'meeting' | 'timeline';
  to: string;
}

export interface AIScript {
  id: string;
  question: string;
  answer: string[]; // paragraphs
  sources: AISource[];
}

export const aiScripts: AIScript[] = [
  {
    id: 'q1',
    question: 'Why did we drop the temporal-consistency loss?',
    answer: [
      'It was dropped on Oct 14. Pilot-03 gave only a small flicker gain, doubled training time and blurred fast motion.',
    ],
    sources: [
      { label: 'Pilot-03', kind: 'experiment', to: '/experiments/Pilot-03' },
      { label: 'Oct 14 · Weekly sync', kind: 'meeting', to: '/meetings/m-oct14' },
    ],
  },
  {
    id: 'q2',
    question: 'What is the team working on this week?',
    answer: [
      'Daniel is running Exp-06, a higher-resolution decoder (512 px). Maya is running Exp-08, motion-guided attention v2.',
      'The next weekly sync is on Dec 1.',
    ],
    sources: [
      { label: 'Exp-06', kind: 'experiment', to: '/experiments/Exp-06' },
      { label: 'Exp-08', kind: 'experiment', to: '/experiments/Exp-08' },
      { label: 'Dec 1 · Weekly sync', kind: 'meeting', to: '/meetings/m-dec01' },
    ],
  },
  {
    id: 'q3',
    question: 'Summarize the project for a new collaborator',
    answer: [
      'Goal: generate video with less frame-to-frame flicker. The main model is the baseline video diffusion model plus motion-guided attention, trained on 32-frame clips.',
      'Key decisions: Oct 14, dropped the temporal-consistency loss. Oct 28, merged motion-guided attention into the main model. Nov 10, capped each run at 4 A100s and 48 hours.',
      'Who to ask: Maya for direction and compute, Daniel for attention and the decoder, Arjun for datasets, Lena for the training setup.',
    ],
    sources: [
      { label: 'Timeline', kind: 'timeline', to: '/timeline' },
      { label: 'Oct 14 · Weekly sync', kind: 'meeting', to: '/meetings/m-oct14' },
      { label: 'Oct 28 · Weekly sync', kind: 'meeting', to: '/meetings/m-oct28' },
      { label: 'Nov 10 · Compute budget', kind: 'meeting', to: '/meetings/m-nov10' },
    ],
  },
];

/* ------------------------------------------------------- Form presets */

/** Example reasons for the Record decision form. */
export const decisionPresets: Record<DecisionKind, string> = {
  kept: 'The result holds, so it stays in the main setup.',
  merged: 'Merged into the main model.',
  changed: 'Changed the setup based on what this run showed.',
  dropped: 'No clear gain over the parent, and it costs more to train.',
};

/** Click-fill values: every participant enters the same text. */
export const presets = {
  experimentName: 'Follow-up experiment',
  experimentMotivation: 'Check whether the earlier result holds on a different dataset.',
  experimentTags: 'follow-up',
  meetingTitle: 'Kickoff with new collaborator',
  meetingPurpose: 'Walk the new collaborator through the timeline, open experiments and key decisions.',
  meetingDateTime: 'Tue, Dec 8 · 10:00 AM',
  meetingDate: '2026-12-08',
  meetingTime: '10:00 AM',
  meetingLocation: 'Lab meeting room',
  datasetName: 'Kinetics-700 subset',
  datasetLocation: '/data/kinetics700_20k',
  datasetDescription: '20k action clips with fast camera motion',
  datasetSize: '160 GB',
};
