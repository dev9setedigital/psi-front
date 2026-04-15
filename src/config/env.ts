import path from 'node:path';

import { config as loadEnv } from 'dotenv';

const DEFAULT_LEGACY_PROJECT_DIR = '/home/dev/Documentos/dev9/pagespeed';
const DEFAULT_ANALYSIS_OUTPUT_DIR = 'storage/analyses';
const DEFAULT_PORT = 3000;
const DEFAULT_PSI_REQUEST_TIMEOUT_MS = 120000;
const DEFAULT_PSI_DELAY_MS = 0;
const DEFAULT_ANALYSIS_CONCURRENCY = 1;

const legacyEnvPath = path.join(DEFAULT_LEGACY_PROJECT_DIR, '.env');
const projectEnvPath = path.resolve(process.cwd(), '.env');
const projectLocalEnvPath = path.resolve(process.cwd(), '.env.local');

for (const envPath of [legacyEnvPath, projectEnvPath, projectLocalEnvPath]) {
  loadEnv({ path: envPath, override: false, quiet: true });
}

function readInteger(value: string | undefined, fallback: number, fieldName: string): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${fieldName} deve ser um inteiro maior ou igual a zero`);
  }

  return parsed;
}

function readPort(value: string | undefined, fallback: number): number {
  const port = readInteger(value, fallback, 'PORT');

  if (port <= 0 || port > 65535) {
    throw new Error('PORT deve estar entre 1 e 65535');
  }

  return port;
}

const analysisOutputDir = path.resolve(process.cwd(), process.env.ANALYSIS_OUTPUT_DIR ?? DEFAULT_ANALYSIS_OUTPUT_DIR);

export const env = {
  port: readPort(process.env.PORT, DEFAULT_PORT),
  psiApiKey: process.env.PSI_API_KEY?.trim() || undefined,
  psiRequestTimeoutMs: readInteger(
    process.env.PSI_REQUEST_TIMEOUT_MS,
    DEFAULT_PSI_REQUEST_TIMEOUT_MS,
    'PSI_REQUEST_TIMEOUT_MS',
  ),
  defaultDelayMs: readInteger(process.env.PSI_DELAY_MS_DEFAULT, DEFAULT_PSI_DELAY_MS, 'PSI_DELAY_MS_DEFAULT'),
  analysisConcurrency: readInteger(
    process.env.ANALYSIS_CONCURRENCY,
    DEFAULT_ANALYSIS_CONCURRENCY,
    'ANALYSIS_CONCURRENCY',
  ),
  analysisOutputDir,
  legacyEnvPath,
} as const;
