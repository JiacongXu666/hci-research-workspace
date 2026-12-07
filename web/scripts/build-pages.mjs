import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { buildDatabase } from '../server/seed.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-pages-'));
const output = path.join(root, 'public/demo');
try {
  const { apiKeys: _privateKeys, ...state } = buildDatabase(path.join(temporary, 'seed'));
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'state.json'), JSON.stringify(state));
  for (const project of state.projects) {
    const dir = path.join(temporary, 'seed/metrics', project.id);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      const series = {};
      for (const line of fs.readFileSync(path.join(dir, file), 'utf8').trim().split('\n')) {
        const point = JSON.parse(line);
        for (const [key, value] of Object.entries(point.values)) (series[key] ??= []).push([point.step, value, point.t]);
      }
      const target = path.join(output, 'metrics', project.id);
      fs.mkdirSync(target, { recursive: true });
      fs.writeFileSync(path.join(target, file.replace(/\.jsonl$/, '.json')), JSON.stringify({ id: file.replace(/\.jsonl$/, ''), series }));
    }
  }
  await build({ root, mode: 'pages' });
  fs.writeFileSync(path.join(root, 'dist/.nojekyll'), '');
  const published = path.resolve(root, '../docs');
  fs.rmSync(published, { recursive: true, force: true });
  fs.cpSync(path.join(root, 'dist'), published, { recursive: true });
  console.log('Pages site is ready in docs/');
} finally {
  fs.rmSync(output, { recursive: true, force: true });
  fs.rmSync(temporary, { recursive: true, force: true });
}
