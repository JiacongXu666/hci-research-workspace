import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const seed = JSON.parse(fs.readFileSync(path.resolve(root, '../docs/demo/state.json'), 'utf8'));
const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'src/lib/assistant.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports, crypto: webcrypto });
const answer = (question, context, previous) => exports.answerProjectQuestion(question, context, [], previous);
const context = () => {
  const project = structuredClone(seed.projects.find((item) => item.id === 'flickerfree'));
  return { ...project, project };
};

test('typed run questions and parent follow-ups use current records and source links', () => {
  const data = context();
  const run = data.experiments.find((item) => item.id === 'Exp-08');
  run.results = 'Updated results from the current browser workspace.';
  const reply = answer('How is exp8 doing?', data);
  assert.ok(reply.answer.some((line) => line.includes(run.results)));
  assert.ok(reply.answer.some((line) => line.includes(run.run.lastStep.toLocaleString('en-US'))));
  assert.deepEqual(Array.from(reply.sources, (source) => source.to), ['/experiments/Exp-08']);
  const followUp = answer('Compare it with its parent', data, reply);
  assert.deepEqual(Array.from(followUp.sources, (source) => source.to), ['/experiments/Exp-08', `/experiments/${run.follows}`]);
  assert.ok(followUp.answer.some((line) => line.includes('different stages')));
});

test('a new named experiment takes precedence over the previous conversation subject', () => {
  const data = context();
  const previous = answer('Show Exp-08', data);
  const target = data.experiments.find((item) => item.id === 'Pilot-03');
  const reply = answer(`Why did we drop ${target.name}?`, data, previous);
  assert.deepEqual(Array.from(reply.sources, (source) => source.to), [`/experiments/${target.id}`]);
  assert.ok(reply.answer.some((line) => line.includes(target.decision.text)));
});

test('unknown IDs and another project cannot borrow unrelated experiment records', () => {
  const data = context();
  const unknown = answer('Tell me about Exp-080', data);
  assert.ok(unknown.answer[0].includes("couldn't find Exp-080"));
  assert.equal(unknown.sources.some((source) => source.kind === 'experiment'), false);
  const previous = answer('Tell me about Exp-08', data);
  const empty = { project: { name: 'New project' }, experiments: [], datasets: [], meetings: [], members: [] };
  const reply = answer('What about its parent?', empty, previous);
  assert.equal(reply.sources.some((source) => source.kind === 'experiment'), false);
  assert.equal(reply.answer.join(' ').includes('Exp-08'), false);
});

test('next steps and dataset replies reflect edits rather than static canned answers', () => {
  const data = context();
  data.meetings.forEach((meeting) => { meeting.actions = []; });
  const meeting = data.meetings[0];
  meeting.actions = [{ task: 'Review the newly collected clips', owner: data.members[0].id, done: false }];
  const next = answer('What are our next steps?', data);
  assert.ok(next.answer.some((line) => line.includes('Review the newly collected clips')));
  assert.ok(next.sources.some((source) => source.to === `/meetings/${meeting.id}`));
  meeting.actions[0].done = true;
  assert.equal(answer('What are our next steps?', data).answer.some((line) => line.includes('Review the newly collected clips')), false);
  data.datasets[0].description = 'Updated dataset notes from the workspace.';
  assert.ok(answer('Which datasets do we use?', data).answer.some((line) => line.includes(data.datasets[0].description)));
});
