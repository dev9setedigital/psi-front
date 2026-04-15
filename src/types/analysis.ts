import { Strategy, StrategyInput } from './pagespeed.js';

export type AnalysisStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export type AnalysisRunStep =
  | 'queued'
  | 'requesting-pagespeed'
  | 'saving-raw-result'
  | 'parsing-metrics'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type AnalysisUiColor = 'gray' | 'blue' | 'green' | 'red' | 'yellow';
export type AnalysisUiStatusCode = AnalysisStatus | 'cancelling';

export interface AnalysisUiStatus {
  code: AnalysisUiStatusCode;
  label: string;
  color: AnalysisUiColor;
}

export interface AnalysisRunMetrics {
  performance?: number;
  accessibility?: number;
  bestPractices?: number;
  seo?: number;
  fcpMs?: number;
  lcpMs?: number;
  tbtMs?: number;
  cls?: number;
  inpMs?: number;
  ttfbMs?: number;
  speedIndexMs?: number;
}

export type NumericMetricKey = keyof AnalysisRunMetrics;

export interface ParsedRunResult {
  testedUrl: string;
  finalUrl?: string;
  fetchTime?: string;
  reportUrl: string;
  metrics: AnalysisRunMetrics;
}

export type AnalysisEventType =
  | 'analysis-created'
  | 'analysis-queued'
  | 'analysis-started'
  | 'run-started'
  | 'pagespeed-requested'
  | 'raw-saved'
  | 'metrics-parsed'
  | 'run-completed'
  | 'run-failed'
  | 'analysis-completed'
  | 'analysis-failed'
  | 'analysis-cancel-requested'
  | 'analysis-cancelled';

export interface AnalysisEvent {
  type: AnalysisEventType;
  message: string;
  at: string;
  runId?: string;
  strategy?: Strategy;
  runNumber?: number;
}

export interface AnalysisRunRecord {
  id: string;
  strategy: Strategy;
  runNumber: number;
  status: AnalysisStatus;
  step: AnalysisRunStep;
  testedUrl: string;
  startedAt?: string;
  finishedAt?: string;
  completedAt?: string;
  durationMs?: number;
  finalUrl?: string;
  fetchTime?: string;
  reportUrl?: string;
  rawResultPath?: string;
  metrics?: AnalysisRunMetrics;
  error?: string;
}

export interface AnalysisProgress {
  totalRuns: number;
  completedRuns: number;
  failedRuns: number;
  cancelledRuns: number;
  pendingRuns: number;
  percentage: number;
  currentRun?: number;
  currentStrategy?: Strategy;
  currentStep?: AnalysisRunStep;
}

export interface AnalysisStorage {
  rootDir: string;
  metadataPath: string;
  resultsPath: string;
  rawDir: string;
  eventsPath: string;
  summaryPath: string;
}

export interface AnalysisRecord {
  id: string;
  url: string;
  requestedStrategy: StrategyInput;
  strategies: Strategy[];
  runsPerStrategy: number;
  delayMs: number;
  status: AnalysisStatus;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
  completedAt?: string;
  durationMs?: number;
  cancelRequestedAt?: string;
  progress: AnalysisProgress;
  runs: AnalysisRunRecord[];
  errors: string[];
  events: AnalysisEvent[];
  storage: AnalysisStorage;
}

export interface AnalysisActionLinks {
  pollUrl: string;
  resultsUrl: string;
  dashboardUrl: string;
  cancelUrl: string;
}

export interface AnalysisCreationPayload extends AnalysisActionLinks {
  message: string;
  analysisId: string;
  status: AnalysisStatus;
  nextScreen: 'running' | 'dashboard';
  analysis: AnalysisRecord;
}

export interface AnalysisQuickSummary {
  performanceAvg?: number;
  accessibilityAvg?: number;
  seoAvg?: number;
  lcpAvgMs?: number;
  successfulRuns: number;
  failedRuns: number;
}

export interface AnalysisListItem {
  id: string;
  url: string;
  requestedStrategy: StrategyInput;
  strategies: Strategy[];
  runsPerStrategy: number;
  status: AnalysisStatus;
  uiStatus: AnalysisUiStatus;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
  completedAt?: string;
  durationMs?: number;
  cancelRequestedAt?: string;
  progress: AnalysisProgress;
  errorCount: number;
  summary: AnalysisQuickSummary;
}

export interface ListAnalysesQuery {
  page: number;
  limit: number;
  search?: string;
  status?: AnalysisStatus;
  strategy?: Strategy | 'both';
  sortField: 'createdAt' | 'updatedAt' | 'finishedAt' | 'status' | 'performance';
  sortDirection: 'asc' | 'desc';
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface AnalysisListResponse {
  items: AnalysisListItem[];
  pagination: PaginationMeta;
}

export interface RunAnalysisRequestBody {
  url: string;
  strategy?: StrategyInput;
  delayMs?: number;
}

export interface RunBatchAnalysisRequestBody extends RunAnalysisRequestBody {
  runs: number;
}

export interface CreateAnalysisInput {
  url: string;
  strategy: StrategyInput;
  runsPerStrategy: number;
  delayMs: number;
}

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface MetricAggregate {
  min: number;
  max: number;
  average: number;
  median: number;
}

export interface MetricsSummary {
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  cancelledRuns: number;
  metrics: Partial<Record<NumericMetricKey, MetricAggregate>>;
}

export interface StrategyMetricsSummary extends MetricsSummary {
  strategy: Strategy;
}

export interface AnalysisResultsPayload {
  analysisId: string;
  status: AnalysisStatus;
  url: string;
  requestedStrategy: StrategyInput;
  strategies: Strategy[];
  runsPerStrategy: number;
  delayMs: number;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  completedAt?: string;
  durationMs?: number;
  progress: AnalysisProgress;
  overall: MetricsSummary;
  byStrategy: Record<Strategy, StrategyMetricsSummary | null>;
  runs: AnalysisRunRecord[];
  errors: string[];
}

export interface ProgressCurrentRunView {
  id: string;
  strategy: Strategy;
  runNumber: number;
  status: AnalysisStatus;
  step: AnalysisRunStep;
}

export interface AnalysisProgressPayload {
  id: string;
  url: string;
  status: AnalysisStatus;
  uiStatus: AnalysisUiStatus;
  currentStageLabel: string;
  progress: AnalysisProgress;
  currentRun?: ProgressCurrentRunView;
  startedAt?: string;
  updatedAt: string;
  finishedAt?: string | null;
  cancelRequestedAt?: string;
  elapsedMs?: number;
  estimatedRemainingMs?: number;
  lastEvent?: AnalysisEvent;
  events: AnalysisEvent[];
  errors: string[];
}

export interface DashboardMetricAggregate {
  avg: number;
  min: number;
  max: number;
  median: number;
  count: number;
  errorCount: number;
}

export interface MetricAggregationGroup {
  metrics: Partial<Record<NumericMetricKey, DashboardMetricAggregate>>;
  validRuns: number;
  errorRuns: number;
  cancelledRuns: number;
}

export interface StrategyDashboardSection extends MetricAggregationGroup {
  strategy: Strategy;
}

export interface DashboardChartPoint {
  label: string;
  runId: string;
  runNumber: number;
  strategy: Strategy;
  value: number;
}

export interface DashboardCharts {
  performanceByRun: DashboardChartPoint[];
  accessibilityByRun: DashboardChartPoint[];
  seoByRun: DashboardChartPoint[];
  lcpByRun: DashboardChartPoint[];
  tbtByRun: DashboardChartPoint[];
  clsByRun: DashboardChartPoint[];
  speedIndexByRun: DashboardChartPoint[];
}

export interface MetricComparison {
  metric: NumericMetricKey;
  mobileAvg: number;
  desktopAvg: number;
  delta: number;
  percentDelta?: number;
  winner: Strategy | 'tie';
}

export interface AnalysisInsight {
  type: 'warning' | 'positive' | 'info';
  severity: 'low' | 'medium' | 'high';
  metric?: NumericMetricKey;
  title: string;
  description: string;
  strategy?: Strategy | 'both';
}

export interface AnalysisDashboardPayload {
  id: string;
  url: string;
  status: AnalysisStatus;
  uiStatus: AnalysisUiStatus;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  cancelRequestedAt?: string;
  progress: AnalysisProgress;
  summary: {
    requestedStrategy: StrategyInput;
    strategies: Strategy[];
    runsPerStrategy: number;
    totalRuns: number;
    successfulRuns: number;
    failedRuns: number;
    cancelledRuns: number;
    errorCount: number;
  };
  overall: MetricAggregationGroup;
  byStrategy: Record<Strategy, StrategyDashboardSection | null>;
  charts: DashboardCharts;
  comparisons: MetricComparison[];
  insights: AnalysisInsight[];
  recentEvents: AnalysisEvent[];
  errors: string[];
}
