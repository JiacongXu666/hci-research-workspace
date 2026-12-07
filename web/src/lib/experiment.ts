import type { Experiment } from '../data/content';

export const needsDecision = (exp: Experiment) => exp.status === 'ongoing' && exp.run?.status === 'finished' && !exp.decision;
export const needsAttention = (exp: Experiment, now: number) =>
  exp.status === 'ongoing' && (exp.run?.status === 'crashed' ||
  (exp.run?.status === 'running' && !!exp.run.heartbeat && now - exp.run.heartbeat >= 30_000));

export const METRIC_INFO: Record<string, { label: string; better?: 'lower' | 'higher' }> = {
  'val/fvd': { label: 'Validation FVD', better: 'lower' },
  'val/flicker': { label: 'Validation flicker', better: 'lower' },
  'train/loss': { label: 'Training loss', better: 'lower' },
  'train/lr': { label: 'Learning rate' },
  'perf/sec_per_step': { label: 'Seconds per step', better: 'lower' },
};
