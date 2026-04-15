import { AppError } from '../lib/app-error.js';
import { buildAnalysisLinks } from '../lib/analysis-presentation.js';
import { analysisService } from '../services/analysis.service.js';
export async function listAnalyses(request, response) {
    const analyses = await analysisService.listAnalyses(request.query);
    response.json(analyses);
}
export async function runAnalysis(request, response) {
    const payload = await analysisService.startSingle(request.body);
    response.status(202).json(payload);
}
export async function runBatchAnalysis(request, response) {
    const payload = await analysisService.startBatch(request.body);
    response.status(202).json(payload);
}
export async function getAnalysisById(request, response) {
    const analysisId = request.params.id;
    const analysis = await analysisService.getAnalysis(assertParam(analysisId, 'id'));
    response.json(analysis);
}
export async function getAnalysisResults(request, response) {
    const analysisId = request.params.id;
    const results = await analysisService.getAnalysisResults(assertParam(analysisId, 'id'));
    const statusCode = results.status === 'pending' || results.status === 'running' ? 202 : 200;
    response.status(statusCode).json(results);
}
export async function getAnalysisProgress(request, response) {
    const analysisId = request.params.id;
    const progress = await analysisService.getAnalysisProgress(assertParam(analysisId, 'id'));
    const statusCode = progress.status === 'pending' || progress.status === 'running' ? 202 : 200;
    response.status(statusCode).json(progress);
}
export async function getAnalysisDashboard(request, response) {
    const analysisId = request.params.id;
    const dashboard = await analysisService.getAnalysisDashboard(assertParam(analysisId, 'id'));
    const statusCode = dashboard.status === 'pending' || dashboard.status === 'running' ? 202 : 200;
    response.status(statusCode).json(dashboard);
}
export async function cancelAnalysis(request, response) {
    const analysisId = request.params.id;
    const analysis = await analysisService.cancelAnalysis(assertParam(analysisId, 'id'));
    response.json({
        message: analysis.status === 'cancelled' ? 'Analise cancelada' : 'Solicitacao de cancelamento registrada',
        analysisId: analysis.id,
        status: analysis.status,
        ...buildAnalysisLinks(analysis.id),
        analysis,
    });
}
function assertParam(value, key) {
    if (typeof value === 'string' && value.trim()) {
        return value;
    }
    throw new AppError(400, `Parametro de rota ausente: ${key}`);
}
//# sourceMappingURL=analysis.controller.js.map