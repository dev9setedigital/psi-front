import { Router } from 'express';
import { cancelAnalysis, getAnalysisDashboard, getAnalysisById, getAnalysisProgress, getAnalysisResults, listAnalyses, runAnalysis, runBatchAnalysis, } from '../controllers/analysis.controller.js';
export const analysisRouter = Router();
analysisRouter.get('/', listAnalyses);
analysisRouter.post('/run', runAnalysis);
analysisRouter.post('/run-batch', runBatchAnalysis);
analysisRouter.post('/:id/cancel', cancelAnalysis);
analysisRouter.get('/:id/progress', getAnalysisProgress);
analysisRouter.get('/:id/dashboard', getAnalysisDashboard);
analysisRouter.get('/:id', getAnalysisById);
analysisRouter.get('/:id/results', getAnalysisResults);
//# sourceMappingURL=analysis.routes.js.map