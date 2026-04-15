import { env } from '../config/env.js';
import { runPageSpeedTest } from '../lib/page-speed-client.js';
export class PageSpeedService {
    async runAnalysis(url, strategy, signal) {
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
//# sourceMappingURL=page-speed.service.js.map