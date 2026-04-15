import {
  AnalysisDashboardPayload,
  AnalysisInsight,
  AnalysisRecord,
  AnalysisRunRecord,
  DashboardChartPoint,
  DashboardCharts,
  DashboardMetricAggregate,
  MetricAggregationGroup,
  MetricComparison,
  NumericMetricKey,
  StrategyDashboardSection,
} from '../types/analysis.js';
import { Strategy } from '../types/pagespeed.js';
import { getAnalysisUiStatus } from './analysis-presentation.js';
import { METRIC_KEYS, calculateMetricAggregate } from './statistics.js';
import { round } from './file-system.js';

const CHART_METRIC_MAP: Record<keyof DashboardCharts, NumericMetricKey> = {
  performanceByRun: 'performance',
  accessibilityByRun: 'accessibility',
  seoByRun: 'seo',
  lcpByRun: 'lcpMs',
  tbtByRun: 'tbtMs',
  clsByRun: 'cls',
  speedIndexByRun: 'speedIndexMs',
};

export function buildAnalysisDashboard(record: AnalysisRecord): AnalysisDashboardPayload {
  const overall = buildMetricAggregationGroup(record.runs);
  const mobileRuns = record.runs.filter((run) => run.strategy === 'mobile');
  const desktopRuns = record.runs.filter((run) => run.strategy === 'desktop');
  const byStrategy: Record<Strategy, StrategyDashboardSection | null> = {
    mobile: mobileRuns.length > 0 ? buildStrategyDashboardSection('mobile', mobileRuns) : null,
    desktop: desktopRuns.length > 0 ? buildStrategyDashboardSection('desktop', desktopRuns) : null,
  };
  const charts = buildDashboardCharts(record.runs);
  const comparisons = buildMetricComparisons(byStrategy);
  const insights = buildInsights(record, overall, byStrategy, comparisons);

  return {
    id: record.id,
    url: record.url,
    status: record.status,
    uiStatus: getAnalysisUiStatus(record.status, record.cancelRequestedAt),
    createdAt: record.createdAt,
    ...(record.startedAt ? { startedAt: record.startedAt } : {}),
    ...(record.finishedAt ? { finishedAt: record.finishedAt } : {}),
    ...(record.durationMs !== undefined ? { durationMs: record.durationMs } : {}),
    ...(record.cancelRequestedAt ? { cancelRequestedAt: record.cancelRequestedAt } : {}),
    progress: record.progress,
    summary: {
      requestedStrategy: record.requestedStrategy,
      strategies: record.strategies,
      runsPerStrategy: record.runsPerStrategy,
      totalRuns: record.runs.length,
      successfulRuns: overall.validRuns,
      failedRuns: overall.errorRuns,
      cancelledRuns: record.runs.filter((run) => run.status === 'cancelled').length,
      errorCount: record.errors.length,
    },
    overall,
    byStrategy,
    charts,
    comparisons,
    insights,
    recentEvents: record.events.slice(-20),
    errors: record.errors,
  };
}

function buildStrategyDashboardSection(strategy: Strategy, runs: AnalysisRunRecord[]): StrategyDashboardSection {
  const aggregation = buildMetricAggregationGroup(runs);

  return {
    strategy,
    ...aggregation,
  };
}

function buildMetricAggregationGroup(runs: AnalysisRunRecord[]): MetricAggregationGroup {
  const successfulRuns = runs.filter((run) => run.status === 'completed' && run.metrics);
  const errorRuns = runs.filter((run) => run.status === 'failed').length;
  const cancelledRuns = runs.filter((run) => run.status === 'cancelled').length;
  const metrics: MetricAggregationGroup['metrics'] = {};

  for (const key of METRIC_KEYS) {
    const values = successfulRuns
      .map((run) => run.metrics?.[key])
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));

    const aggregate = calculateMetricAggregate(values);
    if (aggregate) {
      metrics[key] = {
        avg: aggregate.average,
        min: aggregate.min,
        max: aggregate.max,
        median: aggregate.median,
        count: values.length,
        errorCount: errorRuns,
      };
    }
  }

  return {
    metrics,
    validRuns: successfulRuns.length,
    errorRuns,
    cancelledRuns,
  };
}

function buildDashboardCharts(runs: AnalysisRunRecord[]): DashboardCharts {
  return {
    performanceByRun: buildChartSeries(runs, CHART_METRIC_MAP.performanceByRun),
    accessibilityByRun: buildChartSeries(runs, CHART_METRIC_MAP.accessibilityByRun),
    seoByRun: buildChartSeries(runs, CHART_METRIC_MAP.seoByRun),
    lcpByRun: buildChartSeries(runs, CHART_METRIC_MAP.lcpByRun),
    tbtByRun: buildChartSeries(runs, CHART_METRIC_MAP.tbtByRun),
    clsByRun: buildChartSeries(runs, CHART_METRIC_MAP.clsByRun),
    speedIndexByRun: buildChartSeries(runs, CHART_METRIC_MAP.speedIndexByRun),
  };
}

function buildChartSeries(runs: AnalysisRunRecord[], key: NumericMetricKey): DashboardChartPoint[] {
  return runs
    .filter((run) => run.status === 'completed' && typeof run.metrics?.[key] === 'number')
    .map((run) => ({
      label: `${run.strategy === 'mobile' ? 'Mobile' : 'Desktop'} Run ${run.runNumber}`,
      runId: run.id,
      runNumber: run.runNumber,
      strategy: run.strategy,
      value: run.metrics?.[key] as number,
    }));
}

function buildMetricComparisons(byStrategy: Record<Strategy, StrategyDashboardSection | null>): MetricComparison[] {
  const mobile = byStrategy.mobile;
  const desktop = byStrategy.desktop;

  if (!mobile || !desktop) {
    return [];
  }

  const comparisons: MetricComparison[] = [];

  for (const key of METRIC_KEYS) {
    const mobileMetric = mobile.metrics[key];
    const desktopMetric = desktop.metrics[key];

    if (!mobileMetric || !desktopMetric) {
      continue;
    }

    const delta = round(mobileMetric.avg - desktopMetric.avg, 2);
    const percentDelta =
      desktopMetric.avg !== 0 ? round((delta / desktopMetric.avg) * 100, 2) : undefined;

    comparisons.push({
      metric: key,
      mobileAvg: mobileMetric.avg,
      desktopAvg: desktopMetric.avg,
      delta,
      ...(percentDelta !== undefined ? { percentDelta } : {}),
      winner: delta === 0 ? 'tie' : isLowerBetterMetric(key) ? (delta < 0 ? 'mobile' : 'desktop') : delta > 0 ? 'mobile' : 'desktop',
    });
  }

  return comparisons;
}

function buildInsights(
  record: AnalysisRecord,
  overall: MetricAggregationGroup,
  byStrategy: Record<Strategy, StrategyDashboardSection | null>,
  comparisons: MetricComparison[],
): AnalysisInsight[] {
  const insights: AnalysisInsight[] = [];

  if (record.errors.length > 0) {
    insights.push({
      type: 'warning',
      severity: record.errors.length >= 3 ? 'high' : 'medium',
      title: 'Falhas registradas na execucao',
      description: `A analise acumulou ${record.errors.length} erro(s). Verifique a timeline para identificar as causas.`,
    });
  }

  const cancelledRuns = record.runs.filter((run) => run.status === 'cancelled').length;
  if (cancelledRuns > 0) {
    insights.push({
      type: 'info',
      severity: 'low',
      title: 'Execucao interrompida',
      description: `${cancelledRuns} run(s) foram canceladas antes da conclusao.`,
    });
  }

  for (const [strategyKey, section] of Object.entries(byStrategy) as Array<[Strategy, StrategyDashboardSection | null]>) {
    if (!section) {
      continue;
    }

    pushPerformanceInsight(insights, section.metrics.performance, strategyKey);
    pushThresholdInsight(insights, section.metrics.tbtMs, strategyKey, 'tbtMs', 300, 'TBT elevado', 'high');
    pushThresholdInsight(insights, section.metrics.lcpMs, strategyKey, 'lcpMs', 4000, 'LCP elevado', 'high');
    pushStabilityInsight(insights, section.metrics.performance, strategyKey, 'performance', 15, 20, 'Instabilidade nas runs');
    pushSeoPositiveInsight(insights, section.metrics.seo, strategyKey);
    pushClsPositiveInsight(insights, section.metrics.cls, strategyKey);
  }

  const performanceComparison = comparisons.find((comparison) => comparison.metric === 'performance');
  if (performanceComparison && Math.abs(performanceComparison.delta) >= 15) {
    insights.push({
      type: 'info',
      severity: 'medium',
      metric: 'performance',
      strategy: 'both',
      title: 'Diferenca relevante entre mobile e desktop',
      description: `A media de performance apresenta diferenca de ${Math.abs(performanceComparison.delta)} pontos entre as estrategias.`,
    });
  }

  if (overall.errorRuns > 0 && overall.validRuns === 0) {
    insights.push({
      type: 'warning',
      severity: 'high',
      title: 'Nenhuma run concluida com sucesso',
      description: 'Todas as execucoes falharam ou foram canceladas. Verifique erros e conectividade com o PSI.',
    });
  }

  return dedupeInsights(insights);
}

function pushPerformanceInsight(
  insights: AnalysisInsight[],
  metric: DashboardMetricAggregate | undefined,
  strategy: Strategy,
): void {
  if (!metric) {
    return;
  }

  if (metric.avg < 50) {
    insights.push({
      type: 'warning',
      severity: 'high',
      metric: 'performance',
      strategy,
      title: `Performance baixa no ${strategy}`,
      description: `A media de performance ficou em ${metric.avg}, abaixo do ideal para a estrategia ${strategy}.`,
    });
    return;
  }

  if (metric.avg < 70) {
    insights.push({
      type: 'warning',
      severity: 'medium',
      metric: 'performance',
      strategy,
      title: `Performance abaixo do ideal no ${strategy}`,
      description: `A media de performance ficou em ${metric.avg}, sugerindo espaco relevante para otimizacao.`,
    });
  }
}

function pushThresholdInsight(
  insights: AnalysisInsight[],
  metric: DashboardMetricAggregate | undefined,
  strategy: Strategy,
  metricKey: NumericMetricKey,
  threshold: number,
  title: string,
  severity: AnalysisInsight['severity'],
): void {
  if (!metric || metric.avg <= threshold) {
    return;
  }

  insights.push({
    type: 'warning',
    severity,
    metric: metricKey,
    strategy,
    title: `${title} no ${strategy}`,
    description: `A media de ${metricKey} ficou acima do ideal para a estrategia ${strategy}.`,
  });
}

function pushStabilityInsight(
  insights: AnalysisInsight[],
  metric: DashboardMetricAggregate | undefined,
  strategy: Strategy,
  metricKey: NumericMetricKey,
  absoluteThreshold: number,
  percentThreshold: number,
  title: string,
): void {
  if (!metric) {
    return;
  }

  const absoluteVariation = metric.max - metric.min;
  const percentVariation = metric.avg > 0 ? (absoluteVariation / metric.avg) * 100 : 0;

  if (absoluteVariation <= absoluteThreshold && percentVariation <= percentThreshold) {
    return;
  }

  insights.push({
    type: 'info',
    severity: 'medium',
    metric: metricKey,
    strategy,
    title: `${title} no ${strategy}`,
    description: `A variacao de ${metricKey} entre runs sugere comportamento inconsistente para a estrategia ${strategy}.`,
  });
}

function pushSeoPositiveInsight(
  insights: AnalysisInsight[],
  metric: DashboardMetricAggregate | undefined,
  strategy: Strategy,
): void {
  if (!metric || metric.avg < 90 || metric.max - metric.min > 5) {
    return;
  }

  insights.push({
    type: 'positive',
    severity: 'low',
    metric: 'seo',
    strategy,
    title: `SEO estavel no ${strategy}`,
    description: 'As execucoes mantiveram score alto e consistente de SEO.',
  });
}

function pushClsPositiveInsight(
  insights: AnalysisInsight[],
  metric: DashboardMetricAggregate | undefined,
  strategy: Strategy,
): void {
  if (!metric || metric.avg > 0.1 || metric.max > 0.1) {
    return;
  }

  insights.push({
    type: 'positive',
    severity: 'low',
    metric: 'cls',
    strategy,
    title: `CLS controlado no ${strategy}`,
    description: 'O layout shift permaneceu baixo e estavel nas execucoes.',
  });
}

function isLowerBetterMetric(metric: NumericMetricKey): boolean {
  return metric !== 'performance' && metric !== 'accessibility' && metric !== 'bestPractices' && metric !== 'seo';
}

function dedupeInsights(insights: AnalysisInsight[]): AnalysisInsight[] {
  const seen = new Set<string>();
  const unique: AnalysisInsight[] = [];

  for (const insight of insights) {
    const key = `${insight.type}:${insight.metric ?? 'none'}:${insight.strategy ?? 'none'}:${insight.title}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    unique.push(insight);
  }

  return unique;
}
