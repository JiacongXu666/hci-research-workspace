import { useEffect, useState } from 'react';
import { Eye, EyeOff, GitBranch, KeyRound, ShieldAlert } from 'lucide-react';
import { api } from '../api';
import { useStore } from '../store';
import { Page } from '../components/AppShell';
import { PageHeader } from '../components/ui';
import { CodeBlock, CopyButton } from '../components/CodeBlock';
import { createProjectSnippet, initSnippet } from '../lib/snippets';
import { IS_DEMO } from '../lib/deployment';

const RECORDED = [
  ['Lineage', 'follows= puts the run under its parent on the Timeline.'],
  ['Datasets', 'datasets= links the run on each dataset page.'],
  ['Motivation', 'motivation= answers "why was this run?". You get a warning if it is missing.'],
  ['Config', 'config= stores hyperparameters next to the results.'],
  ['Source', 'The git commit, command line and machine are captured for you.'],
  ['Metrics', 'run.log() streams curves to the experiment page while training runs.'],
];

export function SettingsPage() {
  const { project, experiments, datasets } = useStore();
  const [key, setKey] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const host = `${window.location.protocol}//${window.location.host}`;

  useEffect(() => {
    if (IS_DEMO) return;
    api.myKey().then((r) => setKey(r.key));
  }, []);

  if (IS_DEMO) return (
    <Page crumbs={[{ label: 'API key & SDK' }]} title="API key & SDK">
      <PageHeader title="Connect your training code" subtitle="The live SDK is available when you run the workspace server locally." />
      <section className="card stack-2 sdk-demo-info">
        <h2 className="t-h3">You’re exploring the browser demo</h2>
        <p>This version includes sample training curves and lets you create projects, experiments, datasets and meetings. Your changes stay in this browser.</p>
        <p>To stream metrics from Python and share a workspace through the API, clone the repository and start the included Node server. The local app provides your API key and setup steps.</p>
        <a className="btn btn--primary" href="https://github.com/JiacongXu666/hci-research-workspace#run-the-full-workspace-locally" target="_blank" rel="noreferrer">Local setup instructions</a>
      </section>
    </Page>
  );

  const masked = key ? `${key.slice(0, 7)}${'•'.repeat(20)}${key.slice(-4)}` : 'Loading…';

  return (
    <Page crumbs={[{ label: 'API key & SDK' }]} title="API key & SDK">
      <PageHeader
        title="API key & SDK"
        subtitle="Log experiments, lineage and training curves straight from your training code. Nothing to fill in here afterwards."
      />
      <div className="grid-12">
        <div className="col-8 stack-3">
          <section className="card" aria-labelledby="key-title">
            <h2 className="t-h3 row" id="key-title" style={{ gap: 8 }}>
              <KeyRound size={18} aria-hidden="true" /> Your API key
            </h2>
            <p className="t-small muted" style={{ margin: '4px 0 12px' }}>
              Runs logged with this key are recorded as yours.
            </p>
            <div className="path">
              <code aria-label={show ? 'API key' : 'API key, hidden'}>{show ? key : masked}</code>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setShow((s) => !s)}
                aria-pressed={show}
              >
                {show ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                {show ? 'Hide' : 'Show'}
              </button>
              {key && <CopyButton text={key} />}
            </div>
            <p className="t-small muted row" style={{ gap: 6, marginTop: 8 }}>
              <ShieldAlert size={14} aria-hidden="true" /> Keep it out of shared code and notebooks. Use{' '}
              <code className="mono">rw login</code> or the <code className="mono">RW_API_KEY</code> variable instead.
            </p>
          </section>

          <section className="card" aria-labelledby="setup-title">
            <h2 className="t-h3" id="setup-title">
              Connect your training code
            </h2>
            <ol className="steps">
              <li>
                <strong>Install the SDK</strong> (standard library only, Python 3.8+)
                <CodeBlock language="shell" label="terminal" code={'pip install ./sdk'} />
              </li>
              <li>
                <strong>Log in once</strong>. The key is saved to ~/.research_workspace_d.
                <CodeBlock
                  language="shell"
                  label="terminal"
                  code={`rw login ${show && key ? key : '<your API key>'} --host ${host}`}
                />
              </li>
              <li>
                <strong>Add a few lines to your training script</strong>
                <CodeBlock
                  label="train.py"
                  code={initSnippet(project.name, {
                    name: experiments.length ? 'Follow-up experiment' : 'First experiment',
                    // Use this project's real IDs so the snippet runs as is.
                    follows: [...experiments].sort((a, b) => b.start.localeCompare(a.start))[0]?.id ?? null,
                    datasets: datasets.slice(0, 1).map((d) => d.name),
                    motivation: experiments.length
                      ? 'Check whether the earlier result holds on a different dataset.'
                      : 'Set up a baseline so later ideas have a fair reference point.',
                  })}
                />
              </li>
              <li>
                <strong>Or try the demo</strong>. It streams a simulated run you can watch live.
                <CodeBlock
                  language="shell"
                  label="terminal"
                  code={
                    project.id === 'flickerfree'
                      ? 'python sdk/examples/train_demo.py'
                      : `python sdk/examples/train_demo.py --project "${project.name}" --follows "" --dataset ""`
                  }
                />
              </li>
              <li>
                <strong>Starting another project?</strong> Create it from the terminal, then pass its name to rw.init().
                <CodeBlock language="shell" label="terminal" code={createProjectSnippet('My new project')} />
              </li>
            </ol>
          </section>
        </div>

        <aside className="col-4" aria-labelledby="recorded-title">
          <div className="card card--surface">
            <h2 className="t-h3 row" id="recorded-title" style={{ gap: 8, marginBottom: 12 }}>
              <GitBranch size={16} aria-hidden="true" /> What your code records
            </h2>
            <dl className="meta-list">
              {RECORDED.map(([title, text]) => (
                <div key={title}>
                  <dt>{title}</dt>
                  <dd className="t-small">{text}</dd>
                </div>
              ))}
            </dl>
            <p className="t-small muted" style={{ marginTop: 16 }}>
              Everything written from code can still be edited on the experiment page in {project.name}.
            </p>
          </div>
        </aside>
      </div>
    </Page>
  );
}
