const py = (s: string) => JSON.stringify(s);

/** The `rw.init(...)` call equivalent to a New experiment form. */
export function initSnippet(
  projectName: string,
  d: {
    name?: string;
    follows?: string | null;
    datasets?: string[]; // display names
    motivation?: string;
    tags?: string[];
  },
) {
  const args = [`    ${py(projectName)},`, `    name=${py(d.name || 'Follow-up experiment')},`];
  if (d.follows) args.push(`    follows=${py(d.follows)},`);
  if (d.datasets?.length) args.push(`    datasets=[${d.datasets.map(py).join(', ')}],`);
  args.push(`    motivation=${py(d.motivation || 'Why are you running this?')},`);
  if (d.tags?.length) args.push(`    tags=[${d.tags.map(py).join(', ')}],`);
  args.push('    config={"lr": 1e-4, "frames": 32},');
  return [
    'import research_workspace as rw',
    '',
    'run = rw.init(',
    ...args,
    ')',
    'for step, batch in enumerate(loader):',
    '    loss = train_step(batch)',
    '    run.log({"train/loss": loss}, step=step)',
    '',
    'run.finish(results="One line on what happened")',
  ].join('\n');
}

export function resumeSnippet(projectName: string, id: string) {
  return [
    'import research_workspace as rw',
    '',
    `run = rw.init(${py(projectName)}, id=${py(id)}, resume=True)`,
    'run.log({"train/loss": loss, "val/fvd": fvd}, step=step)',
  ].join('\n');
}

/** The `rw.register_dataset(...)` call equivalent to the New dataset form. */
export function registerDatasetSnippet(
  projectName: string,
  d: { name?: string; location?: string; description?: string; size?: string },
) {
  const args = [`    ${py(d.name || 'Dataset name')},`];
  if (d.location) args.push(`    location=${py(d.location)},`);
  if (d.description) args.push(`    description=${py(d.description)},`);
  if (d.size) args.push(`    size=${py(d.size)},`);
  args.push(`    project=${py(projectName)},`);
  return ['import research_workspace as rw', '', 'rw.register_dataset(', ...args, ')'].join('\n');
}

export function createProjectSnippet(name: string) {
  return `rw project create ${py(name || 'My new project')} --goal "One line on what it should achieve"`;
}
