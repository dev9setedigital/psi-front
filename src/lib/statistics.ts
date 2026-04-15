import {
  AnalysisListItem,
  AnalysisRunRecord,
  AnalysisRecord,
  AnalysisResultsPayload,
  AnalysisRunMetrics,
  MetricAggregate,
  MetricsSummary,
  NumericMetricKey,
  StrategyMetricsSummary,
} from '../types/analysis.js';
import { isFiniteNumber, round } from './file-system.js';

export const METRIC_KEYS: NumericMetricKey[] = [
  'performance',
  'accessibility',
  'bestPractices',
  'seo',
  'fcpMs',
  'lcpMs',
  'tbtMs',
  'cls',
  'inpMs',
  'ttfbMs',
  'speedIndexMs',
];

export function buildAnalysisResults(record: AnalysisRecord): AnalysisResultsPayload {
  const successfulRuns = record.runs.filter((run) => run.status === 'completed' && run.metrics);
  const failedRuns = record.runs.filter((run) => run.status === 'failed').length;
  const cancelledRuns = record.runs.filter((run) => run.status === 'cancelled').length;
  const mobileRuns = successfulRuns
    .filter((run) => run.strategy === 'mobile')
    .map((run) => run.metrics)
    .filter((metrics): metrics is AnalysisRunMetrics => metrics !== undefined);
  const desktopRuns = successfulRuns
    .filter((run) => run.strategy === 'desktop')
    .map((run) => run.metrics)
    .filter((metrics): metrics is AnalysisRunMetrics => metrics !== undefined);

  return {
    analysisId: record.id,
    status: record.status,
    url: record.url,
    requestedStrategy: record.requestedStrategy,
    strategies: record.strategies,
    runsPerStrategy: record.runsPerStrategy,
    delayMs: record.delayMs,
    createdAt: record.createdAt,
    ...(record.startedAt ? { startedAt: record.startedAt } : {}),
    ...(record.finishedAt ? { finishedAt: record.finishedAt } : {}),
    ...(record.completedAt ? { completedAt: record.completedAt } : {}),
    ...(record.durationMs !== undefined ? { durationMs: record.durationMs } : {}),
    progress: record.progress,
    overall: buildMetricsSummary(
      successfulRuns
        .map((run) => run.metrics)
        .filter((metrics): metrics is AnalysisRunMetrics => metrics !== undefined),
      record.runs.length,
      failedRuns,
      cancelledRuns,
    ),
    byStrategy: {
      mobile: buildStrategyMetricsSummary(
        'mobile',
        mobileRuns,
        record.runs.filter((run) => run.strategy === 'mobile' && run.status === 'failed').length,
        record.runs.filter((run) => run.strategy === 'mobile' && run.status === 'cancelled').length,
      ),
      desktop: buildStrategyMetricsSummary(
        'desktop',
        desktopRuns,
        record.runs.filter((run) => run.strategy === 'desktop' && run.status === 'failed').length,
        record.runs.filter((run) => run.strategy === 'desktop' && run.status === 'cancelled').length,
      ),
    },
    runs: record.runs,
    errors: record.errors,
  };
}

function buildStrategyMetricsSummary(
  strategy: 'mobile' | 'desktop',
  runs: AnalysisRunMetrics[],
  failedRuns: number,
  cancelledRuns: number,
): StrategyMetricsSummary | null {
  if (runs.length === 0 && failedRuns === 0 && cancelledRuns === 0) {
    return null;
  }

  return {
    strategy,
    ...buildMetricsSummary(runs, runs.length + failedRuns + cancelledRuns, failedRuns, cancelledRuns),
  };
}

function buildMetricsSummary(
  runs: AnalysisRunMetrics[],
  totalRuns: number,
  failedRuns: number,
  cancelledRuns: number,
): MetricsSummary {
  const metrics: MetricsSummary['metrics'] = {};

  for (const key of METRIC_KEYS) {
    const values = runs.map((run) => run[key]).filter((value): value is number => isFiniteNumber(value));
    const aggregate = calculateMetricAggregate(values);

    if (aggregate) {
      metrics[key] = aggregate;
    }
  }

  return {
    totalRuns,
    successfulRuns: runs.length,
    failedRuns,
    cancelledRuns,
    metrics,
  };
}

export function calculateMetricAggregate(values: number[]): MetricAggregate | null {
  if (values.length === 0) {
    return null;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const total = sorted.reduce((accumulator, current) => accumulator + current, 0);
  const median = calculateMedian(sorted);

  if (min === undefined || max === undefined || median === undefined) {
    return null;
  }

  return {
    min: round(min, 2),
    max: round(max, 2),
    average: round(total / sorted.length, 2),
    median: round(median, 2),
  };
}

export function getAverageMetricValue(
  runs: Array<Pick<AnalysisRunRecord, 'metrics'>>,
  key: NumericMetricKey,
): number | undefined {
  const values = runs
    .map((run) => run.metrics?.[key])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));

  if (values.length === 0) {
    return undefined;
  }

  return round(values.reduce((total, current) => total + current, 0) / values.length, 2);
}

function calculateMedian(sortedValues: number[]): number | undefined {
  if (sortedValues.length === 0) {
    return undefined;
  }

  const middleIndex = Math.floor(sortedValues.length / 2);
  const middleValue = sortedValues[middleIndex];

  if (middleValue === undefined) {
    return undefined;
  }

  if (sortedValues.length % 2 === 1) {
    return middleValue;
  }

  const leftValue = sortedValues[Math.max(0, middleIndex - 1)] ?? middleValue;
  return (leftValue + middleValue) / 2;
}
