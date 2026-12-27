import path from "node:path";

export const DATABASE_FILENAME = "7aseb.db";
export const BACKUP_DIRECTORY = "backups";
export const MEDIA_DIRECTORY = "media";

export interface DataPaths {
  dataDir: string;
  databasePath: string;
  backupDir: string;
  mediaDir: string;
}

export function resolveDataPaths(dataDir: string): DataPaths {
  const resolvedDataDir = path.resolve(dataDir);
  return {
    dataDir: resolvedDataDir,
    databasePath: path.join(resolvedDataDir, DATABASE_FILENAME),
    backupDir: path.join(resolvedDataDir, BACKUP_DIRECTORY),
    mediaDir: path.join(resolvedDataDir, MEDIA_DIRECTORY),
  };
}

export function resolveDataDirOverride(
  environment: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const value = environment.SEVENASEB_DATA_DIR?.trim();
  return value ? path.resolve(value) : undefined;
}
