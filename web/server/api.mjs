/**
 * Research Workspace API (Version C, multi-project).
 *
 * A dependency-free HTTP handler that stores the lab's projects in a JSON
 * file plus one append-only JSONL file of metrics per experiment. It is
 * mounted into the Vite dev server under /api (see vite.config.ts) and can
 * also run standalone (server/index.mjs).
 *
 * Two kinds of clients:
 *   - the web app (signed in as the brief's user, no key needed locally)
 *   - the Python SDK, which authenticates with `Authorization: Bearer <key>`
 *
 * Every project-scoped route accepts the project's id or its name, so the SDK
 * can say rw.init("FlickerFree") and the web app can say /projects/flickerfree.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildDatabase, memberFrom, withActionState } from './seed.mjs';

const MAX_POINTS_PER_KEY = 1500;
const DECISION_LABEL = { kept: 'Kept', merged: 'Merged', changed: 'Changed', dropped: 'Dropped' };

class ApiError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const slugify = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function createApi({ dataDir }) {
  const dbFile = path.join(dataDir, 'db.json');
  const metricsRoot = path.join(dataDir, 'metrics');
  const currentDate = () => {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: process.env.RW_TIMEZONE ?? 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const get = (type) => parts.find((p) => p.type === type).value;
    return get('year') + '-' + get('month') + '-' + get('day');
  };
  let db = load();

  function load() {
    if (!fs.existsSync(dbFile)) return buildDatabase(dataDir);
    const old = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    if (old.version === 2) {
      // Action items gained a `done` flag; fill it in without a reset.
      for (const p of old.projects) p.meetings = p.meetings.map(withActionState);
      return old;
    }
    // Older single-project data: rebuild, but keep existing API keys working.
    const fresh = buildDatabase(dataDir);
    fresh.apiKeys = { ...fresh.apiKeys, ...(old.apiKeys ?? {}) };
    fs.writeFileSync(dbFile, JSON.stringify(fresh, null, 2));
    return fresh;
  }

  /* ------------------------------------------------------------ store */

  // Record changes (a project, an experiment, a decision) are written at once,
  // so nothing is lost if the server stops right after. Only the per-batch
  // metric bookkeeping (latest step, heartbeat) is debounced; the metric
  // points themselves are appended to their JSONL file immediately.
  let saveTimer = null;
  let dirty = false;
  function flush() {
    clearTimeout(saveTimer);
    if (!dirty) return;
    const tmp = `${dbFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, dbFile);
    dirty = false;
  }
  function save() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 100);
  }
  function saveNow() {
    dirty = true;
    flush();
  }
  process.once('exit', flush);

  const clients = new Set();
  function broadcast(event, data = {}) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) res.write(msg);
  }
  function changed(data = {}) {
    saveNow();
    broadcast('state', data);
  }

  const person = (id) => db.people.find((p) => p.id === id);
  const firstName = (id) => person(id)?.name.split(' ')[0] ?? 'Someone';

  function addActivity(project, who, text, link) {
    project.activity.unshift({ id: `a-${Date.now()}-${Math.round(Math.random() * 1e6)}`, who, text, date: currentDate(), link });
  }

  /* ------------------------------------------------- lookup & suggest */

  function editDistance(a, b) {
    a = a.toLowerCase();
    b = b.toLowerCase();
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/0+(\d)/g, '$1');
  function suggest(input, candidates) {
    const n = norm(input);
    const exact = candidates.find((c) => norm(c) === n);
    if (exact) return exact;
    const scored = candidates
      .map((c) => ({ c, d: Math.min(editDistance(input, c), n && norm(c).includes(n) ? 1 : 99) }))
      .sort((x, y) => x.d - y.d);
    return scored[0] && scored[0].d <= Math.max(2, Math.floor(input.length / 3)) ? scored[0].c : null;
  }

  function findProject(ref) {
    const s = String(ref ?? '').trim().toLowerCase();
    if (!s) return undefined;
    return db.projects.find((p) => p.id === s || p.name.toLowerCase() === s || p.id === slugify(s));
  }

  function requireProject(ref) {
    const project = findProject(ref);
    if (project) return project;
    const hint = suggest(String(ref), db.projects.map((p) => p.name));
    throw new ApiError(
      404,
      `Unknown project "${ref}".` +
        (hint ? ` Did you mean "${hint}"?` : ` Projects: ${db.projects.map((p) => p.name).join(', ')}.`) +
        ` To start a new one, run \`rw project create "${ref}"\` or pass create_project=True.`,
      { field: 'project', suggestion: hint },
    );
  }

  function requireMember(project, who) {
    if (project.members.some((m) => m.id === who)) return;
    throw new ApiError(
      403,
      `You are not a member of ${project.name}. Ask ${person(project.lead)?.name ?? 'the project lead'} to invite you.`,
    );
  }

  /**
   * Archived projects are read-only: nothing new can start and nothing is
   * edited. Runs already training when the project was archived may still
   * log and finish, so a long job is never cut off by someone else's click.
   */
  function requireActive(project) {
    if (project.status !== 'archived') return;
    throw new ApiError(
      409,
      `${project.name} is archived. Unarchive it in the web app (Project settings) to log new runs or make changes.`,
      { archived: true },
    );
  }

  function requireLead(project, who, action) {
    if (project.lead === who) return;
    throw new ApiError(403, `Only ${person(project.lead)?.name ?? 'the project lead'} (lead) can ${action} ${project.name}.`);
  }

  const findExp = (project, id) => project.experiments.find((e) => e.id.toLowerCase() === String(id).toLowerCase());
  function requireExp(project, id) {
    const exp = findExp(project, id);
    if (exp) return exp;
    const hint = suggest(String(id), project.experiments.map((e) => e.id));
    throw new ApiError(404, `Unknown experiment "${id}" in ${project.name}.` + (hint ? ` Did you mean "${hint}"?` : ''));
  }

  const resolveDataset = (project, ref) => {
    const s = String(ref).toLowerCase();
    return project.datasets.find((d) => d.id.toLowerCase() === s || d.name.toLowerCase() === s);
  };

  const metricsFile = (project, expId) => path.join(metricsRoot, project.id, `${expId}.jsonl`);
  function readMetrics(project, expId) {
    const file = metricsFile(project, expId);
    if (!fs.existsSync(file)) return [];
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }

  /* ------------------------------------------------------- projects */

  function createProject(body, who, source) {
    const name = String(body.name ?? '').trim();
    if (!name) throw new ApiError(400, 'Give the project a name.', { field: 'name' });
    if (name.length > 60) throw new ApiError(400, 'Keep the project name under 60 characters.', { field: 'name' });
    const id = slugify(name);
    if (!id) throw new ApiError(400, 'Use letters or numbers in the project name.', { field: 'name' });
    const existing = findProject(name) ?? db.projects.find((p) => p.id === id);
    if (existing)
      throw new ApiError(409, `A project called "${existing.name}" already exists.`, { field: 'name', project: existing.id });
    const lead = person(who);
    if (!lead) throw new ApiError(400, 'Unknown project lead.');
    const goal = String(body.goal ?? '').trim();
    const project = {
      id,
      name,
      tagline: goal || 'No goal written yet.',
      goal,
      status: 'ongoing',
      lead: who,
      createdAt: currentDate(),
      timeline: null,
      experiments: [],
      datasets: [],
      meetings: [],
      activity: [],
      members: [memberFrom(lead, { joined: currentDate(), projectRole: 'Lead' })],
      createdInSession: true,
    };
    for (const pid of body.members ?? []) {
      const p = person(pid);
      if (p && pid !== who)
        project.members.push(memberFrom(p, { joined: currentDate(), invited: true, projectRole: 'Contributor' }));
    }
    addActivity(project, who, `${firstName(who)} created the project${source === 'code' ? ' from code' : ''}`, '/');
    db.projects.push(project);
    fs.mkdirSync(path.join(metricsRoot, id), { recursive: true });
    changed({ projectCreated: id });
    return project;
  }

  /* ---------------------------------------------------- experiments */

  function validateNewExperiment(project, body) {
    const name = String(body.name ?? '').trim();
    if (!name) throw new ApiError(400, 'Give the experiment a name, e.g. rw.init(project, name="Follow-up experiment").');

    let follows = null;
    if (body.follows) {
      const parent = findExp(project, body.follows);
      if (!parent) {
        const ids = project.experiments.map((e) => e.id);
        const hint = suggest(String(body.follows), ids);
        throw new ApiError(
          400,
          `Unknown parent experiment "${body.follows}" in ${project.name}.` +
            (hint ? ` Did you mean "${hint}"?` : ids.length ? ` Known experiments: ${ids.join(', ')}.` : ' This project has no experiments yet.'),
          { field: 'follows', suggestion: hint },
        );
      }
      follows = parent.id;
    }

    const datasets = [];
    for (const ref of body.datasets ?? []) {
      const d = resolveDataset(project, ref);
      if (!d) {
        const hint = suggest(String(ref), project.datasets.flatMap((x) => [x.name, x.id]));
        const hintName = hint ? (resolveDataset(project, hint)?.name ?? hint) : null;
        const known = project.datasets.map((x) => x.name);
        throw new ApiError(
          400,
          `Unknown dataset "${ref}" in ${project.name}.` +
            (hintName ? ` Did you mean "${hintName}"?` : '') +
            (known.length ? ` Known datasets: ${known.join(', ')}.` : ' This project has no datasets yet.') +
            ' Register a new one with rw.register_dataset(...).',
          { field: 'datasets', suggestion: hintName },
        );
      }
      if (!datasets.includes(d.id)) datasets.push(d.id);
    }

    const warnings = [];
    const motivation = String(body.motivation ?? '').trim();
    if (!motivation) warnings.push('No motivation given. Others will not know why this experiment was run.');
    if (!follows && project.experiments.length)
      warnings.push('No parent experiment (follows=...). It will start a new branch on the timeline.');
    if (!datasets.length) warnings.push('No datasets linked.');

    const tags = (Array.isArray(body.tags) ? body.tags : String(body.tags ?? '').split(','))
      .map((t) => String(t).trim())
      .filter(Boolean);

    return { name, follows, datasets, motivation, tags, warnings };
  }

  function nextExperimentId(project) {
    const nums = project.experiments.map((e) => Number(e.id.match(/(\d+)$/)?.[1] ?? 0));
    return `Exp-${String(Math.max(0, ...nums) + 1).padStart(2, '0')}`;
  }

  function createExperiment(project, body, owner, source) {
    const v = validateNewExperiment(project, body);
    const id = nextExperimentId(project);
    const exp = {
      id,
      name: v.name,
      status: 'ongoing',
      owner,
      start: currentDate(),
      end: null,
      datasets: v.datasets,
      follows: v.follows,
      motivation: v.motivation,
      results: source === 'code' ? 'Running. No results yet.' : 'Just started. No results yet.',
      decision: null,
      tags: v.tags,
      meetings: [],
      source,
      createdInSession: true,
      run:
        source === 'code'
          ? {
              status: 'running',
              source: 'code',
              lastStep: 0,
              totalSteps: Number(body.total_steps) || null,
              metricKeys: [],
              summary: {},
              config: body.config ?? {},
              git: body.git ?? null,
              command: body.command ?? null,
              host: body.host ?? null,
              python: body.python ?? null,
              startedAt: Date.now(),
              heartbeat: Date.now(),
              finishedAt: null,
            }
          : null,
    };
    project.experiments.unshift(exp);
    addActivity(
      project,
      owner,
      `${firstName(owner)} ${source === 'code' ? 'started' : 'created'} ${id}${source === 'code' ? ' from code' : ''}`,
      `/experiments/${id}`,
    );
    changed({ project: project.id, created: id });
    return { experiment: exp, project: { id: project.id, name: project.name }, warnings: v.warnings };
  }

  /**
   * Status rule: finishing a training run never changes the experiment's
   * status. Only recording a decision does: dropped → Archived,
   * kept / merged / changed → Completed.
   */
  function applyDecision(project, exp, decision, who) {
    const kind = String(decision?.kind ?? '').toLowerCase();
    if (!DECISION_LABEL[kind])
      throw new ApiError(400, 'decision kind must be one of: kept, merged, changed, dropped.', { field: 'decision' });
    let text = String(decision?.text ?? '').trim();
    if (!text) throw new ApiError(400, 'Write why: the decision needs a short reason.', { field: 'decision' });
    const body = text.replace(/^(kept|merged|changed|dropped)\b[^:]*:\s*/i, '');
    // "Dropped: no clear gain…" — lowercase a normal first word, keep acronyms (FVD).
    if (body === text)
      text = `${DECISION_LABEL[kind]}: ${/^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text}`;
    const firstSentence = body.split(/(?<=\.)\s/)[0];
    const headline =
      String(decision.headline ?? '').trim() || (firstSentence.length > 90 ? `${firstSentence.slice(0, 88)}…` : firstSentence);
    exp.decision = { date: currentDate(), kind, headline: headline.charAt(0).toUpperCase() + headline.slice(1), text };
    exp.status = kind === 'dropped' ? 'archived' : 'completed';
    exp.end = exp.end ?? currentDate();
    addActivity(project, who, `${firstName(who)} recorded a decision on ${exp.id}: ${DECISION_LABEL[kind].toLowerCase()}`, `/experiments/${exp.id}`);
  }

  /* -------------------------------------------------------- handlers */

  function authed(req) {
    const header = req.headers.authorization ?? '';
    const key = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!key) return null;
    const who = db.apiKeys[key];
    if (!who) throw new ApiError(401, 'Invalid API key. Copy your key from "API key & SDK" in the web app, then run `rw login`.');
    return who;
  }

  function requireAuth(req) {
    const who = authed(req);
    if (!who) throw new ApiError(401, 'Missing API key. Run `rw login` or set RW_API_KEY.');
    return who;
  }

  function publicState() {
    const { apiKeys, ...rest } = db;
    return { ...rest, today: currentDate() };
  }

  const P = '/projects/([^/]+)'; // project id or name
  const E = `${P}/experiments/([^/]+)`;
  const route = (method, pattern, fn) => [method, new RegExp(`^${pattern}$`), fn];

  const routes = [
    route('GET', '/state', () => publicState()),

    route('GET', '/events', (req, res) => {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write('retry: 2000\n\n');
      clients.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => {
        clearInterval(ping);
        clients.delete(res);
      });
      return undefined; // keep the connection open
    }),

    // The web app is "signed in" as the brief's user; it shows that user's key.
    route('GET', '/keys/me', () => {
      const key = Object.entries(db.apiKeys).find(([, who]) => who === db.signedIn)?.[0];
      return { key, member: person(db.signedIn) };
    }),

    route('GET', '/whoami', (req) => {
      const who = requireAuth(req);
      const projects = db.projects.filter((p) => p.members.some((m) => m.id === who)).map((p) => p.name);
      return { member: person(who), projects };
    }),

    route('GET', '/projects', () =>
      db.projects.map((p) => ({ id: p.id, name: p.name, status: p.status, experiments: p.experiments.length })),
    ),

    route('POST', '/projects', (req, _res, body) => {
      const who = authed(req) ?? db.signedIn;
      const project = createProject(body, who, authed(req) ? 'code' : 'ui');
      return { project: { id: project.id, name: project.name } };
    }),

    route('PATCH', P, (req, _res, body, [pref]) => {
      const who = authed(req) ?? db.signedIn;
      const project = requireProject(pref);
      const statusChange = body.status !== undefined && body.status !== project.status;
      if (statusChange) {
        if (!['ongoing', 'archived'].includes(body.status)) throw new ApiError(400, 'status must be "ongoing" or "archived".');
        requireLead(project, who, body.status === 'archived' ? 'archive' : 'unarchive');
      }
      if (body.name !== undefined || body.goal !== undefined) {
        requireLead(project, who, 'edit');
        requireActive(project);
      }
      if (body.name !== undefined) {
        const name = String(body.name).trim();
        if (!name) throw new ApiError(400, 'Give the project a name.', { field: 'name' });
        const clash = db.projects.find((p) => p !== project && (p.name.toLowerCase() === name.toLowerCase() || p.id === slugify(name)));
        if (clash) throw new ApiError(409, `A project called "${clash.name}" already exists.`, { field: 'name' });
        if (name !== project.name) {
          addActivity(project, who, `${firstName(who)} renamed the project from ${project.name}`, '/');
          project.name = name; // the id (and every URL) stays the same
        }
      }
      if (body.goal !== undefined) {
        project.goal = String(body.goal).trim();
        project.tagline = project.goal || 'No goal written yet.';
      }
      if (statusChange) {
        project.status = body.status;
        project.archivedAt = body.status === 'archived' ? currentDate() : null;
        addActivity(project, who, `${firstName(who)} ${body.status === 'archived' ? 'archived' : 'unarchived'} the project`, '/');
      }
      changed({ project: project.id });
      return { project: { id: project.id, name: project.name, status: project.status } };
    }),

    route('DELETE', P, (req, _res, _body, [pref], url) => {
      const who = authed(req) ?? db.signedIn;
      const project = requireProject(pref);
      requireLead(project, who, 'delete');
      if (project.status !== 'archived')
        throw new ApiError(409, `Archive ${project.name} before deleting it. Archiving is reversible; deleting is not.`);
      if (url.searchParams.get('confirm') !== project.name)
        throw new ApiError(400, `Type the project name, "${project.name}", to confirm.`, { field: 'confirm' });
      db.projects = db.projects.filter((p) => p !== project);
      fs.rmSync(path.join(metricsRoot, project.id), { recursive: true, force: true });
      changed({ projectDeleted: project.id });
      return { ok: true, deleted: { id: project.id, name: project.name } };
    }),

    route('POST', `${P}/experiments`, (req, _res, body, [pref]) => {
      const who = authed(req);
      if (who) {
        let project = findProject(pref);
        if (!project && body.create_project) project = createProject({ name: pref }, who, 'code');
        project ??= requireProject(pref);
        requireMember(project, who);
        requireActive(project);
        return createExperiment(project, body, who, 'code');
      }
      const project = requireProject(pref);
      requireActive(project);
      return createExperiment(project, body, body.owner ?? db.signedIn, 'ui');
    }),

    route('PATCH', E, (req, _res, body, [pref, id]) => {
      const who = authed(req) ?? db.signedIn;
      const project = requireProject(pref);
      requireActive(project);
      const exp = requireExp(project, id);
      for (const k of ['name', 'motivation', 'results', 'tags']) if (body[k] !== undefined) exp[k] = body[k];
      if (body.decision) applyDecision(project, exp, body.decision, who);
      changed({ project: project.id, updated: exp.id });
      return { experiment: exp };
    }),

    route('POST', `${E}/resume`, (req, _res, _body, [pref, id]) => {
      const who = requireAuth(req);
      const project = requireProject(pref);
      requireActive(project);
      const exp = requireExp(project, id);
      const me = project.members.find((m) => m.id === who);
      if (exp.owner !== who && !me?.assigned.includes(exp.id))
        throw new ApiError(403, `${exp.id} is conducted by ${person(exp.owner)?.name}. Ask them to add you before logging to it.`);
      exp.run = {
        ...(exp.run ?? { metricKeys: [], summary: {}, config: {}, lastStep: 0, source: 'code' }),
        status: 'running',
        heartbeat: Date.now(),
        finishedAt: null,
      };
      changed({ project: project.id, updated: exp.id });
      return { experiment: exp, project: { id: project.id, name: project.name } };
    }),

    route('POST', `${E}/metrics`, (req, _res, body, [pref, id]) => {
      requireAuth(req);
      const project = requireProject(pref);
      const exp = findExp(project, id);
      if (!exp?.run) throw new ApiError(404, `No run for "${id}". Call rw.init() first.`);
      const points = (body.points ?? []).filter((p) => p && typeof p.values === 'object');
      if (!points.length) return { ok: true, accepted: 0 };
      const keys = new Set(exp.run.metricKeys);
      const lines = [];
      for (const p of points) {
        const values = {};
        for (const [k, v] of Object.entries(p.values)) {
          const num = Number(v);
          if (Number.isFinite(num)) {
            values[k] = num;
            keys.add(k);
            exp.run.summary[k] = num;
          }
        }
        if (!Object.keys(values).length) continue;
        const step = Number.isFinite(Number(p.step)) ? Number(p.step) : exp.run.lastStep + 1;
        exp.run.lastStep = Math.max(exp.run.lastStep, step);
        lines.push(JSON.stringify({ step, t: Number(p.t) || Date.now(), values }));
      }
      if (lines.length) {
        fs.mkdirSync(path.join(metricsRoot, project.id), { recursive: true });
        fs.appendFileSync(metricsFile(project, exp.id), lines.join('\n') + '\n');
      }
      exp.run.metricKeys = [...keys].sort();
      exp.run.heartbeat = Date.now();
      if (exp.run.status !== 'running') exp.run.status = 'running';
      save();
      broadcast('metrics', { project: project.id, id: exp.id, step: exp.run.lastStep });
      return { ok: true, accepted: lines.length };
    }),

    route('POST', `${E}/finish`, (req, _res, body, [pref, id]) => {
      const who = requireAuth(req);
      const project = requireProject(pref);
      const exp = findExp(project, id);
      if (!exp?.run) throw new ApiError(404, `No run for "${id}".`);
      const crashed = body.status === 'crashed';
      exp.run.status = crashed ? 'crashed' : 'finished';
      exp.run.finishedAt = Date.now();
      exp.run.heartbeat = Date.now();
      if (body.summary && typeof body.summary === 'object') Object.assign(exp.run.summary, body.summary);
      if (body.results) exp.results = String(body.results);
      else if (!crashed && exp.results === 'Running. No results yet.') exp.results = 'Training finished. No results written yet.';
      addActivity(
        project,
        who,
        crashed
          ? `${firstName(who)}'s ${exp.id} crashed at step ${exp.run.lastStep.toLocaleString('en-US')}`
          : `${firstName(who)} finished training ${exp.id}`,
        `/experiments/${exp.id}`,
      );
      // The experiment stays Ongoing until someone records a decision.
      if (body.decision) applyDecision(project, exp, body.decision, who);
      changed({ project: project.id, updated: exp.id });
      return { experiment: exp };
    }),

    route('GET', `${E}/metrics`, (_req, _res, _body, [pref, id]) => {
      const project = requireProject(pref);
      const exp = requireExp(project, id);
      const points = readMetrics(project, exp.id);
      // Series per key, downsampled evenly so long runs stay light.
      const series = {};
      for (const p of points)
        for (const [k, v] of Object.entries(p.values)) (series[k] ??= []).push([p.step, v, p.t]);
      for (const k of Object.keys(series)) {
        const s = series[k].sort((a, b) => a[0] - b[0]);
        if (s.length > MAX_POINTS_PER_KEY) {
          const every = s.length / MAX_POINTS_PER_KEY;
          series[k] = Array.from({ length: MAX_POINTS_PER_KEY }, (_, i) => s[Math.floor(i * every)]).concat([s[s.length - 1]]);
        }
      }
      return { id: exp.id, series };
    }),

    route('POST', `${P}/datasets`, (req, _res, body, [pref]) => {
      // From code (API key) or from the web app (signed-in user).
      const fromCode = !!authed(req);
      const who = authed(req) ?? db.signedIn;
      const project = requireProject(pref);
      requireMember(project, who);
      requireActive(project);
      const name = String(body.name ?? '').trim();
      if (!name) throw new ApiError(400, 'Give the dataset a name.', { field: 'name' });
      if (name.length > 80) throw new ApiError(400, 'Keep the dataset name under 80 characters.', { field: 'name' });
      const id = slugify(name);
      if (!id) throw new ApiError(400, 'Use letters or numbers in the dataset name.', { field: 'name' });
      const existing = resolveDataset(project, name) ?? project.datasets.find((d) => d.id === id);
      if (existing) {
        // Code: idempotent, so a training script can register on every run.
        if (fromCode) return { dataset: existing, existed: true };
        // Web: a duplicate is almost always a mistake; say so on the field.
        throw new ApiError(409, `${project.name} already has a dataset called "${existing.name}".`, {
          field: 'name',
          dataset: existing.id,
        });
      }
      const dataset = {
        id,
        name,
        description: String(body.description ?? '').trim() || 'No description yet.',
        location: String(body.location ?? '').trim() || '—',
        addedBy: who,
        added: currentDate(),
        size: String(body.size ?? '').trim() || '—',
        createdInSession: true,
      };
      project.datasets.push(dataset);
      addActivity(project, who, `${firstName(who)} added dataset ${name}`, `/datasets/${dataset.id}`);
      changed({ project: project.id });
      return { dataset, existed: false };
    }),

    route('POST', `${P}/members/invite`, (_req, _res, body, [pref]) => {
      const project = requireProject(pref);
      requireActive(project);
      const cand = person(body.personId);
      if (!cand || project.members.some((m) => m.id === cand.id)) throw new ApiError(400, 'Choose who to invite.');
      const member = memberFrom(cand, {
        role: body.role,
        projectRole: body.role,
        invited: true,
        joined: currentDate(),
        assigned: body.experiments ?? [],
        focus: '',
      });
      project.members.push(member);
      addActivity(project, db.signedIn, `${firstName(db.signedIn)} invited ${cand.name} as ${String(body.role).toLowerCase()}`, `/team/${cand.id}`);
      changed({ project: project.id, invited: cand.id });
      return { member };
    }),

    route('POST', `${P}/meetings`, (_req, _res, body, [pref]) => {
      const project = requireProject(pref);
      requireActive(project);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date ?? '')))
        throw new ApiError(400, 'Pick a date.', { field: 'date' });
      if (body.date < currentDate()) throw new ApiError(400, 'Pick today or a later date.', { field: 'date' });
      if (!/^\d{1,2}:\d{2} (AM|PM)$/.test(String(body.time ?? '')))
        throw new ApiError(400, 'Pick a start time.', { field: 'time' });
      const meeting = {
        id: `m-new-${Date.now()}`,
        date: body.date,
        time: body.time,
        duration: Number(body.duration) > 0 ? Number(body.duration) : 60,
        title: body.title,
        attendees: body.attendees ?? [],
        location: body.location,
        purpose: body.purpose ?? '',
        agenda: [],
        notes: [],
        decisions: [],
        actions: [],
        experiments: body.experiments ?? [],
        createdInSession: true,
      };
      project.meetings.unshift(meeting);
      changed({ project: project.id, created: meeting.id });
      return { meeting };
    }),

    /**
     * Meeting notes (Version C). Any of agenda / notes / decisions / actions;
     * each list replaces the stored one. Decisions written here show up in
     * the Timeline's decision notes. Ticking an action item sends `actions`.
     */
    route('PATCH', `${P}/meetings/([^/]+)`, (req, _res, body, [pref, mid]) => {
      const who = authed(req) ?? db.signedIn;
      const project = requireProject(pref);
      requireActive(project);
      const meeting = project.meetings.find((m) => m.id === mid);
      if (!meeting) throw new ApiError(404, `Unknown meeting "${mid}" in ${project.name}.`);

      const lines = (v, field) => {
        if (!Array.isArray(v)) throw new ApiError(400, `${field} must be a list of lines.`, { field });
        return v.map((x) => String(x ?? '').trim()).filter(Boolean);
      };
      const before = JSON.stringify([meeting.agenda, meeting.notes, meeting.decisions, meeting.actions.map((a) => [a.task, a.owner])]);
      const wasDone = new Set(meeting.actions.filter((a) => a.done).map((a) => `${a.task}\u0000${a.owner}`));

      if (body.agenda !== undefined) meeting.agenda = lines(body.agenda, 'agenda');
      if (body.notes !== undefined) meeting.notes = lines(body.notes, 'notes');
      if (body.decisions !== undefined) meeting.decisions = lines(body.decisions, 'decisions');
      if (body.actions !== undefined) {
        if (!Array.isArray(body.actions)) throw new ApiError(400, 'actions must be a list.', { field: 'actions' });
        const actions = [];
        body.actions.forEach((a, i) => {
          const task = String(a?.task ?? '').trim();
          if (!task) return; // an empty row is just ignored
          const owner = String(a?.owner ?? '');
          if (!project.members.some((m) => m.id === owner))
            throw new ApiError(400, `Choose who owns "${task}".`, { field: `actions.${i}` });
          actions.push({ task, owner, done: !!a.done });
        });
        meeting.actions = actions;
      }

      const after = JSON.stringify([meeting.agenda, meeting.notes, meeting.decisions, meeting.actions.map((a) => [a.task, a.owner])]);
      if (before !== after) {
        const day = new Date(`${meeting.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
        addActivity(project, who, `${firstName(who)} updated the notes of ${meeting.title}, ${day}`, `/meetings/${meeting.id}`);
      } else {
        const ticked = meeting.actions.find((a) => a.done && !wasDone.has(`${a.task}\u0000${a.owner}`));
        if (ticked) addActivity(project, who, `${firstName(who)} finished "${ticked.task}"`, `/meetings/${meeting.id}`);
      }
      changed({ project: project.id, updated: meeting.id });
      return { meeting };
    }),

    // Facilitator restart between test sessions.
    route('POST', '/reset', () => {
      const keys = db.apiKeys; // keep keys so `rw login` stays valid
      db = buildDatabase(dataDir);
      db.apiKeys = keys;
      saveNow();
      broadcast('state', { reset: true });
      return { ok: true };
    }),
  ];

  function readBody(req) {
    return new Promise((resolve, reject) => {
      if (req.method === 'GET' || req.method === 'HEAD') return resolve({});
      let raw = '';
      req.on('data', (c) => {
        raw += c;
        if (raw.length > 20 * 1024 * 1024) reject(new ApiError(413, 'Request too large.'));
      });
      req.on('end', () => {
        if (!raw) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch {
          reject(new ApiError(400, 'Body must be JSON.'));
        }
      });
      req.on('error', reject);
    });
  }

  function send(res, status, payload) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
  }

  /** Connect-style handler. `req.url` is relative to the /api mount point. */
  return async function handle(req, res) {
    const url = new URL(req.url, 'http://local');
    const match = routes.find(([m, re]) => m === req.method && re.test(url.pathname));
    if (!match) return send(res, 404, { error: `No route ${req.method} /api${url.pathname}` });
    try {
      const body = await readBody(req);
      const params = url.pathname.match(match[1]).slice(1).map(decodeURIComponent);
      const out = await match[2](req, res, body, params, url);
      if (out !== undefined) send(res, 200, out);
    } catch (err) {
      if (err instanceof ApiError) send(res, err.status, { error: err.message, ...err.extra });
      else {
        console.error('[api]', err);
        send(res, 500, { error: 'Server error. See the dev server log.' });
      }
    }
  };
}
