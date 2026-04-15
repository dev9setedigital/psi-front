import { AppError } from './app-error.js';
import { CreateAnalysisInput, ListAnalysesQuery, ValidationIssue } from '../types/analysis.js';
import { AnalysisStatus } from '../types/analysis.js';
import { Strategy, StrategyInput } from '../types/pagespeed.js';

const MAX_BATCH_RUNS = 20;
const MAX_DELAY_MS = 60000;
const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 20;

type StartMode = 'single' | 'batch';

const VALID_ANALYSIS_STATUSES: AnalysisStatus[] = ['pending', 'running', 'completed', 'failed', 'cancelled'];
const VALID_STRATEGIES: StrategyInput[] = ['mobile', 'desktop', 'both'];

export function validateCreateAnalysisInput(payload: unknown, mode: StartMode, defaultDelayMs: number): CreateAnalysisInput {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'O corpo da requisicao deve ser um objeto JSON', {
      code: 'VALIDATION_ERROR',
      details: [{ field: 'body', message: 'Objeto JSON invalido' }],
    });
  }

  const body = payload as Record<string, unknown>;
  const issues: ValidationIssue[] = [];

  const url = parseUrl(body.url, issues);
  const strategy = parseStrategy(body.strategy, issues);
  const delayMs = parseDelayMs(body.delayMs, defaultDelayMs, issues);
  const runsPerStrategy = parseRuns(body.runs, mode, issues);

  if (issues.length > 0) {
    throw new AppError(400, 'Payload invalido para criacao da analise', {
      code: 'VALIDATION_ERROR',
      details: issues,
    });
  }

  return {
    url,
    strategy,
    delayMs,
    runsPerStrategy,
  };
}

export function parseListAnalysesQuery(query: Record<string, string | string[] | undefined>): ListAnalysesQuery {
  const issues: ValidationIssue[] = [];
  const page = parsePositiveInteger(query.page, 1, 'page', issues);
  const limit = parseLimit(query.limit, issues);
  const search = parseSearch(query.search, issues);
  const status = parseStatus(query.status, issues);
  const strategy = parseListStrategy(query.strategy, issues);
  const { field: sortField, direction: sortDirection } = parseSort(query.sort, issues);

  if (issues.length > 0) {
    throw new AppError(400, 'Query invalida para listagem de analises', {
      code: 'VALIDATION_ERROR',
      details: issues,
    });
  }

  return {
    page,
    limit,
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
    ...(strategy ? { strategy } : {}),
    sortField,
    sortDirection,
  };
}

function parseUrl(value: unknown, issues: ValidationIssue[]): string {
  if (typeof value !== 'string' || !value.trim()) {
    issues.push({ field: 'url', message: 'URL obrigatoria' });
    return '';
  }

  try {
    const parsed = new URL(value);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      issues.push({ field: 'url', message: 'A URL deve usar http ou https' });
    }

    return parsed.toString();
  } catch {
    issues.push({ field: 'url', message: 'URL invalida' });
    return '';
  }
}

function parseStrategy(value: unknown, issues: ValidationIssue[]): StrategyInput {
  if (value === undefined) {
    return 'mobile';
  }

  if (typeof value === 'string' && VALID_STRATEGIES.includes(value as StrategyInput)) {
    return value as StrategyInput;
  }

  issues.push({ field: 'strategy', message: 'Use mobile, desktop ou both' });
  return 'mobile';
}

function parseDelayMs(value: unknown, fallback: number, issues: ValidationIssue[]): number {
  if (value === undefined) {
    return fallback;
  }

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_DELAY_MS) {
    issues.push({
      field: 'delayMs',
      message: `delayMs deve ser um inteiro entre 0 e ${MAX_DELAY_MS}`,
    });
    return fallback;
  }

  return value;
}

function parseRuns(value: unknown, mode: StartMode, issues: ValidationIssue[]): number {
  if (mode === 'single') {
    if (value === undefined) {
      return 1;
    }

    if (value !== 1) {
      issues.push({ field: 'runs', message: 'Use /analysis/run-batch para valores acima de 1' });
    }

    return 1;
  }

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 2 || value > MAX_BATCH_RUNS) {
    issues.push({
      field: 'runs',
      message: `runs deve ser um inteiro entre 2 e ${MAX_BATCH_RUNS}`,
    });
    return 2;
  }

  return value;
}

function parsePositiveInteger(
  value: string | string[] | undefined,
  fallback: number,
  field: string,
  issues: ValidationIssue[],
): number {
  if (value === undefined) {
    return fallback;
  }

  if (typeof value !== 'string' || !value.trim()) {
    issues.push({ field, message: `${field} deve ser um inteiro positivo` });
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    issues.push({ field, message: `${field} deve ser um inteiro positivo` });
    return fallback;
  }

  return parsed;
}

function parseLimit(value: string | string[] | undefined, issues: ValidationIssue[]): number {
  const parsed = parsePositiveInteger(value, DEFAULT_PAGE_SIZE, 'limit', issues);

  if (parsed > MAX_PAGE_SIZE) {
    issues.push({ field: 'limit', message: `limit deve ser menor ou igual a ${MAX_PAGE_SIZE}` });
    return DEFAULT_PAGE_SIZE;
  }

  return parsed;
}

function parseSearch(value: string | string[] | undefined, issues: ValidationIssue[]): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    issues.push({ field: 'search', message: 'search deve ser uma string' });
    return undefined;
  }

  const normalized = value.trim().toLowerCase();
  return normalized ? normalized : undefined;
}

function parseStatus(value: string | string[] | undefined, issues: ValidationIssue[]): AnalysisStatus | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !value.trim()) {
    issues.push({ field: 'status', message: 'status invalido' });
    return undefined;
  }

  if (!VALID_ANALYSIS_STATUSES.includes(value as AnalysisStatus)) {
    issues.push({ field: 'status', message: `status deve ser um de: ${VALID_ANALYSIS_STATUSES.join(', ')}` });
    return undefined;
  }

  return value as AnalysisStatus;
}

function parseListStrategy(
  value: string | string[] | undefined,
  issues: ValidationIssue[],
): Strategy | 'both' | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !value.trim()) {
    issues.push({ field: 'strategy', message: 'strategy invalida' });
    return undefined;
  }

  if (!VALID_STRATEGIES.includes(value as StrategyInput)) {
    issues.push({ field: 'strategy', message: `strategy deve ser uma de: ${VALID_STRATEGIES.join(', ')}` });
    return undefined;
  }

  return value as StrategyInput;
}

function parseSort(
  value: string | string[] | undefined,
  issues: ValidationIssue[],
): {
  field: ListAnalysesQuery['sortField'];
  direction: ListAnalysesQuery['sortDirection'];
} {
  if (value === undefined) {
    return { field: 'createdAt', direction: 'desc' };
  }

  if (typeof value !== 'string' || !value.trim()) {
    issues.push({ field: 'sort', message: 'sort invalido' });
    return { field: 'createdAt', direction: 'desc' };
  }

  const [fieldRaw, directionRaw] = value.split(':');
  if (directionRaw !== undefined && directionRaw !== 'asc' && directionRaw !== 'desc') {
    issues.push({ field: 'sort', message: 'direcao de sort deve ser asc ou desc' });
  }
  const direction = directionRaw === 'asc' ? 'asc' : 'desc';

  switch (fieldRaw) {
    case 'createdAt':
    case 'updatedAt':
    case 'finishedAt':
    case 'status':
    case 'performance':
      return { field: fieldRaw, direction };
    case 'score':
      return { field: 'performance', direction };
    default:
      issues.push({ field: 'sort', message: 'campo de sort invalido' });
      return { field: 'createdAt', direction };
  }
}
