import { env } from '../config/env.js';
import { runPageSpeedTest } from '../lib/page-speed-client.js';
import { PageSpeedApiResponse, Strategy } from '../types/pagespeed.js';

export class PageSpeedService {
  async runAnalysis(url: string, strategy: Strategy, signal?: AbortSignal): Promise<PageSpeedApiResponse> {
    return runPageSpeedTest({
      url,
      strategy,
      timeoutMs: env.psiRequestTimeoutMs,
      ...(signal ? { signal } : {}),
      ...(env.psiApiKey ? { apiKey: env.psiApiKey } : {}),
    });
  }
}

export const pageSpeedService = new PageSpeedService();
