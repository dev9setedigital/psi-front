import path from 'node:path';
import { env } from '../config/env.js';
import { AppError } from '../lib/app-error.js';
import { appendAnalysisEvent, recalculateProgress, setAnalysisFinished, setRunFinished, } from '../lib/analysis-record.js';
import { buildAnalysisDashboard } from '../lib/dashboard.js';
import { ensureDir, formatRunNumber, resolveFromProject, sleep, toProjectRelativePath, writeJsonFile } from '../lib/file-system.js';
import { parsePageSpeedMetrics } from '../lib/metrics-parser.js';
import { PageSpeedRequestError } from '../lib/page-speed-error.js';
import { buildAnalysisProgressPayload, buildCreationPayload, } from '../lib/analysis-presentation.js';
import { buildAnalysisResults } from '../lib/statistics.js';
import { parseListAnalysesQuery, validateCreateAnalysisInput } from '../lib/analysis-validation.js';
import { analysisStoreService } from './analysis-store.service.js';
import { pageSpeedService } from './page-speed.service.js';
export class AnalysisService {
    queuedAnalysisIds = new Set();
    activeAnalysisIds = new Set();
    cancelRequestedIds = new Set();
    pendingQueue = [];
    activeAbortControllers = new Map();
    activeExecutions = 0;
    initializationPromise = null;
    async initialize() {
        if (!this.initializationPromise) {
            this.initializationPromise = this.bootstrap();
        }
        await this.initializationPromise;
    }
    async startSingle(payload) {
        return this.createAndQueueAnalysis(payload, 'single');
    }
    async startBatch(payload) {
        return this.createAndQueueAnalysis(payload, 'batch');
    }
    async getAnalysis(id) {
        await this.initialize();
        const record = await analysisStoreService.getById(id);
        if (!record) {
            throw new AppError(404, `Analise nao encontrada: ${id}`, {
                code: 'ANALYSIS_NOT_FOUND',
            });
        }
        return record;
    }
    async getAnalysisResults(id) {
        const record = await this.getAnalysis(id);
        return buildAnalysisResults(record);
    }
    async getAnalysisProgress(id) {
        const record = await this.getAnalysis(id);
        return buildAnalysisProgressPayload(record);
    }
    async getAnalysisDashboard(id) {
        const record = await this.getAnalysis(id);
        return buildAnalysisDashboard(record);
    }
    async listAnalyses(rawQuery) {
        await this.initialize();
        const query = parseListAnalysesQuery(rawQuery);
        const items = await analysisStoreService.listSummaries();
        const filtered = this.applyListFilters(items, query);
        const sorted = this.applyListSorting(filtered, query);
        const paginated = this.applyPagination(sorted, query);
        return paginated;
    }
    async cancelAnalysis(id) {
        await this.initialize();
        const record = await this.getAnalysis(id);
        if (this.isTerminalStatus(record.status)) {
            return record;
        }
        if (!record.cancelRequestedAt) {
            record.cancelRequestedAt = new Date().toISOString();
            this.addEvent(record, 'analysis-cancel-requested', 'Cancelamento solicitado pelo usuario');
        }
        this.cancelRequestedIds.add(record.id);
        if (record.status === 'pending') {
            this.removeFromQueue(record.id);
            this.cancelPendingRuns(record);
            setAnalysisFinished(record, 'cancelled');
            this.addEvent(record, 'analysis-cancelled', 'Analise cancelada antes de iniciar a execucao');
            recalculateProgress(record);
            await analysisStoreService.save(record);
            this.cancelRequestedIds.delete(record.id);
            return record;
        }
        const controller = this.activeAbortControllers.get(record.id);
        controller?.abort();
        await analysisStoreService.save(record);
        return record;
    }
    async createAndQueueAnalysis(payload, mode) {
        await this.initialize();
        const input = validateCreateAnalysisInput(payload, mode, env.defaultDelayMs);
        const record = await analysisStoreService.create(input);
        this.addEvent(record, 'analysis-created', `Analise criada para ${record.url}`);
        this.addEvent(record, 'analysis-queued', 'Analise enfileirada para execucao');
        recalculateProgress(record);
        await analysisStoreService.save(record);
        const snapshot = structuredClone(record);
        this.enqueueAnalysis(record.id);
        return buildCreationPayload(snapshot, mode === 'single' ? 'Analise enfileirada' : 'Analise em lote enfileirada');
    }
    async bootstrap() {
        const records = await analysisStoreService.listAll();
        let recoveredCount = 0;
        for (const record of records) {
            const shouldQueue = await this.recoverAnalysis(record);
            if (shouldQueue) {
                recoveredCount += 1;
                this.enqueueAnalysis(record.id);
            }
        }
        if (recoveredCount > 0) {
            console.log(`Recovered ${recoveredCount} pending analysis job(s) from JSON storage.`);
        }
    }
    async recoverAnalysis(record) {
        let changed = false;
        if (record.cancelRequestedAt && !this.isTerminalStatus(record.status)) {
            this.cancelPendingRuns(record);
            setAnalysisFinished(record, 'cancelled');
            this.addEvent(record, 'analysis-cancelled', 'Analise marcada como cancelada durante recuperacao');
            changed = true;
        }
        else {
            for (const run of record.runs) {
                if (run.status !== 'running') {
                    continue;
                }
                run.status = 'pending';
                run.step = 'queued';
                delete run.startedAt;
                delete run.finishedAt;
                delete run.completedAt;
                delete run.durationMs;
                delete run.error;
                changed = true;
            }
            if (record.status === 'running') {
                record.status = 'pending';
                delete record.finishedAt;
                delete record.completedAt;
                delete record.durationMs;
                this.addEvent(record, 'analysis-queued', 'Analise reenfileirada apos reinicio do processo');
                changed = true;
            }
        }
        recalculateProgress(record);
        if (changed) {
            await analysisStoreService.save(record);
        }
        return record.status === 'pending' && record.runs.some((run) => run.status === 'pending');
    }
    enqueueAnalysis(analysisId) {
        if (this.queuedAnalysisIds.has(analysisId) || this.activeAnalysisIds.has(analysisId)) {
            return;
        }
        this.pendingQueue.push(analysisId);
        this.queuedAnalysisIds.add(analysisId);
        queueMicrotask(() => {
            void this.drainQueue();
        });
    }
    removeFromQueue(analysisId) {
        this.queuedAnalysisIds.delete(analysisId);
        const nextQueue = this.pendingQueue.filter((id) => id !== analysisId);
        this.pendingQueue.length = 0;
        this.pendingQueue.push(...nextQueue);
    }
    async drainQueue() {
        while (this.activeExecutions < env.analysisConcurrency) {
            const nextAnalysisId = this.pendingQueue.shift();
            if (!nextAnalysisId) {
                return;
            }
            this.queuedAnalysisIds.delete(nextAnalysisId);
            this.activeAnalysisIds.add(nextAnalysisId);
            this.activeExecutions += 1;
            void this.executeAnalysis(nextAnalysisId).finally(() => {
                this.activeAnalysisIds.delete(nextAnalysisId);
                this.activeExecutions -= 1;
                void this.drainQueue();
            });
        }
    }
    async executeAnalysis(analysisId) {
        const record = await analysisStoreService.getById(analysisId);
        if (!record) {
            return;
        }
        if (record.cancelRequestedAt || this.cancelRequestedIds.has(record.id)) {
            this.cancelPendingRuns(record);
            setAnalysisFinished(record, 'cancelled');
            this.addEvent(record, 'analysis-cancelled', 'Analise cancelada antes de iniciar execucao');
            recalculateProgress(record);
            await analysisStoreService.save(record);
            this.cancelRequestedIds.delete(record.id);
            return;
        }
        const pendingRuns = record.runs.filter((run) => run.status === 'pending');
        if (pendingRuns.length === 0) {
            await this.finalizeIfNeeded(record);
            return;
        }
        record.status = 'running';
        record.startedAt ??= new Date().toISOString();
        delete record.finishedAt;
        delete record.completedAt;
        delete record.durationMs;
        this.addEvent(record, 'analysis-started', 'Execucao da analise iniciada');
        recalculateProgress(record);
        await analysisStoreService.save(record);
        for (const run of pendingRuns) {
            if (record.cancelRequestedAt || this.cancelRequestedIds.has(record.id)) {
                this.cancelPendingRuns(record);
                setAnalysisFinished(record, 'cancelled');
                this.addEvent(record, 'analysis-cancelled', 'Analise cancelada durante a execucao');
                recalculateProgress(record);
                await analysisStoreService.save(record);
                this.cancelRequestedIds.delete(record.id);
                return;
            }
            run.status = 'running';
            run.step = 'requesting-pagespeed';
            run.startedAt = new Date().toISOString();
            delete run.finishedAt;
            delete run.completedAt;
            delete run.durationMs;
            delete run.error;
            this.addEvent(record, 'run-started', `Run ${run.strategy} ${run.runNumber} iniciada`, run);
            this.addEvent(record, 'pagespeed-requested', `Solicitando PageSpeed para ${run.strategy} ${run.runNumber}`, run);
            recalculateProgress(record);
            await analysisStoreService.save(record);
            const abortController = new AbortController();
            this.activeAbortControllers.set(record.id, abortController);
            try {
                const rawResponse = await pageSpeedService.runAnalysis(record.url, run.strategy, abortController.signal);
                this.activeAbortControllers.delete(record.id);
                run.step = 'saving-raw-result';
                recalculateProgress(record);
                await analysisStoreService.save(record);
                const rawResultPathAbsolute = path.join(resolveFromProject(record.storage.rawDir), run.strategy, `run-${formatRunNumber(run.runNumber)}.json`);
                await ensureDir(path.dirname(rawResultPathAbsolute));
                await writeJsonFile(rawResultPathAbsolute, rawResponse);
                run.rawResultPath = toProjectRelativePath(rawResultPathAbsolute);
                this.addEvent(record, 'raw-saved', `Resultado bruto salvo para ${run.strategy} ${run.runNumber}`, run);
                run.step = 'parsing-metrics';
                recalculateProgress(record);
                await analysisStoreService.save(record);
                const parsed = parsePageSpeedMetrics({
                    testedUrl: record.url,
                    strategy: run.strategy,
                    response: rawResponse,
                });
                run.testedUrl = parsed.testedUrl;
                if (parsed.finalUrl) {
                    run.finalUrl = parsed.finalUrl;
                }
                if (parsed.fetchTime) {
                    run.fetchTime = parsed.fetchTime;
                }
                run.reportUrl = parsed.reportUrl;
                run.metrics = parsed.metrics;
                this.addEvent(record, 'metrics-parsed', `Metricas processadas para ${run.strategy} ${run.runNumber}`, run);
                setRunFinished(run, 'completed');
                this.addEvent(record, 'run-completed', `Run ${run.strategy} ${run.runNumber} concluida`, run);
            }
            catch (error) {
                this.activeAbortControllers.delete(record.id);
                if (this.isCancellationError(error) || record.cancelRequestedAt || this.cancelRequestedIds.has(record.id)) {
                    run.error = 'Analise cancelada pelo usuario';
                    setRunFinished(run, 'cancelled');
                    this.cancelPendingRuns(record);
                    setAnalysisFinished(record, 'cancelled');
                    this.addEvent(record, 'analysis-cancelled', 'Analise cancelada pelo usuario durante a execucao', run);
                    recalculateProgress(record);
                    await analysisStoreService.save(record);
                    this.cancelRequestedIds.delete(record.id);
                    return;
                }
                const message = error instanceof Error ? error.message : 'Falha inesperada durante a analise';
                run.error = message;
                setRunFinished(run, 'failed');
                record.errors.push(`[${run.strategy} run ${run.runNumber}] ${message}`);
                this.addEvent(record, 'run-failed', `Run ${run.strategy} ${run.runNumber} falhou: ${message}`, run);
            }
            recalculateProgress(record);
            await analysisStoreService.save(record);
            const isLastRun = run.id === pendingRuns[pendingRuns.length - 1]?.id;
            if (!isLastRun && !record.cancelRequestedAt && !this.cancelRequestedIds.has(record.id)) {
                await sleep(record.delayMs);
            }
        }
        await this.finalizeIfNeeded(record);
    }
    async finalizeIfNeeded(record) {
        if (this.isTerminalStatus(record.status)) {
            recalculateProgress(record);
            await analysisStoreService.save(record);
            this.cancelRequestedIds.delete(record.id);
            return;
        }
        const hasPendingOrRunningRuns = record.runs.some((run) => run.status === 'pending' || run.status === 'running');
        if (hasPendingOrRunningRuns) {
            recalculateProgress(record);
            await analysisStoreService.save(record);
            return;
        }
        const finalStatus = record.runs.some((run) => run.status === 'completed') ? 'completed' : record.runs.some((run) => run.status === 'cancelled') ? 'cancelled' : 'failed';
        setAnalysisFinished(record, finalStatus);
        this.addEvent(record, finalStatus === 'completed' ? 'analysis-completed' : finalStatus === 'cancelled' ? 'analysis-cancelled' : 'analysis-failed', finalStatus === 'completed'
            ? 'Analise concluida com sucesso'
            : finalStatus === 'cancelled'
                ? 'Analise cancelada'
                : 'Analise finalizada com falhas');
        recalculateProgress(record);
        await analysisStoreService.save(record);
        this.cancelRequestedIds.delete(record.id);
    }
    cancelPendingRuns(record) {
        for (const run of record.runs) {
            if (run.status !== 'pending') {
                continue;
            }
            run.status = 'cancelled';
            run.step = 'cancelled';
            run.finishedAt = new Date().toISOString();
            run.completedAt = run.finishedAt;
        }
    }
    isCancellationError(error) {
        return error instanceof PageSpeedRequestError && error.code === 'cancelled';
    }
    addEvent(record, type, message, run) {
        appendAnalysisEvent(record, {
            type,
            message,
            ...(run ? { runId: run.id, strategy: run.strategy, runNumber: run.runNumber } : {}),
        });
    }
    applyListFilters(items, query) {
        return items.filter((item) => {
            if (query.search && !item.url.toLowerCase().includes(query.search)) {
                return false;
            }
            if (query.status && item.status !== query.status) {
                return false;
            }
            if (query.strategy) {
                if (query.strategy === 'both' && item.requestedStrategy !== 'both') {
                    return false;
                }
                if (query.strategy !== 'both' && !item.strategies.includes(query.strategy)) {
                    return false;
                }
            }
            return true;
        });
    }
    applyListSorting(items, query) {
        const direction = query.sortDirection === 'asc' ? 1 : -1;
        const statusRank = {
            pending: 1,
            running: 2,
            failed: 3,
            cancelled: 4,
            completed: 5,
        };
        return [...items].sort((left, right) => {
            switch (query.sortField) {
                case 'status':
                    return (statusRank[left.status] - statusRank[right.status]) * direction;
                case 'updatedAt':
                    return left.updatedAt.localeCompare(right.updatedAt) * direction;
                case 'finishedAt':
                    return (left.finishedAt ?? '').localeCompare(right.finishedAt ?? '') * direction;
                case 'performance':
                    return ((left.summary.performanceAvg ?? -1) - (right.summary.performanceAvg ?? -1)) * direction;
                case 'createdAt':
                default:
                    return left.createdAt.localeCompare(right.createdAt) * direction;
            }
        });
    }
    applyPagination(items, query) {
        const totalItems = items.length;
        const totalPages = Math.max(1, Math.ceil(totalItems / query.limit));
        const page = Math.min(query.page, totalPages);
        const start = (page - 1) * query.limit;
        const pagedItems = items.slice(start, start + query.limit);
        return {
            items: pagedItems,
            pagination: {
                page,
                limit: query.limit,
                totalItems,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
        };
    }
    isTerminalStatus(status) {
        return status === 'completed' || status === 'failed' || status === 'cancelled';
    }
}
export const analysisService = new AnalysisService();
//# sourceMappingURL=analysis.service.js.map