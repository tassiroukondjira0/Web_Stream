import { randomUUID } from "node:crypto";
import { open, readFile, rename, stat, unlink, utimes } from "node:fs/promises";
import path from "node:path";

const COVERAGE_PROGRESS_VERSION = 1;
const STALE_LOCK_MS = 15 * 60 * 1000;

export interface CoverageProgress {
  version: 1;
  runId: string;
  checkVidzy: boolean;
  upperBoundId: string | null;
  cursor: string | null;
  totalAssets: number;
  scanned: number;
  matchedByTitle: number;
  matchedByVidzy: number;
  markedUnavailable: number;
  availabilityUnknown: number;
  startedAt: string;
  updatedAt: string;
  complete: boolean;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function createCoverageProgress(options: {
  checkVidzy: boolean;
  upperBoundId: string | null;
  totalAssets: number;
}): CoverageProgress {
  const now = new Date().toISOString();
  return {
    version: COVERAGE_PROGRESS_VERSION,
    runId: randomUUID(),
    checkVidzy: options.checkVidzy,
    upperBoundId: options.upperBoundId,
    cursor: null,
    totalAssets: options.totalAssets,
    scanned: 0,
    matchedByTitle: 0,
    matchedByVidzy: 0,
    markedUnavailable: 0,
    availabilityUnknown: 0,
    startedAt: now,
    updatedAt: now,
    complete: false,
  };
}

export function parseCoverageProgress(value: unknown, checkVidzy?: boolean): CoverageProgress {
  if (!value || typeof value !== "object") throw new Error("Le checkpoint de couverture est invalide.");
  const progress = value as Partial<CoverageProgress>;
  if (
    progress.version !== COVERAGE_PROGRESS_VERSION ||
    typeof progress.runId !== "string" ||
    (checkVidzy !== undefined && progress.checkVidzy !== checkVidzy) ||
    !(progress.upperBoundId === null || typeof progress.upperBoundId === "string") ||
    !(progress.cursor === null || typeof progress.cursor === "string") ||
    !isNonNegativeInteger(progress.totalAssets) ||
    !isNonNegativeInteger(progress.scanned) ||
    !isNonNegativeInteger(progress.matchedByTitle) ||
    !isNonNegativeInteger(progress.matchedByVidzy) ||
    !isNonNegativeInteger(progress.markedUnavailable) ||
    !isNonNegativeInteger(progress.availabilityUnknown) ||
    typeof progress.startedAt !== "string" ||
    typeof progress.updatedAt !== "string" ||
    typeof progress.complete !== "boolean"
  ) {
    throw new Error("Le checkpoint est invalide ou incompatible avec les options du scan.");
  }
  return progress as CoverageProgress;
}

export async function readCoverageProgress(
  checkpointPath: string,
  checkVidzy?: boolean,
): Promise<CoverageProgress | null> {
  try {
    const raw = await readFile(checkpointPath, "utf8");
    return parseCoverageProgress(JSON.parse(raw), checkVidzy);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
    if (error instanceof SyntaxError) throw new Error("Le fichier de checkpoint de couverture est corrompu.");
    throw error;
  }
}

export async function writeCoverageProgress(checkpointPath: string, progress: CoverageProgress): Promise<void> {
  const temporaryPath = `${checkpointPath}.${randomUUID()}.tmp`;
  try {
    await open(temporaryPath, "wx").then(async (file) => {
      try {
        await file.writeFile(`${JSON.stringify(progress)}\n`, "utf8");
        await file.sync();
      } finally {
        await file.close();
      }
    });
    await rename(temporaryPath, checkpointPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}

export async function withCoverageProgressLock<T>(
  checkpointPath: string,
  operation: (refreshLock: () => Promise<void>) => Promise<T>,
): Promise<T> {
  const lockPath = `${checkpointPath}.lock`;
  const token = randomUUID();
  let acquired = false;

  for (let attempt = 0; attempt < 2 && !acquired; attempt++) {
    try {
      const lock = await open(lockPath, "wx");
      try {
        await lock.writeFile(token, "utf8");
        await lock.sync();
      } finally {
        await lock.close();
      }
      acquired = true;
    } catch (error) {
      if (!error || typeof error !== "object" || !("code" in error) || error.code !== "EEXIST") throw error;
      const details = await stat(lockPath).catch(() => null);
      if (!details || Date.now() - details.mtimeMs >= STALE_LOCK_MS) {
        await unlink(lockPath).catch(() => undefined);
        continue;
      }
      throw new Error("Une autre passe de couverture est en cours; réessayez après sa fin.");
    }
  }

  if (!acquired) throw new Error("Impossible de réserver le checkpoint de couverture.");

  const refreshLock = async (): Promise<void> => {
    const owner = await readFile(lockPath, "utf8").catch(() => "");
    if (owner !== token) throw new Error("Le verrou local de couverture a été repris par un autre processus.");
    const now = new Date();
    await utimes(lockPath, now, now);
  };

  try {
    return await operation(refreshLock);
  } finally {
    const owner = await readFile(lockPath, "utf8").catch(() => "");
    if (owner === token) await unlink(lockPath).catch(() => undefined);
  }
}

export function resolveCoverageProgressPath(value?: string): string {
  return path.resolve(value ?? ".coverage-progress.json");
}