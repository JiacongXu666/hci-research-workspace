import type { AIScript, AISource, Dataset, Experiment, Meeting, Person } from '../data/content';

interface AssistantContext {
  project: { name: string };
  experiments: Experiment[];
  datasets: Dataset[];
  meetings: Meeting[];
  members: Person[];
}

const sourceFor = (experiment: Experiment): AISource => ({ label: experiment.id, kind: 'experiment', to: `/experiments/${experiment.id}` });
const canonicalId = (value: string) => value.toLowerCase().replace(/[-\s]/g, '').replace(/(\D)0+(\d)/g, '$1$2');
const tokens = (value: string) => value.toLowerCase().match(/[a-z0-9]+/g)?.filter((word) => word.length > 2 && !['the', 'and', 'for', 'why', 'what', 'how', 'does', 'with', 'this', 'that', 'our', 'was', 'did', 'about', 'experiment', 'please'].includes(word)) ?? [];

/** Local demo responses use the current project records and keep their source links. */
export function answerProjectQuestion(question: string, context: AssistantContext, suggestions: AIScript[], previous?: AIScript): AIScript {
  const { project, experiments, datasets, meetings, members } = context;
  const reply = (answer: string[], sources: AISource[] = []): AIScript => ({
    id: crypto.randomUUID(), question, answer,
    sources: [...new Map(sources.map((source) => [source.to, source])).values()],
  });
  const suggested = (id: string) => {
    const script = suggestions.find((item) => item.id === id);
    return script ? reply([...script.answer], [...script.sources]) : reply([`No matching summary is available for ${project.name} yet.`]);
  };
  const nameOf = (id: string) => members.find((member) => member.id === id)?.name ?? 'Unknown member';
  const describe = (experiment: Experiment) => {
    const paragraphs = [`${experiment.id} · ${experiment.name}. ${experiment.status === 'ongoing' ? 'Ongoing' : experiment.status === 'completed' ? 'Completed' : 'Archived'} · ${nameOf(experiment.owner)}.`];
    if (experiment.motivation) paragraphs.push(`Motivation: ${experiment.motivation}`);
    if (experiment.results) paragraphs.push(`Results: ${experiment.results}`);
    if (experiment.decision) paragraphs.push(`Decision (${experiment.decision.kind}): ${experiment.decision.text}`);
    else paragraphs.push('No research decision has been recorded yet.');
    if (experiment.run) {
      const run = experiment.run;
      const metrics = Object.entries(run.summary).slice(0, 4).map(([key, value]) => `${key}: ${Number(value.toPrecision(4))}`).join(', ');
      paragraphs.push(`Latest training record: ${run.status} at step ${run.lastStep.toLocaleString('en-US')}${run.totalSteps ? ` of ${run.totalSteps.toLocaleString('en-US')}` : ''}.${metrics ? ` ${metrics}.` : ''}`);
    }
    if (experiment.follows) paragraphs.push(`Parent experiment: ${experiment.follows}.`);
    const linked = datasets.filter((dataset) => experiment.datasets.includes(dataset.id));
    if (linked.length) paragraphs.push(`Datasets: ${linked.map((dataset) => dataset.name).join(', ')}.`);
    return paragraphs;
  };

  const mentionedIds = question.match(/\b(?:exp|pilot|ablation|baseline)[-\s]*\d+\b/gi) ?? [];
  let selected = experiments.filter((experiment) => mentionedIds.some((id) => canonicalId(id) === canonicalId(experiment.id)));
  const unknownIds = mentionedIds.filter((id) => !experiments.some((experiment) => canonicalId(id) === canonicalId(experiment.id)));
  if (unknownIds.length) return reply([`I couldn't find ${unknownIds.join(', ')} in ${project.name}. Open the project timeline to choose an experiment from the recorded runs.`], [{ label: 'Project timeline', kind: 'timeline', to: '/timeline' }]);

  if (!selected.length) {
    const words = new Set(tokens(question));
    const matches = experiments.map((experiment) => ({
      experiment, score: [...new Set(tokens(experiment.name))].filter((word) => words.has(word)).length,
    })).filter((match) => match.score >= 2).sort((a, b) => b.score - a.score);
    if (matches.length) selected = matches.filter((match) => match.score === matches[0].score).slice(0, 2).map((match) => match.experiment);
  }
  // Resolve follow-ups after explicit run IDs and names, within this project.
  const followUp = /\b(its|that|it|those|them|parent|compare)\b|^\s*why[?!.\s]*$|它|刚才|上一个|父实验|对比/i.test(question);
  if (!selected.length && followUp && previous) {
    selected = experiments.filter((experiment) => previous.sources.some((source) => source.to === `/experiments/${experiment.id}`)).slice(0, 2);
  }
  if (selected.length) {
    const compare = /parent|compar|follows|lineage|父|对比|比较|分支|继承/i.test(question);
    if (compare && selected.length === 1 && selected[0].follows) {
      const parent = experiments.find((experiment) => experiment.id === selected[0].follows);
      if (parent) selected = [...selected, parent];
    }
    return reply([
      ...selected.flatMap(describe),
      ...(selected.length > 1 && selected.some((experiment) => experiment.run) ? ['Each run uses its own logged training steps. Check the source curves before comparing values from different stages.'] : []),
    ], selected.map(sourceFor));
  }
  if (/decis|decid|drop|kept|merged|\bwhy\b|决定|决策|放弃|原因|为什么/i.test(question)) return suggested('decisions');
  if (/train|progress|metric|loss|fvd|训练|进度|指标|损失/i.test(question)) return suggested('training');
  if (/working|ongoing|active|currently|this week|正在|这周|进行中/i.test(question)) return suggested('active');
  if (/action|next|to.?do|what should|待办|任务|下一步|建议/i.test(question)) {
    const pending = meetings.flatMap((meeting) => meeting.actions.filter((action) => !action.done).map((action) => ({ meeting, action })));
    const awaiting = experiments.filter((experiment) => experiment.status === 'ongoing' && experiment.run?.status === 'finished' && !experiment.decision);
    return reply([
      ...awaiting.map((experiment) => `${experiment.id} has finished training and is awaiting a research decision.`),
      ...pending.map(({ action, meeting }) => `${nameOf(action.owner)}: ${action.task} (from ${meeting.title}, ${meeting.date}).`),
      ...(!awaiting.length && !pending.length ? ['There are no open action items or training runs awaiting a decision in the current records.'] : []),
    ], [...awaiting.map(sourceFor), ...pending.map(({ meeting }) => ({ label: meeting.title, kind: 'meeting' as const, to: `/meetings/${meeting.id}` }))]);
  }
  if (/meeting|sync|会议|周会/i.test(question)) {
    const latest = [...meetings].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    return reply(latest.length ? latest.flatMap((meeting) => [
      `${meeting.title} · ${meeting.date} at ${meeting.time}. ${meeting.purpose}`,
      ...meeting.decisions.map((decision) => `Decision: ${decision}`),
    ]) : ['No meetings have been recorded yet.'], latest.map((meeting) => ({ label: `${meeting.date} · ${meeting.title}`, kind: 'meeting', to: `/meetings/${meeting.id}` })));
  }
  if (/dataset|data set|数据集/i.test(question) || datasets.some((dataset) => question.toLowerCase().includes(dataset.name.toLowerCase()))) {
    const named = datasets.filter((dataset) => question.toLowerCase().includes(dataset.name.toLowerCase()));
    const chosen = named.length ? named : datasets;
    const linked = experiments.filter((experiment) => chosen.some((dataset) => experiment.datasets.includes(dataset.id)));
    return reply(chosen.length ? chosen.map((dataset) => `${dataset.name}: ${dataset.description} Location: ${dataset.location}. Size: ${dataset.size}. Used by ${experiments.filter((experiment) => experiment.datasets.includes(dataset.id)).map((experiment) => experiment.id).join(', ') || 'no experiments yet'}.`) : ['No datasets have been registered in this project yet.'], linked.map(sourceFor));
  }
  if (/team|member|who|owner|people|团队|成员|谁/i.test(question)) {
    return reply(members.map((member) => {
      const owned = experiments.filter((experiment) => experiment.owner === member.id);
      return `${member.name}: ${owned.length ? owned.map((experiment) => `${experiment.id} (${experiment.status})`).join(', ') : 'No experiments owned yet'}.`;
    }), experiments.map(sourceFor));
  }
  if (/lineage|timeline|branch|history|evolv|时间线|分支|历史|演变/i.test(question)) {
    const branches = experiments.filter((experiment) => experiment.follows);
    return reply(branches.length ? branches.map((experiment) => `${experiment.follows} → ${experiment.id}: ${experiment.name}.`) : ['No parent–child experiment links have been recorded yet.'], [{ label: 'Project timeline', kind: 'timeline', to: '/timeline' }]);
  }
  if (/summar|overview|goal|introduc|about (this|the|our) project|总结|概述|介绍|目标|项目/i.test(question)) return suggested('summary');
  if (/^(hi|hello|hey|你好|您好)[.!?！。？\s]*$/i.test(question)) return reply([`Hi! Ask me about ${project.name}'s experiments, training, decisions, datasets or next steps. You can also name a run, such as ${experiments[0]?.id ?? 'your first experiment'}, to explore its context.`]);
  return reply([`I couldn't find a matching answer in ${project.name}'s records. Try an experiment ID, a dataset name, or ask about training progress, decisions and next steps.`], [{ label: 'Project timeline', kind: 'timeline', to: '/timeline' }]);
}
