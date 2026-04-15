import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { ensureDir, listDirectories, readJsonFile, resolveFromProject, writeJsonFile } from '../lib/file-system.js';
import { createAnalysisRecord, normalizeAnalysisRecord } from '../lib/analysis-record.js';
import { buildAnalysisListItem } from '../lib/analysis-presentation.js';
import { buildAnalysisResults } from '../lib/statistics.js';
export class AnalysisStoreService {
    analyses = new Map();
    async create(input) {
        const record = createAnalysisRecord({
            id: randomUUID(),
            input,
            createdAt: new Date().toISOString(),
        });
        this.analyses.set(record.id, record);
        await this.persist(record);
        return record;
    }
    async getById(id) {
        const cached = this.analyses.get(id);
        if (cached) {
            return cached;
        }
        const metadataPath = path.join(env.analysisOutputDir, id, 'metadata.json');
        const eventsPath = path.join(env.analysisOutputDir, id, 'events.json');
        const record = await readJsonFile(metadataPath);
        if (!record) {
            return null;
        }
        const events = await readJsonFile(eventsPath);
        const normalized = normalizeAnalysisRecord({
            ...record,
            ...(Array.isArray(events) ? { events } : {}),
        });
        this.analyses.set(id, normalized);
        return normalized;
    }
    async listAll() {
        await ensureDir(env.analysisOutputDir);
        const analysisDirectories = await listDirectories(env.analysisOutputDir);
        for (const directory of analysisDirectories) {
            if (this.analyses.has(directory)) {
                continue;
            }
            const metadataPath = path.join(env.analysisOutputDir, directory, 'metadata.json');
            const eventsPath = path.join(env.analysisOutputDir, directory, 'events.json');
            const record = await readJsonFile(metadataPath);
            if (!record) {
                continue;
            }
            const events = await readJsonFile(eventsPath);
            const normalized = normalizeAnalysisRecord({
                ...record,
                ...(Array.isArray(events) ? { events } : {}),
            });
            this.analyses.set(normalized.id, normalized);
        }
        return [...this.analyses.values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    }
    async listSummaries() {
        await ensureDir(env.analysisOutputDir);
        const analysisDirectories = await listDirectories(env.analysisOutputDir);
        const items = [];
        for (const directory of analysisDirectories) {
            const summaryPath = path.join(env.analysisOutputDir, directory, 'summary.json');
            const summary = await readJsonFile(summaryPath);
            if (summary) {
                items.push(summary);
                continue;
            }
            const record = await this.getById(directory);
            if (record) {
                items.push(buildAnalysisListItem(record));
            }
        }
        return items.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    }
    async save(record) {
        const normalized = normalizeAnalysisRecord({
            ...record,
            updatedAt: new Date().toISOString(),
        });
        this.analyses.set(normalized.id, normalized);
        await this.persist(normalized);
    }
    async persist(record) {
        const { events: _events, ...metadataPayload } = record;
        await Promise.all([
            writeJsonFile(resolveFromProject(record.storage.metadataPath), metadataPayload),
            writeJsonFile(resolveFromProject(record.storage.eventsPath), record.events),
            writeJsonFile(resolveFromProject(record.storage.summaryPath), buildAnalysisListItem(record)),
            writeJsonFile(resolveFromProject(record.storage.resultsPath), buildAnalysisResults(record)),
        ]);
    }
}
export const analysisStoreService = new AnalysisStoreService();
//# sourceMappingURL=analysis-store.service.js.map