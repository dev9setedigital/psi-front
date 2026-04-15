import { Request, Response } from 'express';

import { env } from '../config/env.js';

export function getHealth(_request: Request, response: Response): void {
  response.json({
    status: 'ok',
    service: 'pagespeed-analysis-backend',
    timestamp: new Date().toISOString(),
    analysisConcurrency: env.analysisConcurrency,
    hasPsiApiKey: Boolean(env.psiApiKey),
    outputDir: env.analysisOutputDir,
    legacyEnvFallbackPath: env.legacyEnvPath,
  });
}
