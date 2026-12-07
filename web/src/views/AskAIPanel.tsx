import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from '../lib/router';
import { Calendar, FlaskConical, GitBranch, SendHorizontal, Sparkles, X } from 'lucide-react';
import type { AIScript, AISource } from '../data/content';
import { useStore } from '../store';
import { useFocusTrap } from '../components/overlays';
import { fmtDate } from '../lib/format';
import { isUpcoming } from '../lib/time';
import { answerProjectQuestion } from '../lib/assistant';

const SOURCE_ICON = { experiment: FlaskConical, meeting: Calendar, timeline: GitBranch };

/** Demo chat with free-text questions and answers grounded in current project records. */
export function AskAIPanel() {
  const { aiOpen, setAiOpen, aiThread, askAI, experiments, datasets, meetings, members, project, now } = useStore();
  const navigate = useNavigate();
  const close = () => setAiOpen(false);
  const ref = useFocusTrap(aiOpen, close);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number | null>(null);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<AIScript | null>(null);
  const scripts = useMemo<AIScript[]>(() => {
    const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? 'Unknown member';
    const active = experiments.filter((e) => e.status === 'ongoing');
    const next = meetings.filter(isUpcoming).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))[0];
    const decisions = experiments.filter((e) => e.decision).sort((a, b) => b.decision!.date.localeCompare(a.decision!.date)).slice(0, 5);
    const meetingDecisions = [...meetings].filter((m) => m.decisions.length).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2);
    const source = (id: string): AISource => ({ label: id, kind: 'experiment', to: `/experiments/${id}` });
    return [
      {
        id: 'active', question: 'What is the team working on?',
        answer: [
          ...active.map((e) => `${nameOf(e.owner)} · ${e.id}: ${e.name}. ${e.motivation || 'No motivation recorded yet.'}`),
          ...(active.length ? [] : ['There are no ongoing experiments.']),
          next ? `Next meeting: ${next.title}, ${fmtDate(next.date)} at ${next.time}.` : 'No upcoming meeting is scheduled.',
        ],
        sources: [...active.map((e) => source(e.id)), ...(next ? [{ label: `${fmtDate(next.date)} · ${next.title}`, kind: 'meeting' as const, to: `/meetings/${next.id}` }] : [])],
      },
      {
        id: 'decisions', question: 'What has the team decided, and why?',
        answer: [
          ...decisions.map((e) => `${e.id} · ${fmtDate(e.decision!.date)}: ${e.decision!.text}`),
          ...meetingDecisions.map((m) => `${m.title} · ${fmtDate(m.date)}: ${m.decisions.join(' ')}`),
          ...(!decisions.length && !meetingDecisions.length ? ['No decisions have been recorded yet.'] : []),
        ],
        sources: [...decisions.map((e) => source(e.id)), ...meetingDecisions.map((m) => ({ label: `${fmtDate(m.date)} · ${m.title}`, kind: 'meeting' as const, to: `/meetings/${m.id}` }))],
      },
      {
        id: 'summary', question: 'Summarize this project for a collaborator',
        answer: [project.goal || project.tagline || 'No project goal has been recorded.', `${experiments.length} experiments · ${active.length} ongoing · ${members.length} team members.`, ...decisions.slice(0, 3).map((e) => `${e.id}: ${e.decision!.headline}`)],
        sources: [{ label: 'Project timeline', kind: 'timeline', to: '/timeline' }, ...decisions.slice(0, 3).map((e) => source(e.id))],
      },
      {
        id: 'training', question: 'How is training progressing?',
        answer: active.filter((e) => e.run).map((e) => {
          const run = e.run!;
          const state = run.status === 'crashed' ? 'Crashed' : run.status === 'finished' ? 'Training finished; awaiting a research decision' : run.heartbeat && now - run.heartbeat >= 30_000 ? 'No recent updates; check the training connection' : 'Running';
          const metrics = Object.entries(run.summary).slice(0, 4).map(([key, value]) => `${key}: ${Number(value.toPrecision(4))}`).join(', ');
          return `${e.id} · ${state} at step ${run.lastStep.toLocaleString('en-US')}${run.totalSteps ? ` of ${run.totalSteps.toLocaleString('en-US')}` : ''}.${metrics ? ` Latest metrics: ${metrics}.` : ' No metrics logged yet.'}`;
        }).concat(active.some((e) => e.run) ? [] : ['No ongoing experiments have connected training runs.']),
        sources: active.filter((e) => e.run).map((e) => source(e.id)),
      },
    ];
  }, [experiments, meetings, members, project, now]);

  useEffect(() => {
    if (!aiOpen) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, [aiThread.length, pending, aiOpen]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 144)}px`;
  }, [draft, aiOpen]);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const send = (suggestion?: AIScript) => {
    const question = (suggestion?.question ?? draft).trim();
    if (!question || timer.current !== null) return;
    const answer = suggestion
      ? { ...suggestion, id: crypto.randomUUID(), answer: [...suggestion.answer], sources: [...suggestion.sources] }
      : answerProjectQuestion(question, { project, experiments, datasets, meetings, members }, scripts, aiThread[aiThread.length - 1]);
    if (!suggestion) setDraft('');
    setPending(answer);
    inputRef.current?.focus();
    timer.current = window.setTimeout(() => {
      askAI(answer);
      setPending(null);
      timer.current = null;
    }, 550);
  };

  if (!aiOpen) return null;
  const openSource = (source: AISource) => { close(); navigate(source.to); };
  return createPortal(
    <>
      <div className="scrim scrim--light" style={{ zIndex: 69 }} onMouseDown={close} aria-hidden="true" />
      <aside className="ai-panel" role="dialog" aria-modal="true" aria-labelledby="ai-title" aria-describedby="assistant-description" ref={ref}>
        <div className="ai-panel__head">
          <h2 className="t-h3 ai-panel__title" id="ai-title"><Sparkles size={20} aria-hidden="true" /><span title={project.name}>Ask about {project.name}</span></h2>
          <button type="button" className="btn btn--ghost btn--icon" onClick={close} aria-label="Close project assistant"><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="ai-panel__body" ref={bodyRef}>
          <p className="muted assistant-description" id="assistant-description">Ask about experiments, decisions and next steps. Answers connect to the records in {project.name}.</p>
          <p className="t-label muted" id="suggested-label">Suggested questions</p>
          <div role="group" aria-labelledby="suggested-label" style={{ marginTop: 8 }}>
            {scripts.map((q) => <button key={q.id} type="button" className="suggest" disabled={!!pending} onClick={() => send(q)}><Sparkles size={14} aria-hidden="true" />{q.question}</button>)}
          </div>
          <div className="thread" role="log" aria-label="Conversation" aria-live="polite" aria-relevant="additions text">{aiThread.map((q) => {
            return <div key={q.id} className="stack-1">
              <div className="msg-user">{q.question}</div>
              <div className="msg-ai"><div className="msg-ai__who t-label"><Sparkles size={14} aria-hidden="true" />{project.name} assistant</div>
                {q.answer.map((p, j) => <p key={j}>{p}</p>)}
                {q.sources.length > 0 && <div className="msg-ai__sources"><p className="t-label muted" style={{ marginBottom: 6 }}>Sources</p><div className="chips">{q.sources.map((s) => { const Icon = SOURCE_ICON[s.kind]; return <button key={s.to} type="button" className="chip chip--link" onClick={() => openSource(s)}><Icon size={12} aria-hidden="true" />{s.label}</button>; })}</div></div>}
              </div>
            </div>;
          })}
            {pending && <div className="stack-1">
              <div className="msg-user">{pending.question}</div>
              <div className="typing" role="status" aria-label="Assistant is answering"><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /></div>
            </div>}
          </div>
        </div>
        <div className="ai-panel__foot">
          <form className="chat-composer" aria-label="Message the project assistant" onSubmit={(event) => { event.preventDefault(); send(); }}>
            <textarea
              ref={inputRef}
              aria-label="Ask a question"
              placeholder="Ask about this project…"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  send();
                }
              }}
              rows={2}
              maxLength={2000}
              data-autofocus
            />
            <div className="chat-composer__actions">
              <span className="t-small muted chat-keyboard-hint">Enter to send · Shift+Enter for a new line</span>
              <button type="submit" className="btn btn--primary btn--sm" disabled={!draft.trim() || !!pending} aria-label="Send message"><SendHorizontal size={16} aria-hidden="true" /><span>Send</span></button>
            </div>
          </form>
        </div>
      </aside>
    </>, document.body,
  );
}
