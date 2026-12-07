/**
 * Builds the initial database for Version C from seed.json (the brief's
 * sample project content) and writes synthetic-but-consistent training
 * metrics for every seeded experiment, so charts match each experiment's
 * written results (e.g. Ablation-07's loss spikes after step 40k).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const pristine = JSON.parse(fs.readFileSync(new URL('./seed.json', import.meta.url), 'utf8'));

/* Deterministic PRNG so every reset produces identical charts. */
function rng(key) {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * total: planned steps; done: steps logged so far.
 * fvd / flicker / loss: [start, value at `total`]; null = not measured.
 */
const PROFILES = {
  'Baseline-01': { total: 50000, done: 50000, fvd: [620, 412], flicker: [10.5, 8.4], loss: [0.92, 0.118], lr: 'warmup', sps: 0.62, commit: 'a1c9e02', cfg: { frames: 16, resolution: 256, attention: 'standard' } },
  'Pilot-02': { total: 20000, done: 20000, fvd: [560, 408], flicker: [10.1, 8.3], loss: [0.9, 0.131], lr: 'warmup', sps: 0.71, commit: '5e7b1d4', cfg: { frames: 16, resolution: 256, attention: 'standard', interp_head: true } },
  'Pilot-03': { total: 20000, done: 20000, fvd: [575, 405], flicker: [9.6, 7.9], loss: [0.95, 0.142], lr: 'warmup', sps: 1.26, commit: '9f20c6a', cfg: { frames: 16, resolution: 256, attention: 'standard', temporal_loss_weight: 0.1 } },
  'Exp-04': { total: 50000, done: 50000, fvd: [590, 371], flicker: [9.8, 6.1], loss: [0.9, 0.104], lr: 'warmup', sps: 0.66, commit: 'c41d8e7', cfg: { frames: 16, resolution: 256, attention: 'motion-guided' } },
  'Exp-05': { total: 40000, done: 40000, fvd: [540, 362], flicker: [9.0, 5.6], loss: [0.85, 0.099], lr: 'warmup', sps: 0.86, commit: '27aa913', cfg: { frames: 32, resolution: 256, attention: 'motion-guided' } },
  'Ablation-07': { total: 60000, done: 60000, fvd: [540, 383], flicker: [9.0, 5.9], loss: [0.85, 0.101], lr: 'cosine', spikesAfter: 40000, sps: 0.86, commit: 'e0b5f31', cfg: { frames: 32, resolution: 256, attention: 'motion-guided' } },
  'Exp-06': { total: 60000, done: 30000, fvd: [530, 340], flicker: null, loss: [0.86, 0.093], lr: 'warmup', sps: 1.48, commit: '8d3c0b2', cfg: { frames: 32, resolution: 512, attention: 'motion-guided' } },
  'Exp-08': { total: 60000, done: 12000, fvd: null, flicker: null, loss: [0.84, 0.09], lr: 'warmup', sps: 0.94, commit: 'f61e7a9', cfg: { frames: 32, resolution: 256, attention: 'motion-guided-v2' } },
};

const TRAIN_EVERY = 250;
const VAL_EVERY = 2500;
const BASE_LR = 1e-4;

function curve([start, end], step, total, k = 4) {
  // Exponential approach that lands on `end` at `total`.
  const f = (1 - Math.exp((-k * step) / total)) / (1 - Math.exp(-k));
  return start + (end - start) * f;
}

function learningRate(kind, step, total) {
  const warm = 1000;
  if (step < warm) return (BASE_LR * step) / warm;
  if (kind === 'cosine') return BASE_LR * 0.5 * (1 + Math.cos((Math.PI * (step - warm)) / (total - warm)));
  return BASE_LR;
}

function dateMs(iso) {
  return Date.parse(`${iso}T09:00:00Z`);
}

export function seedMetrics(exp, today) {
  const p = PROFILES[exp.id];
  if (!p) return [];
  const r = rng(exp.id);
  const noise = (amp) => 1 + (r() * 2 - 1) * amp;
  const t0 = dateMs(exp.start);
  const t1 = dateMs(exp.end ?? today);
  const points = [];
  let spike = 0;
  for (let step = TRAIN_EVERY; step <= p.done; step += TRAIN_EVERY) {
    const t = Math.round(t0 + ((t1 - t0) * step) / p.done);
    let loss = curve(p.loss, step, p.total, 5) * noise(0.045);
    if (p.spikesAfter && step > p.spikesAfter) {
      if (r() < 0.06) spike = 0.25 + r() * 0.35;
      loss += spike;
      spike *= 0.55;
    }
    points.push({
      step,
      t,
      values: {
        'train/loss': +loss.toFixed(4),
        'train/lr': +learningRate(p.lr, step, p.total).toExponential(3),
        'perf/sec_per_step': +(p.sps * noise(0.05)).toFixed(3),
      },
    });
    if (step % VAL_EVERY === 0 && (p.fvd || p.flicker)) {
      const values = {};
      if (p.fvd) {
        let fvd = curve(p.fvd, step, p.total, 3.5) * noise(0.012);
        if (p.spikesAfter && step > p.spikesAfter) fvd += (step - p.spikesAfter) / 1000;
        if (step === p.total) fvd = p.fvd[1];
        values['val/fvd'] = +fvd.toFixed(1);
      }
      if (p.flicker) {
        const fl = step === p.total ? p.flicker[1] : curve(p.flicker, step, p.total, 3.5) * noise(0.02);
        values['val/flicker'] = +fl.toFixed(2);
      }
      points.push({ step, t, values });
    }
  }
  return points;
}

function runInfo(exp, points) {
  const p = PROFILES[exp.id];
  if (!p) return null;
  const keys = [...new Set(points.flatMap((pt) => Object.keys(pt.values)))];
  const summary = {};
  for (const pt of points) Object.assign(summary, pt.values);
  return {
    status: exp.status === 'ongoing' ? 'running' : 'finished',
    source: 'code',
    lastStep: p.done,
    totalSteps: p.total,
    metricKeys: keys.sort(),
    summary,
    config: {
      lr: BASE_LR,
      lr_schedule: p.lr === 'cosine' ? 'cosine' : exp.start >= '2026-11-07' ? 'linear warm-up + constant' : 'warm-up + constant',
      batch_size: 32,
      gpus: 4,
      ...p.cfg,
      dataset: exp.datasets.join('+'),
    },
    git: { commit: p.commit, branch: 'main', dirty: false },
    command: `python train.py --config configs/${exp.id.toLowerCase()}.yaml`,
    host: 'gpu-node-03',
    python: '3.11.8',
    startedAt: dateMs(exp.start),
    heartbeat: null, // seeded runs are not live
    finishedAt: exp.end ? dateMs(exp.end) : null,
  };
}

/** Lab roles for people who are not on FlickerFree yet (invite / new-project pickers). */
const LAB_ROLES = { p5: 'PhD student', p6: "Master's student", p7: 'Postdoc', p8: 'Undergraduate researcher' };

/** FlickerFree's timeline shape is spelled out in the brief; other projects are laid out automatically. */
const FLICKERFREE_TIMELINE = {
  main: ['Baseline-01', 'Exp-04', 'Exp-05', 'Exp-06', 'Exp-08'],
  branches: {
    'Pilot-02': { lane: -1, dropped: true },
    'Pilot-03': { lane: -2, dropped: true },
    'Ablation-07': { lane: 1, mergeInto: 'Exp-06' },
  },
  labels: {
    'Baseline-01': 'below',
    'Exp-04': 'below',
    'Exp-05': 'above',
    'Exp-06': 'above',
    'Exp-08': 'below',
    'Ablation-07': 'below',
    'Pilot-02': 'right',
    'Pilot-03': 'right',
  },
};

export const memberFrom = (person, extra = {}) => ({ ...person, assigned: [], invited: false, ...extra });

/**
 * Version C: meeting action items can be ticked off. seed.json keeps the
 * brief's wording; these are the items that later events in the brief show
 * were already done (Exp-08 was started, Exp-04 was merged, …).
 */
const DONE_ACTIONS = {
  'm-nov17': ['Start Exp-08'],
  'm-oct28': ['Merge Exp-04 into the main model', 'Set up a 32-frame data loader'],
  'm-oct14': ['Archive Pilot-03 with its results', 'Try motion-guided attention instead'],
};

/** Adds `done` to every action item that does not have it yet. */
export function withActionState(meeting) {
  return {
    ...meeting,
    actions: (meeting.actions ?? []).map((a) =>
      typeof a.done === 'boolean' ? a : { ...a, done: (DONE_ACTIONS[meeting.id] ?? []).includes(a.task) },
    ),
  };
}

export function buildDatabase(dataDir) {
  // Deep copy: the live database mutates its arrays (activity, meetings…),
  // and a reset must start again from the pristine sample content.
  const seed = structuredClone(pristine);
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dataDir, 'metrics', 'flickerfree'), { recursive: true });

  const experiments = seed.experiments.map((exp) => {
    const points = seedMetrics(exp, seed.today);
    if (points.length) {
      fs.writeFileSync(
        path.join(dataDir, 'metrics', 'flickerfree', `${exp.id}.jsonl`),
        points.map((pt) => JSON.stringify(pt)).join('\n') + '\n',
      );
    }
    return { ...exp, source: 'code', run: runInfo(exp, points) };
  });

  // The lab directory: everyone who could be on a project.
  const people = [...seed.people, ...seed.candidates.map((c) => ({ ...c, role: LAB_ROLES[c.id] ?? '' }))];
  const byId = (id) => people.find((p) => p.id === id);

  const apiKeys = {};
  for (const person of people) apiKeys[`rw_${crypto.randomBytes(16).toString('hex')}`] = person.id;

  const [motionBench, captionToClip] = seed.otherProjects;
  const projects = [
    {
      id: 'flickerfree',
      name: seed.project.name,
      tagline: seed.project.tagline,
      goal: seed.project.goal,
      status: 'ongoing',
      lead: seed.projectLead,
      createdAt: '2026-09-18',
      timeline: FLICKERFREE_TIMELINE,
      experiments,
      datasets: seed.datasets,
      meetings: seed.meetings.map(withActionState),
      activity: seed.activity,
      members: seed.people.map((p) => memberFrom(p)),
    },
    {
      id: motionBench.id,
      name: motionBench.name,
      tagline: motionBench.tagline,
      goal: 'Build a benchmark that scores motion quality in generated video.',
      status: 'ongoing',
      lead: 'p4',
      createdAt: '2026-11-12',
      timeline: null,
      experiments: [],
      datasets: [],
      meetings: [],
      activity: [{ id: 'mb-1', who: 'p4', text: 'Lena created the project', date: '2026-11-12', link: '/' }],
      members: ['p4', 'p3', 'p2'].map((id) => memberFrom({ ...byId(id), joined: '2026-11-12' })),
    },
    {
      id: captionToClip.id,
      name: captionToClip.name,
      tagline: captionToClip.tagline,
      goal: 'Retrieve short clips that match a text caption.',
      status: 'archived',
      lead: 'p1',
      createdAt: '2026-06-02',
      timeline: null,
      experiments: [],
      datasets: [],
      meetings: [],
      activity: [{ id: 'cc-1', who: 'p1', text: 'Maya archived the project', date: '2026-08-30', link: '/' }],
      members: ['p1', 'p2'].map((id) => memberFrom({ ...byId(id), joined: '2026-06-02' })),
    },
  ];

  const db = { version: 2, today: seed.today, signedIn: seed.signedIn, people, projects, apiKeys };
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify(db, null, 2));
  return db;
}
