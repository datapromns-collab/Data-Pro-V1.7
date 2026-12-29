import fs from 'fs';
import os from 'os';
import path from 'path';

type JsonRecord = Record<string, any>;

interface RecoveryStats {
  addedRecords: number;
  filledFields: number;
  backupsScanned: number;
  backupsSkipped: number;
  restoredIds: {
    sap: Set<string>;
    collections: Record<string, Set<string>>;
    tasks: Record<string, Set<string>>;
  };
}

const DAILY_BACKUP_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const HOURLY_BACKUP_MAX_AGE_MS = 48 * 60 * 60 * 1000;

function getBackupDirectories(): string[] {
  const configured = process.env.DATAPRO_BACKUP_DIRS;
  const directories = configured
    ? configured.split(path.delimiter).map((directory) => directory.trim()).filter(Boolean)
    : [
        path.join(os.homedir(), 'Videos', 'Tracicion', 'Diario'),
        path.join(os.homedir(), 'Videos', 'Tracicion', 'Respaldo'),
      ];

  return Array.from(new Set(directories.map((directory) => path.resolve(directory))));
}

function getBackupTimestamp(name: string): { cadence: 'Daily' | 'Hourly'; timestamp: number } | null {
  const match = /^DataPro-Active-(Daily|Hourly)-(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})-(\d{3})\.json$/.exec(name);
  if (!match) return null;

  const [, cadence, year, month, day, hour, minute, second, millisecond] = match;
  return {
    cadence: cadence as 'Daily' | 'Hourly',
    timestamp: new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
      Number(millisecond),
    ).getTime(),
  };
}

async function findBackupFiles(): Promise<string[]> {
  const now = Date.now();
  const backups: Array<{ path: string; timestamp: number }> = [];

  for (const directory of getBackupDirectories()) {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(directory, { withFileTypes: true });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') continue;
      console.warn('[DB][RECOVERY][BACKUP][WARN] Unable to inspect backup directory', directory, error);
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const backup = getBackupTimestamp(entry.name);
      if (!backup || backup.timestamp > now) continue;

      const maxAge = backup.cadence === 'Daily'
        ? DAILY_BACKUP_MAX_AGE_MS
        : HOURLY_BACKUP_MAX_AGE_MS;
      if (now - backup.timestamp > maxAge) continue;

      backups.push({
        path: path.join(directory, entry.name),
        timestamp: backup.timestamp,
      });
    }
  }

  return backups
    .sort((left, right) => right.timestamp - left.timestamp)
    .map((backup) => backup.path);
}

function getDeletedIds(root: JsonRecord, pathParts: string[]): Set<string> {
  if (pathParts[0] === 'ordenesSap') {
    const deletedIds = Array.isArray(root._deletedOrdenesSapIds) ? root._deletedOrdenesSapIds : [];
    return new Set(deletedIds.map(String));
  }

  if (pathParts[0] === 'planner' && pathParts[1] === 'weeks' && pathParts[3] === 'tasks') {
    const weekStart = pathParts[2];
    const deletedIds = root.planner?.weeks?.[weekStart]?.deletedTaskIds;
    return new Set((Array.isArray(deletedIds) ? deletedIds : []).map(String));
  }

  if (pathParts[0] === 'collections' && pathParts[1]) {
    const deletedByKey = root.deletedIds?.[pathParts[1]];
    if (!deletedByKey || typeof deletedByKey !== 'object' || Array.isArray(deletedByKey)) {
      return new Set();
    }

    return new Set(Object.values(deletedByKey).flatMap((ids) => Array.isArray(ids) ? ids.map(String) : []));
  }

  return new Set();
}

function isDeleted(id: unknown, pathParts: string[], current: JsonRecord, backup: JsonRecord): boolean {
  if (id == null) return false;
  const key = String(id);
  return getDeletedIds(current, pathParts).has(key) || getDeletedIds(backup, pathParts).has(key);
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

function isSetLikeField(pathParts: string[]): boolean {
  const field = pathParts[pathParts.length - 1] ?? '';
  return pathParts[0] === 'deletedIds' ||
    field === '_deletedOrdenesSapIds' ||
    field === 'deletedTaskIds' ||
    field === '_deletedIds';
}

function recordRestoredId(id: unknown, pathParts: string[], stats: RecoveryStats): void {
  if (id == null) return;
  const key = String(id);

  if (pathParts[0] === 'ordenesSap' && pathParts.length === 1) {
    stats.restoredIds.sap.add(key);
  } else if (pathParts[0] === 'collections' && pathParts[1] && pathParts.length === 2) {
    const namespace = pathParts[1];
    stats.restoredIds.collections[namespace] ??= new Set<string>();
    stats.restoredIds.collections[namespace].add(key);
  } else if (
    pathParts[0] === 'planner' &&
    pathParts[1] === 'weeks' &&
    pathParts[3] === 'tasks' &&
    pathParts.length === 4
  ) {
    const weekStart = pathParts[2];
    stats.restoredIds.tasks[weekStart] ??= new Set<string>();
    stats.restoredIds.tasks[weekStart].add(key);
  }
}

function mergeMissing(
  currentValue: any,
  backupValue: any,
  pathParts: string[],
  currentRoot: JsonRecord,
  backupRoot: JsonRecord,
  stats: RecoveryStats,
): any {
  if (isBlank(currentValue)) {
    if (isBlank(backupValue)) return currentValue;
    if (!backupValue || typeof backupValue !== 'object') stats.filledFields += 1;
    return restoreMissing(backupValue, pathParts, currentRoot, backupRoot, stats);
  }

  if (Array.isArray(currentValue) && Array.isArray(backupValue)) {
    if (isSetLikeField(pathParts)) {
      const merged = new Set([...currentValue, ...backupValue].map(String));
      const next = Array.from(merged);
      if (next.length > currentValue.length) stats.filledFields += next.length - currentValue.length;
      return next;
    }

    const hasRecordIds = [...currentValue, ...backupValue].some(
      (item) => item && typeof item === 'object' && !Array.isArray(item) && item.id != null,
    );
    if (hasRecordIds) {
      const next = currentValue.slice();
      const byId = new Map<string, number>();
      next.forEach((item, index) => {
        if (item?.id != null && !byId.has(String(item.id))) byId.set(String(item.id), index);
      });

      for (const item of backupValue) {
        if (!item || typeof item !== 'object' || item.id == null || isDeleted(item.id, pathParts, currentRoot, backupRoot)) {
          continue;
        }

        const existingIndex = byId.get(String(item.id));
        if (existingIndex === undefined) {
          next.push(restoreMissing(item, pathParts, currentRoot, backupRoot, stats));
          byId.set(String(item.id), next.length - 1);
          stats.addedRecords += 1;
          recordRestoredId(item.id, pathParts, stats);
        } else {
          next[existingIndex] = mergeMissing(
            next[existingIndex],
            item,
            pathParts,
            currentRoot,
            backupRoot,
            stats,
          );
        }
      }

      return next;
    }

    const next = currentValue.slice();
    for (let index = 0; index < backupValue.length; index += 1) {
      if (index >= next.length) {
        next.push(restoreMissing(backupValue[index], [...pathParts, String(index)], currentRoot, backupRoot, stats));
      } else {
        next[index] = mergeMissing(
          next[index],
          backupValue[index],
          [...pathParts, String(index)],
          currentRoot,
          backupRoot,
          stats,
        );
      }
    }
    return next;
  }

  if (
    currentValue && backupValue &&
    typeof currentValue === 'object' && typeof backupValue === 'object' &&
    !Array.isArray(currentValue) && !Array.isArray(backupValue)
  ) {
    const next = { ...currentValue };
    for (const [key, backupChild] of Object.entries(backupValue)) {
      next[key] = Object.prototype.hasOwnProperty.call(next, key)
        ? mergeMissing(next[key], backupChild, [...pathParts, key], currentRoot, backupRoot, stats)
        : mergeMissing(undefined, backupChild, [...pathParts, key], currentRoot, backupRoot, stats);
    }
    return next;
  }

  return currentValue;
}

function removeNewlyRestoredDeletedRows(
  value: any,
  pathParts: string[],
  root: JsonRecord,
  stats: RecoveryStats,
): { value: any; removed: number } {
  if (Array.isArray(value)) {
    const restoredIds = pathParts[0] === 'ordenesSap' && pathParts.length === 1
      ? stats.restoredIds.sap
      : pathParts[0] === 'collections' && pathParts[1] && pathParts.length === 2
        ? stats.restoredIds.collections[pathParts[1]]
        : pathParts[0] === 'planner' && pathParts[1] === 'weeks' && pathParts[3] === 'tasks' && pathParts.length === 4
          ? stats.restoredIds.tasks[pathParts[2]]
          : undefined;
    const deletedIds = restoredIds ? getDeletedIds(root, pathParts) : new Set<string>();
    let removed = 0;
    const kept = value.filter((item) => {
      if (item?.id == null || !restoredIds?.has(String(item.id)) || !deletedIds.has(String(item.id))) {
        return true;
      }
      removed += 1;
      return false;
    });

    const next = kept.map((item, index) => {
      const result = removeNewlyRestoredDeletedRows(item, [...pathParts, String(index)], root, stats);
      removed += result.removed;
      return result.value;
    });
    return { value: next, removed };
  }

  if (value && typeof value === 'object') {
    const next: JsonRecord = { ...value };
    let removed = 0;
    for (const [key, child] of Object.entries(value)) {
      const result = removeNewlyRestoredDeletedRows(child, [...pathParts, key], root, stats);
      next[key] = result.value;
      removed += result.removed;
    }
    return { value: next, removed };
  }

  return { value, removed: 0 };
}

function restoreMissing(
  backupValue: any,
  pathParts: string[],
  currentRoot: JsonRecord,
  backupRoot: JsonRecord,
  stats: RecoveryStats,
): any {
  if (Array.isArray(backupValue)) {
    return mergeMissing([], backupValue, pathParts, currentRoot, backupRoot, stats);
  }
  if (backupValue && typeof backupValue === 'object') {
    return mergeMissing({}, backupValue, pathParts, currentRoot, backupRoot, stats);
  }
  return backupValue;
}

function parseData(raw: string, label: string): JsonRecord {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} must contain a JSON object at the root`);
  }
  return parsed;
}

function getFileSignature(targetPath: string): string {
  const stat = fs.statSync(targetPath, { bigint: true });
  return `${stat.mtimeNs}:${stat.ctimeNs}:${stat.size}`;
}

async function writeAtomically(targetPath: string, contents: string): Promise<void> {
  const temporaryPath = `${targetPath}.${process.pid}.${Date.now()}.recovery.tmp`;
  try {
    await fs.promises.writeFile(temporaryPath, contents, { encoding: 'utf8', flag: 'wx' });
    await fs.promises.rename(temporaryPath, targetPath);
  } finally {
    try {
      await fs.promises.unlink(temporaryPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.warn('[DB][RECOVERY][TEMP][WARN] Unable to remove recovery temp file', temporaryPath, error);
      }
    }
  }
}

export async function restoreMissingDataFromBackups(
  targetPath = path.join(process.cwd(), 'data.json'),
): Promise<void> {
  if (!fs.existsSync(targetPath)) {
    console.warn('[DB][RECOVERY][WARN] Data file not found; backup merge skipped', targetPath);
    return;
  }

  let current: JsonRecord;
  let initialSignature: string;
  try {
    initialSignature = getFileSignature(targetPath);
    const raw = await fs.promises.readFile(targetPath, 'utf8');
    if (getFileSignature(targetPath) !== initialSignature) {
      console.warn('[DB][RECOVERY][WARN] Data file changed while being read; external backup merge skipped');
      return;
    }
    current = parseData(raw, targetPath);
  } catch (error) {
    console.error('[DB][RECOVERY][ERROR] Current data file is invalid; external backup merge skipped', error);
    return;
  }

  const backupFiles = await findBackupFiles();
  if (backupFiles.length === 0) {
    console.info('[DB][RECOVERY] No recent external backups found');
    return;
  }

  const stats: RecoveryStats = {
    addedRecords: 0,
    filledFields: 0,
    backupsScanned: 0,
    backupsSkipped: 0,
    restoredIds: {
      sap: new Set<string>(),
      collections: {},
      tasks: {},
    },
  };

  for (const backupPath of backupFiles) {
    let backup: JsonRecord;
    try {
      backup = parseData(await fs.promises.readFile(backupPath, 'utf8'), backupPath);
    } catch (error) {
      stats.backupsSkipped += 1;
      console.warn('[DB][RECOVERY][BACKUP][WARN] Invalid or unreadable backup skipped', backupPath, error);
      continue;
    }

    current = mergeMissing(current, backup, [], current, backup, stats);
    stats.backupsScanned += 1;
  }

  const pruned = removeNewlyRestoredDeletedRows(current, [], current, stats);
  current = pruned.value;
  stats.addedRecords -= pruned.removed;
  const { restoredIds: _restoredIds, ...summaryStats } = stats;

  if (stats.addedRecords === 0 && stats.filledFields === 0) {
    console.info('[DB][RECOVERY] Backup scan complete; no missing data found', summaryStats);
    return;
  }

  const backupPath = `${targetPath}.before-backup-recovery-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
  if (getFileSignature(targetPath) !== initialSignature) {
    throw new Error('Current data changed during backup recovery; refusing to overwrite newer data.');
  }
  await fs.promises.copyFile(targetPath, backupPath, fs.constants.COPYFILE_EXCL);
  if (getFileSignature(targetPath) !== initialSignature) {
    throw new Error('Current data changed while creating the recovery safety copy; no restore was applied.');
  }
  await writeAtomically(targetPath, JSON.stringify(current));
  console.info('[DB][RECOVERY] Restored missing data from backups', {
    ...summaryStats,
    safetyBackup: backupPath,
  });
}
