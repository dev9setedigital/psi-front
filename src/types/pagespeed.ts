export type Strategy = 'mobile' | 'desktop';

export type StrategyInput = Strategy | 'both';

export interface PageSpeedCategoryResult {
  score?: number | null;
}

export interface PageSpeedAuditDetails {
  type?: string;
  items?: Array<Record<string, unknown>>;
}

export interface PageSpeedAuditResult {
  id?: string;
  title?: string;
  description?: string;
  score?: number | null;
  scoreDisplayMode?: string;
  numericValue?: number | null;
  numericUnit?: string;
  warnings?: string | string[];
  details?: PageSpeedAuditDetails;
}

export interface LighthouseResult {
  requestedUrl?: string;
  finalUrl?: string;
  finalDisplayedUrl?: string;
  fetchTime?: string;
  categories?: {
    performance?: PageSpeedCategoryResult;
    accessibility?: PageSpeedCategoryResult;
    'best-practices'?: PageSpeedCategoryResult;
    seo?: PageSpeedCategoryResult;
  };
  audits?: Record<string, PageSpeedAuditResult | undefined>;
}

export interface PageSpeedApiError {
  code?: number;
  message?: string;
  status?: string;
}

export interface PageSpeedApiResponse {
  id?: string;
  error?: PageSpeedApiError;
  lighthouseResult?: LighthouseResult;
  [key: string]: unknown;
}
