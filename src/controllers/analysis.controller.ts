import { Request, Response } from 'express';

import { AppError } from '../lib/app-error.js';
import { buildAnalysisLinks } from '../lib/analysis-presentation.js';
import { analysisService } from '../services/analysis.service.js';

export async function listAnalyses(request: Request, response: Response): Promise<void> {
  const analyses = await analysisService.listAnalyses(request.query as Record<string, string | string[] | undefined>);

  response.json(analyses);
}

export async function runAnalysis(request: Request, response: Response): Promise<void> {
  const payload = await analysisService.startSingle(request.body);
  response.status(202).json(payload);
}

export async function runBatchAnalysis(request: Request, response: Response): Promise<void> {
  const payload = await analysisService.startBatch(request.body);
  response.status(202).json(payload);
}

export async function getAnalysisById(request: Request, response: Response): Promise<void> {
  const analysisId = request.params.id;
  const analysis = await analysisService.getAnalysis(assertParam(analysisId, 'id'));

  response.json(analysis);
}

export async function getAnalysisResults(request: Request, response: Response): Promise<void> {
  const analysisId = request.params.id;
  const results = await analysisService.getAnalysisResults(assertParam(analysisId, 'id'));
  const statusCode = results.status === 'pending' || results.status === 'running' ? 202 : 200;

  response.status(statusCode).json(results);
}

export async function getAnalysisProgress(request: Request, response: Response): Promise<void> {
  const analysisId = request.params.id;
  const progress = await analysisService.getAnalysisProgress(assertParam(analysisId, 'id'));
  const statusCode = progress.status === 'pending' || progress.status === 'running' ? 202 : 200;

  response.status(statusCode).json(progress);
}

export async function getAnalysisDashboard(request: Request, response: Response): Promise<void> {
  const analysisId = request.params.id;
  const dashboard = await analysisService.getAnalysisDashboard(assertParam(analysisId, 'id'));
  const statusCode = dashboard.status === 'pending' || dashboard.status === 'running' ? 202 : 200;

  response.status(statusCode).json(dashboard);
}

export async function cancelAnalysis(request: Request, response: Response): Promise<void> {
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

function assertParam(value: string | string[] | undefined, key: string): string {
  if (typeof value === 'string' && value.trim()) {
    return value;
  }

  throw new AppError(400, `Parametro de rota ausente: ${key}`);
}
