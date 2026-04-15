import { env } from '../config/env.js';
export function getHealth(_request, response) {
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
//# sourceMappingURL=health.controller.js.map