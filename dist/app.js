import express from 'express';
import { healthRouter } from './routes/health.routes.js';
import { analysisRouter } from './routes/analysis.routes.js';
import { AppError } from './lib/app-error.js';
export const app = express();
app.use(express.json());
app.use(healthRouter);
app.use('/analysis', analysisRouter);
app.use((_request, response) => {
    response.status(404).json({
        message: 'Rota nao encontrada',
    });
});
app.use((error, _request, response, _next) => {
    if (error instanceof AppError) {
        response.status(error.statusCode).json({
            message: error.message,
            ...(error.options?.code ? { code: error.options.code } : {}),
            ...(error.options?.details !== undefined ? { details: error.options.details } : {}),
        });
        return;
    }
    const message = error instanceof Error ? error.message : 'Erro interno no servidor';
    response.status(500).json({
        message,
        code: 'INTERNAL_SERVER_ERROR',
    });
});
//# sourceMappingURL=app.js.map