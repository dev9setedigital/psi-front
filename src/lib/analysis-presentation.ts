import {
  AnalysisActionLinks,
  AnalysisCreationPayload,
  AnalysisEvent,
  AnalysisListItem,
  AnalysisProgressPayload,
  AnalysisQuickSummary,
  AnalysisRecord,
  AnalysisRunRecord,
  AnalysisStatus,
  AnalysisUiStatus,
  ProgressCurrentRunView,
} from '../types/analysis.js';
import { getAverageMetricValue } from './statistics.js';
import { getCurrentRun } from './analysis-record.js';

const RECENT_EVENT_LIMIT = 20;

export function buildAnalysisLinks(analysisId: string): AnalysisActionLinks {
  return {
    pollUrl: `/analysis/${analysisId}/progress`,
    resultsUrl: `/analysis/${analysisId}/results`,
    dashboardUrl: `/analysis/${analysisId}/dashboard`,
    cancelUrl: `/analysis/${analysisId}/cancel`,
  };
}

export function buildCreationPayload(record: AnalysisRecord, message: string): AnalysisCreationPayload {
  return {
    message,
    analysisId: record.id,
    status: record.status,
    nextScreen: isTerminalStatus(record.status) ? 'dashboard' : 'running',
    ...buildAnalysisLinks(record.id),
    analysis: record,
  };
}

export function buildAnalysisProgressPayload(record: AnalysisRecord): AnalysisProgressPayload {
  const uiStatus = getAnalysisUiStatus(record.status, record.cancelRequestedAt);
  const currentRun = getCurrentRun(record);
  const finishedAt = record.finishedAt ?? record.completedAt ?? null;
  const elapsedMs = calculateElapsedMs(record.startedAt, finishedAt ?? undefined);
  const estimatedRemainingMs = estimateRemainingMs(record, elapsedMs);
  const events = record.events.slice(-RECENT_EVENT_LIMIT);
  const lastEvent = events[events.length - 1];

  return {
    id: record.id,
    url: record.url,
    status: record.status,
    uiStatus,
    currentStageLabel: buildCurrentStageLabel(record, currentRun),
    progress: record.progress,
    ...(currentRun ? { currentRun: toProgressCurrentRun(currentRun) } : {}),
    ...(record.startedAt ? { startedAt: record.startedAt } : {}),
    updatedAt: record.updatedAt,
    finishedAt,
    ...(record.cancelRequestedAt ? { cancelRequestedAt: record.cancelRequestedAt } : {}),
    ...(elapsedMs !== undefined ? { elapsedMs } : {}),
    ...(estimatedRemainingMs !== undefined ? { estimatedRemainingMs } : {}),
    ...(lastEvent ? { lastEvent } : {}),
    events,
    errors: record.errors,
  };
}

export function buildAnalysisListItem(record: AnalysisRecord): AnalysisListItem {
  const summary = buildQuickSummary(record);

  return {
    id: record.id,
    url: record.url,
    requestedStrategy: record.requestedStrategy,
    strategies: record.strategies,
    runsPerStrategy: record.runsPerStrategy,
    status: record.status,
    uiStatus: getAnalysisUiStatus(record.status, record.cancelRequestedAt),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...(record.startedAt ? { startedAt: record.startedAt } : {}),
    ...(record.finishedAt ? { finishedAt: record.finishedAt } : {}),
    ...(record.completedAt ? { completedAt: record.completedAt } : {}),
    ...(record.durationMs !== undefined ? { durationMs: record.durationMs } : {}),
    ...(record.cancelRequestedAt ? { cancelRequestedAt: record.cancelRequestedAt } : {}),
    progress: record.progress,
    errorCount: record.errors.length,
    summary,
  };
}

export function getAnalysisUiStatus(status: AnalysisStatus, cancelRequestedAt?: string): AnalysisUiStatus {
  if (cancelRequestedAt && (status === 'pending' || status === 'running')) {
    return { code: 'cancelling', label: 'Cancelando', color: 'yellow' };
  }

  switch (status) {
    case 'pending':
      return { code: 'pending', label: 'Em fila', color: 'yellow' };
    case 'running':
      return { code: 'running', label: 'Executando', color: 'blue' };
    case 'completed':
      return { code: 'completed', label: 'Concluida', color: 'green' };
    case 'failed':
      return { code: 'failed', label: 'Falhou', color: 'red' };
    case 'cancelled':
      return { code: 'cancelled', label: 'Cancelada', color: 'gray' };
  }
}

function buildQuickSummary(record: AnalysisRecord): AnalysisQuickSummary {
  const successfulRuns = record.runs.filter((run) => run.status === 'completed' && run.metrics);
  const failedRuns = record.runs.filter((run) => run.status === 'failed').length;
  const performanceAvg = getAverageMetricValue(successfulRuns, 'performance');
  const accessibilityAvg = getAverageMetricValue(successfulRuns, 'accessibility');
  const seoAvg = getAverageMetricValue(successfulRuns, 'seo');
  const lcpAvgMs = getAverageMetricValue(successfulRuns, 'lcpMs');

  return {
    ...(performanceAvg !== undefined ? { performanceAvg } : {}),
    ...(accessibilityAvg !== undefined ? { accessibilityAvg } : {}),
    ...(seoAvg !== undefined ? { seoAvg } : {}),
    ...(lcpAvgMs !== undefined ? { lcpAvgMs } : {}),
    successfulRuns: successfulRuns.length,
    failedRuns,
  };
}

function buildCurrentStageLabel(record: AnalysisRecord, currentRun?: AnalysisRunRecord): string {
  if (record.cancelRequestedAt && (record.status === 'pending' || record.status === 'running')) {
    return 'Cancelando analise';
  }

  if (record.status === 'pending') {
    return 'Analise aguardando execucao';
  }

  if (record.status === 'completed') {
    return 'Analise concluida';
  }

  if (record.status === 'failed') {
    return 'Analise finalizada com falhas';
  }

  if (record.status === 'cancelled') {
    return 'Analise cancelada';
  }

  if (!currentRun) {
    return 'Preparando analise';
  }

  const stepLabel = getStepLabel(currentRun.step);
  const strategyLabel = currentRun.strategy === 'mobile' ? 'mobile' : 'desktop';
  return `${stepLabel} ${strategyLabel} ${currentRun.runNumber} de ${record.runsPerStrategy}`;
}

function getStepLabel(step: AnalysisRunRecord['step']): string {
  switch (step) {
    case 'queued':
      return 'Aguardando analise';
    case 'requesting-pagespeed':
      return 'Executando analise';
    case 'saving-raw-result':
      return 'Salvando resultado bruto';
    case 'parsing-metrics':
      return 'Processando metricas';
    case 'completed':
      return 'Run concluida';
    case 'failed':
      return 'Run falhou';
    case 'cancelled':
      return 'Run cancelada';
  }
}

function toProgressCurrentRun(run: AnalysisRunRecord): ProgressCurrentRunView {
  return {
    id: run.id,
    strategy: run.strategy,
    runNumber: run.runNumber,
    status: run.status,
    step: run.step,
  };
}

function calculateElapsedMs(startedAt?: string, finishedAt?: string): number | undefined {
  if (!startedAt) {
    return undefined;
  }

  const startedMs = Date.parse(startedAt);
  const endMs = finishedAt ? Date.parse(finishedAt) : Date.now();

  if (!Number.isFinite(startedMs) || !Number.isFinite(endMs) || endMs < startedMs) {
    return undefined;
  }

  return endMs - startedMs;
}

function estimateRemainingMs(record: AnalysisRecord, elapsedMs?: number): number | undefined {
  if (isTerminalStatus(record.status)) {
    return 0;
  }

  const completedDurations = record.runs
    .map((run) => run.durationMs)
    .filter((duration): duration is number => typeof duration === 'number' && Number.isFinite(duration));

  const activeRunElapsed = getActiveRunElapsed(record);
  const baselineDurations = completedDurations.length > 0 ? completedDurations : activeRunElapsed !== undefined ? [activeRunElapsed] : [];

  if (baselineDurations.length === 0) {
    return undefined;
  }

  const averageRunDuration = baselineDurations.reduce((total, current) => total + current, 0) / baselineDurations.length;
  const remainingRuns = record.runs.filter((run) => run.status === 'pending' || run.status === 'running').length;

  if (remainingRuns === 0) {
    return 0;
  }

  const estimate = Math.round(averageRunDuration * remainingRuns);
  return elapsedMs !== undefined && estimate < 0 ? undefined : estimate;
}

function getActiveRunElapsed(record: AnalysisRecord): number | undefined {
  const activeRun = record.runs.find((run) => run.status === 'running');

  if (!activeRun?.startedAt) {
    return undefined;
  }

  return calculateElapsedMs(activeRun.startedAt);
}

function isTerminalStatus(status: AnalysisStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}
