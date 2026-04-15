import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
export async function ensureDir(dirPath) {
    await mkdir(dirPath, { recursive: true });
}
export async function writeJsonFile(filePath, payload) {
    await ensureDir(path.dirname(filePath));
    await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}
export async function readJsonFile(filePath) {
    try {
        const content = await readFile(filePath, 'utf8');
        return JSON.parse(content);
    }
    catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
            return null;
        }
        throw error;
    }
}
export async function pathExists(targetPath) {
    try {
        await access(targetPath);
        return true;
    }
    catch {
        return false;
    }
}
export async function listDirectories(dirPath) {
    try {
        const entries = await readdir(dirPath, { withFileTypes: true });
        return entries
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name)
            .sort((left, right) => right.localeCompare(left));
    }
    catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
            return [];
        }
        throw error;
    }
}
export function formatRunNumber(runNumber) {
    return String(runNumber).padStart(2, '0');
}
export function resolveFromProject(targetPath) {
    return path.resolve(process.cwd(), targetPath);
}
export function toProjectRelativePath(targetPath) {
    const relativePath = path.relative(process.cwd(), targetPath);
    return relativePath === '' ? '.' : relativePath;
}
export function round(value, digits = 2) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
}
export function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
}
export async function sleep(ms) {
    if (ms <= 0) {
        return;
    }
    await new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}
//# sourceMappingURL=file-system.js.map