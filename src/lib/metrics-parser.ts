import { AnalysisRunMetrics, ParsedRunResult } from '../types/analysis.js';
import { PageSpeedApiResponse, Strategy } from '../types/pagespeed.js';
import { round } from './file-system.js';

const REPORT_BASE_URL = 'https://pagespeed.web.dev/report';

export function parsePageSpeedMetrics(params: {
  testedUrl: string;
  strategy: Strategy;
  response: PageSpeedApiResponse;
}): ParsedRunResult {
  const lighthouse = params.response.lighthouseResult;
  const categories = lighthouse?.categories;
  const audits = lighthouse?.audits;
  const testedUrl =
    lighthouse?.requestedUrl ??
    (typeof params.response.id === 'string' && params.response.id.trim() ? params.response.id : params.testedUrl);
  const finalUrl = lighthouse?.finalDisplayedUrl ?? lighthouse?.finalUrl;
  const sourceUrl = finalUrl ?? testedUrl;
  const metrics: AnalysisRunMetrics = {};

  assignMetric(metrics, 'performance', normalizeScore(categories?.performance?.score));
  assignMetric(metrics, 'accessibility', normalizeScore(categories?.accessibility?.score));
  assignMetric(metrics, 'bestPractices', normalizeScore(categories?.['best-practices']?.score));
  assignMetric(metrics, 'seo', normalizeScore(categories?.seo?.score));
  assignMetric(metrics, 'fcpMs', getAuditMetric(audits, 'first-contentful-paint'));
  assignMetric(metrics, 'lcpMs', getAuditMetric(audits, 'largest-contentful-paint'));
  assignMetric(metrics, 'speedIndexMs', getAuditMetric(audits, 'speed-index'));
  assignMetric(metrics, 'tbtMs', getAuditMetric(audits, 'total-blocking-time'));
  assignMetric(metrics, 'cls', getAuditMetric(audits, 'cumulative-layout-shift'));
  assignMetric(metrics, 'inpMs', getAuditMetric(audits, 'interaction-to-next-paint'));
  assignMetric(
    metrics,
    'ttfbMs',
    getAuditMetric(audits, 'server-response-time') ??
      getAuditMetric(audits, 'network-server-latency') ??
      getAuditMetric(audits, 'document-latency'),
  );

  return {
    testedUrl,
    ...(finalUrl ? { finalUrl } : {}),
    ...(lighthouse?.fetchTime ? { fetchTime: lighthouse.fetchTime } : {}),
    reportUrl: buildPageSpeedReportUrl(sourceUrl, params.strategy),
    metrics,
  };
}

function buildPageSpeedReportUrl(url: string, strategy: Strategy): string {
  const query = new URLSearchParams({
    url,
    form_factor: strategy,
  });

  return `${REPORT_BASE_URL}?${query.toString()}`;
}

function normalizeScore(score?: number | null): number | undefined {
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    return undefined;
  }

  return round(score * 100, 2);
}

function getAuditMetric(
  audits: Record<string, { numericValue?: number | null } | undefined> | undefined,
  auditKey: string,
): number | undefined {
  const value = audits?.[auditKey]?.numericValue;

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined;
  }

  return round(value, 2);
}

function assignMetric<K extends keyof AnalysisRunMetrics>(
  metrics: AnalysisRunMetrics,
  key: K,
  value: AnalysisRunMetrics[K] | undefined,
): void {
  if (value !== undefined) {
    metrics[key] = value;
  }
}
