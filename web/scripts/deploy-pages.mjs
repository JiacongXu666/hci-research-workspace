import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(web, '..');
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run('npm', ['run', 'build:pages'], web);
run('npm', ['test'], web);
run('git', ['add', '--all']);
const diff = spawnSync('git', ['diff', '--cached', '--quiet'], { cwd: root });
if (diff.status === 1) run('git', ['commit', '-m', 'Update Version D and GitHub Pages']);
else if (diff.status !== 0) process.exit(diff.status ?? 1);
run('git', ['push', 'origin', 'main']);
