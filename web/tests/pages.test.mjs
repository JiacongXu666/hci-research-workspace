import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const published = path.resolve(root, '../docs');
const prefix = '/hci-research-workspace/';
const fixture = JSON.parse(fs.readFileSync(path.join(published, 'demo/state.json'), 'utf8'));

function client(storage = new Map()) {
  class ApiError extends Error {}
  const exports = {};
  const source = fs.readFileSync(path.join(root, 'src/demo.ts'), 'utf8').replace(/import\.meta\.env\.BASE_URL/g, JSON.stringify(prefix));
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const timeExports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'src/lib/time.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: timeExports, Date });
  vm.runInNewContext(compiled, {
    exports, URL, Date, structuredClone, crypto: webcrypto, Event,
    window: new EventTarget(),
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    require: (id) => {
      if (id === './api') return { ApiError };
      if (id === './lib/time') return timeExports;
      throw new Error(`Unexpected module ${id}`);
    },
    fetch: async (url) => {
      assert.ok(url.startsWith(prefix));
      const file = path.join(published, url.slice(prefix.length));
      return { ok: fs.existsSync(file), json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
    },
  });
  return { request: exports.demoRequest, storage };
}

test('published samples contain no credentials and curves match the sample summaries', async () => {
  assert.equal('apiKeys' in fixture, false);
  assert.doesNotMatch(JSON.stringify(fixture), /rw_[a-f0-9]{24,}/);
  const { request } = client();
  const { series } = await request('GET', '/projects/flickerfree/experiments/Exp-08/metrics');
  const sample = fixture.projects[0].experiments.find((e) => e.id === 'Exp-08');
  assert.ok(Object.keys(series).length >= 3);
  for (const [key, points] of Object.entries(series)) assert.equal(points.at(-1)[1], sample.run.summary[key]);
  const { key, member } = await request('GET', '/keys/me');
  assert.match(key, /^rw_demo_/);
  assert.equal(member.id, fixture.signedIn);
});

test('project, dataset and experiment edits survive a fresh browser client', async () => {
  const { request, storage } = client();
  const { project } = await request('POST', '/projects', { name: 'Browser study', members: [] });
  const route = `/projects/${project.id}`;
  await assert.rejects(request('POST', '/projects', { name: 'Browser study' }), /already exists/);
  const { dataset } = await request('POST', `${route}/datasets`, { name: 'Study data' });
  await assert.rejects(request('POST', `${route}/datasets`, { name: 'Study data' }), /already has a dataset/);
  await assert.rejects(request('POST', `${route}/experiments`, { name: 'Missing context' }), /motivation/);
  const { experiment } = await request('POST', `${route}/experiments`, { name: 'Baseline', motivation: 'Establish a reference.', datasets: [dataset.id] });
  const expRoute = `${route}/experiments/${experiment.id}`;
  await assert.rejects(request('PATCH', expRoute, { decision: { kind: 'kept', text: '' } }), /short reason/);
  await request('PATCH', expRoute, { decision: { kind: 'kept', text: 'The reference result holds.' } });
  const restored = await client(storage).request('GET', '/state');
  const saved = restored.projects.find((p) => p.id === project.id).experiments[0];
  assert.equal(saved.status, 'completed');
  assert.equal(saved.decision.text, 'The reference result holds.');
  assert.deepEqual(saved.datasets, [dataset.id]);
});

test('meeting edits preserve action ownership and completion', async () => {
  const { request } = client();
  const { project } = await request('POST', '/projects', { name: 'Meeting study' });
  const route = `/projects/${project.id}`;
  const { today, signedIn } = await request('GET', '/state');
  await assert.rejects(request('POST', `${route}/meetings`, { title: 'Past', date: '2000-01-01', time: '10:00 AM', attendees: [signedIn] }), /later date/);
  const { meeting } = await request('POST', `${route}/meetings`, { title: 'Review', date: today, time: '10:00 AM', attendees: [signedIn] });
  await request('PATCH', `${route}/meetings/${meeting.id}`, { notes: ['Discussed the result.'], decisions: ['Keep the reference.'], actions: [{ task: 'Write up results', owner: signedIn, done: true }] });
  const saved = (await request('GET', '/state')).projects.find((p) => p.id === project.id).meetings[0];
  assert.equal(saved.actions[0].owner, signedIn);
  assert.equal(saved.actions[0].done, true);
  assert.equal(saved.decisions[0], 'Keep the reference.');
});

test('archiving prevents writes, deletion requires confirmation, and reset restores samples', async () => {
  const { request } = client();
  await assert.rejects(request('PATCH', '/projects/flickerfree', { status: 'archived' }), /project lead/);
  const { project } = await request('POST', '/projects', { name: 'Disposable study' });
  const route = `/projects/${project.id}`;
  await assert.rejects(request('DELETE', `${route}?confirm=Disposable%20study`), /Archive/);
  await request('PATCH', route, { status: 'archived' });
  await assert.rejects(request('POST', `${route}/datasets`, { name: 'Blocked data' }), /archived/);
  await assert.rejects(request('PATCH', route, { name: 'Blocked rename' }), /Unarchive/);
  await assert.rejects(request('DELETE', `${route}?confirm=wrong`), /project name/);
  await request('DELETE', `${route}?confirm=Disposable%20study`);
  assert.equal((await request('GET', '/state')).projects.length, fixture.projects.length);
  await request('POST', '/projects', { name: 'Reset me' });
  await request('POST', '/reset');
  assert.equal((await request('GET', '/state')).projects.length, fixture.projects.length);
});
