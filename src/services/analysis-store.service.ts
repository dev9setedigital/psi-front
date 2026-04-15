import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { env } from '../config/env.js';
import { ensureDir, listDirectories, readJsonFile, resolveFromProject, writeJsonFile } from '../lib/file-system.js';
import { createAnalysisRecord, normalizeAnalysisRecord } from '../lib/analysis-record.js';
import { buildAnalysisListItem } from '../lib/analysis-presentation.js';
import { buildAnalysisResults } from '../lib/statistics.js';
import { AnalysisListItem, AnalysisRecord, CreateAnalysisInput } from '../types/analysis.js';

export class AnalysisStoreService {
  private readonly analyses = new Map<string, AnalysisRecord>();

  async create(input: CreateAnalysisInput): Promise<AnalysisRecord> {
    const record = createAnalysisRecord({
      id: randomUUID(),
      input,
      createdAt: new Date().toISOString(),
    });

    this.analyses.set(record.id, record);
    await this.persist(record);
    return record;
  }

  async getById(id: string): Promise<AnalysisRecord | null> {
    const cached = this.analyses.get(id);
    if (cached) {
      return cached;
    }

    const metadataPath = path.join(env.analysisOutputDir, id, 'metadata.json');
    const eventsPath = path.join(env.analysisOutputDir, id, 'events.json');
    const record = await readJsonFile<AnalysisRecord>(metadataPath);

    if (!record) {
      return null;
    }

    const events = await readJsonFile<AnalysisRecord['events']>(eventsPath);
    const normalized = normalizeAnalysisRecord({
      ...record,
      ...(Array.isArray(events) ? { events } : {}),
    });
    this.analyses.set(id, normalized);
    return normalized;
  }

  async listAll(): Promise<AnalysisRecord[]> {
    await ensureDir(env.analysisOutputDir);
    const analysisDirectories = await listDirectories(env.analysisOutputDir);

    for (const directory of analysisDirectories) {
      if (this.analyses.has(directory)) {
        continue;
      }

      const metadataPath = path.join(env.analysisOutputDir, directory, 'metadata.json');
      const eventsPath = path.join(env.analysisOutputDir, directory, 'events.json');
      const record = await readJsonFile<AnalysisRecord>(metadataPath);

      if (!record) {
        continue;
      }

      const events = await readJsonFile<AnalysisRecord['events']>(eventsPath);
      const normalized = normalizeAnalysisRecord({
        ...record,
        ...(Array.isArray(events) ? { events } : {}),
      });
      this.analyses.set(normalized.id, normalized);
    }

    return [...this.analyses.values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async listSummaries(): Promise<AnalysisListItem[]> {
    await ensureDir(env.analysisOutputDir);
    const analysisDirectories = await listDirectories(env.analysisOutputDir);
    const items: AnalysisListItem[] = [];

    for (const directory of analysisDirectories) {
      const summaryPath = path.join(env.analysisOutputDir, directory, 'summary.json');
      const summary = await readJsonFile<AnalysisListItem>(summaryPath);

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

  async save(record: AnalysisRecord): Promise<void> {
    const normalized = normalizeAnalysisRecord({
      ...record,
      updatedAt: new Date().toISOString(),
    });

    this.analyses.set(normalized.id, normalized);
    await this.persist(normalized);
  }

  private async persist(record: AnalysisRecord): Promise<void> {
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
