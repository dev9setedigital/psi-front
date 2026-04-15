import path from 'node:path';

import { env } from '../config/env.js';
import {
  AnalysisEvent,
  AnalysisProgress,
  AnalysisRecord,
  AnalysisRunRecord,
  AnalysisStatus,
  AnalysisStorage,
  CreateAnalysisInput,
} from '../types/analysis.js';
import { Strategy } from '../types/pagespeed.js';

export function createAnalysisStorage(analysisId: string): AnalysisStorage {
  const rootDirAbsolute = path.join(env.analysisOutputDir, analysisId);

  return {
    rootDir: toRelative(rootDirAbsolute),
    metadataPath: toRelative(path.join(rootDirAbsolute, 'metadata.json')),
    resultsPath: toRelative(path.join(rootDirAbsolute, 'results.json')),
    rawDir: toRelative(path.join(rootDirAbsolute, 'raw')),
    eventsPath: toRelative(path.join(rootDirAbsolute, 'events.json')),
    summaryPath: toRelative(path.join(rootDirAbsolute, 'summary.json')),
  };
}

export function createAnalysisRecord(params: {
  id: string;
  input: CreateAnalysisInput;
  createdAt: string;
}): AnalysisRecord {
  const strategies = resolveStrategies(params.input.strategy);
  const totalRuns = strategies.length * params.input.runsPerStrategy;

  return {
    id: params.id,
    url: params.input.url,
    requestedStrategy: params.input.strategy,
    strategies,
    runsPerStrategy: params.input.runsPerStrategy,
    delayMs: params.input.delayMs,
    status: 'pending',
    createdAt: params.createdAt,
    updatedAt: params.createdAt,
    progress: {
      totalRuns,
      completedRuns: 0,
      failedRuns: 0,
      cancelledRuns: 0,
      pendingRuns: totalRuns,
      percentage: 0,
    },
    runs: createRunPlan(params.id, params.input.url, strategies, params.input.runsPerStrategy),
    errors: [],
    events: [],
    storage: createAnalysisStorage(params.id),
  };
}

export function normalizeAnalysisRecord(record: AnalysisRecord): AnalysisRecord {
  const storage = normalizeStorage(record.id, record.storage);
  const strategies = normalizeStrategies(record);
  const runs = normalizeRuns(record, strategies);
  const startedAt = record.startedAt;
  const finishedAt = record.finishedAt ?? record.completedAt;
  const durationMs = normalizeDurationMs(startedAt, finishedAt, record.durationMs);
  const progress = normalizeProgress(record.progress, runs);
  const completedAt = finishedAt ?? record.completedAt;

  return {
    ...record,
    strategies,
    delayMs: typeof record.delayMs === 'number' ? record.delayMs : 0,
    updatedAt: record.updatedAt ?? record.createdAt,
    ...(startedAt ? { startedAt } : {}),
    ...(finishedAt ? { finishedAt } : {}),
    ...(completedAt ? { completedAt } : {}),
    ...(durationMs !== undefined ? { durationMs } : {}),
    ...(record.cancelRequestedAt ? { cancelRequestedAt: record.cancelRequestedAt } : {}),
    errors: Array.isArray(record.errors) ? record.errors : [],
    events: normalizeEvents(record.events),
    progress,
    runs,
    storage,
  };
}

export function appendAnalysisEvent(
  record: AnalysisRecord,
  event: Omit<AnalysisEvent, 'at'> & { at?: string },
): AnalysisEvent {
  const created: AnalysisEvent = {
    ...event,
    at: event.at ?? new Date().toISOString(),
  };
  record.events.push(created);
  return created;
}

export function setAnalysisFinished(record: AnalysisRecord, status: Extract<AnalysisStatus, 'completed' | 'failed' | 'cancelled'>): void {
  const finishedAt = new Date().toISOString();
  record.status = status;
  record.finishedAt = finishedAt;
  record.completedAt = finishedAt;
  const durationMs = normalizeDurationMs(record.startedAt, finishedAt, record.durationMs);
  if (durationMs !== undefined) {
    record.durationMs = durationMs;
  } else {
    delete record.durationMs;
  }
}

export function setRunFinished(
  run: AnalysisRunRecord,
  status: Extract<AnalysisStatus, 'completed' | 'failed' | 'cancelled'>,
): void {
  const finishedAt = new Date().toISOString();
  run.status = status;
  run.step = status === 'completed' ? 'completed' : status === 'cancelled' ? 'cancelled' : 'failed';
  run.finishedAt = finishedAt;
  run.completedAt = finishedAt;
  const durationMs = normalizeDurationMs(run.startedAt, finishedAt, run.durationMs);
  if (durationMs !== undefined) {
    run.durationMs = durationMs;
  } else {
    delete run.durationMs;
  }
}

export function recalculateProgress(record: AnalysisRecord): AnalysisProgress {
  const completedRuns = record.runs.filter((run) => run.status === 'completed').length;
  const failedRuns = record.runs.filter((run) => run.status === 'failed').length;
  const cancelledRuns = record.runs.filter((run) => run.status === 'cancelled').length;
  const pendingRuns = record.runs.filter((run) => run.status === 'pending').length;
  const activeRun = record.runs.find((run) => run.status === 'running') ?? record.runs.find((run) => run.status === 'pending');
  const terminalRuns = completedRuns + failedRuns + cancelledRuns;

  const nextProgress: AnalysisProgress = {
    totalRuns: record.runs.length,
    completedRuns,
    failedRuns,
    cancelledRuns,
    pendingRuns,
    percentage: record.runs.length === 0 ? 0 : Math.round((terminalRuns / record.runs.length) * 100),
  };

  if (activeRun) {
    nextProgress.currentRun = activeRun.runNumber;
    nextProgress.currentStrategy = activeRun.strategy;
    nextProgress.currentStep = activeRun.step;
  }

  record.progress = nextProgress;
  return nextProgress;
}

export function getCurrentRun(record: AnalysisRecord): AnalysisRunRecord | undefined {
  return record.runs.find((run) => run.status === 'running') ?? record.runs.find((run) => run.status === 'pending');
}

function normalizeStorage(id: string, storage: AnalysisStorage | undefined): AnalysisStorage {
  const fallback = createAnalysisStorage(id);

  if (!storage) {
    return fallback;
  }

  return {
    rootDir: storage.rootDir || fallback.rootDir,
    metadataPath: storage.metadataPath || fallback.metadataPath,
    resultsPath: storage.resultsPath || fallback.resultsPath,
    rawDir: storage.rawDir || fallback.rawDir,
    eventsPath: storage.eventsPath || fallback.eventsPath,
    summaryPath: storage.summaryPath || fallback.summaryPath,
  };
}

function normalizeStrategies(record: AnalysisRecord): Strategy[] {
  if (Array.isArray(record.strategies) && record.strategies.length > 0) {
    return record.strategies;
  }

  return resolveStrategies(record.requestedStrategy);
}

function normalizeRuns(record: AnalysisRecord, strategies: Strategy[]): AnalysisRunRecord[] {
  if (!Array.isArray(record.runs) || record.runs.length === 0) {
    return createRunPlan(record.id, record.url, strategies, record.runsPerStrategy);
  }

  return record.runs.map((run) => {
    const finishedAt = run.finishedAt ?? run.completedAt;
    const durationMs = normalizeDurationMs(run.startedAt, finishedAt, run.durationMs);

    return {
      ...run,
      ...(finishedAt ? { finishedAt } : {}),
      ...(finishedAt ? { completedAt: finishedAt } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
    };
  });
}

function normalizeEvents(events: AnalysisRecord['events'] | undefined): AnalysisEvent[] {
  if (!Array.isArray(events)) {
    return [];
  }

  return events
    .filter((event): event is AnalysisEvent => Boolean(event && typeof event.type === 'string' && typeof event.message === 'string'))
    .sort((left, right) => left.at.localeCompare(right.at));
}

function normalizeProgress(progress: AnalysisProgress | undefined, runs: AnalysisRunRecord[]): AnalysisProgress {
  const baseRecord = {
    runs,
    progress: progress ?? {
      totalRuns: runs.length,
      completedRuns: 0,
      failedRuns: 0,
      cancelledRuns: 0,
      pendingRuns: runs.length,
      percentage: 0,
    },
  } as AnalysisRecord;

  return recalculateProgress(baseRecord);
}

function createRunPlan(
  analysisId: string,
  url: string,
  strategies: Strategy[],
  runsPerStrategy: number,
): AnalysisRecord['runs'] {
  const runs: AnalysisRecord['runs'] = [];

  for (const strategy of strategies) {
    for (let runNumber = 1; runNumber <= runsPerStrategy; runNumber += 1) {
      runs.push({
        id: `${analysisId}:${strategy}:${runNumber}`,
        strategy,
        runNumber,
        status: 'pending',
        step: 'queued',
        testedUrl: url,
      });
    }
  }

  return runs;
}

function resolveStrategies(strategy: AnalysisRecord['requestedStrategy']): Strategy[] {
  return strategy === 'both' ? ['mobile', 'desktop'] : [strategy];
}

function normalizeDurationMs(startedAt?: string, finishedAt?: string, currentDurationMs?: number): number | undefined {
  if (typeof currentDurationMs === 'number' && Number.isFinite(currentDurationMs)) {
    return currentDurationMs;
  }

  if (!startedAt || !finishedAt) {
    return undefined;
  }

  const startedMs = Date.parse(startedAt);
  const finishedMs = Date.parse(finishedAt);

  if (!Number.isFinite(startedMs) || !Number.isFinite(finishedMs) || finishedMs < startedMs) {
    return undefined;
  }

  return finishedMs - startedMs;
}

function toRelative(targetPath: string): string {
  return path.relative(process.cwd(), targetPath) || '.';
}
