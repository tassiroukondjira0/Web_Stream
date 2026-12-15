import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, stat, unlink, utimes } from "node:fs/promises";
import path from "node:path";
import { validateTmdbDateRange, type TmdbDateRange } from "./tmdb.discover-scan";

const TMDB_IMPORT_PROGRESS_VERSION = 1;
const STALE_LOCK_MS = 15 * 60 * 1000;

export interface TmdbPendingRange {
  kind: "movie" | "tv";
  range: TmdbDateRange;
}

export interface TmdbImportProgress {
  version: 1;
  runId: string;
  startDate: string;
  endDate: string;
  delayMs: number;
  concurrency: number;
  pendingRanges: TmdbPendingRange[];
  pagesFetched: number;
  rangesScanned: number;
  movies: number;
  series: number;
  animes: number;
  assetsUpserted: number;
  startedAt: string;
  updatedAt: string;
  complete: boolean;
}

export interface TmdbImportProgressOptions {
  startDate: string;
  endDate: string;
  delayMs: number;
  concurrency: number;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function sameRange(left: TmdbDateRange, right: TmdbDateRange): boolean {
  return left.startDate === right.startDate && left.endDate === right.endDate;
}

function pendingRangeMatches(left: TmdbPendingRange | undefined, right: TmdbPendingRange): boolean {
  return left?.kind === right.kind && sameRange(left.range, right.range);
}

export function createTmdbImportProgress(options: TmdbImportProgressOptions, runId: string): TmdbImportProgress {
  const now = new Date().toISOString();
  return {
    version: TMDB_IMPORT_PROGRESS_VERSION,
    runId,
    startDate: options.startDate,
    endDate: options.endDate,
    delayMs: options.delayMs,
    concurrency: options.concurrency,
    pendingRanges: (["movie", "tv"] as const).map((kind) => ({
      kind,
      range: { startDate: options.startDate, endDate: options.endDate },
    })),
    pagesFetched: 0,
    rangesScanned: 0,
    movies: 0,
    series: 0,
    animes: 0,
    assetsUpserted: 0,
    startedAt: now,
    updatedAt: now,
    complete: false,
  };
}

export function parseTmdbImportProgress(
  value: unknown,
  expected?: Partial<TmdbImportProgressOptions>,
): TmdbImportProgress {
  if (!value || typeof value !== "object") throw new Error("Le checkpoint de l'import TMDB est invalide.");
  const progress = value as Partial<TmdbImportProgress>;
  let validDateRange = false;
  if (typeof progress.startDate === "string" && typeof progress.endDate === "string") {
    try {
      validateTmdbDateRange({ startDate: progress.startDate, endDate: progress.endDate });
      validDateRange = true;
    } catch {
      validDateRange = false;
    }
  }

  const pendingRanges = Array.isArray(progress.pendingRanges) ? progress.pendingRanges : null;
  const pendingRangesValid = pendingRanges !== null && pendingRanges.every((pending) => {
    if (!pending || (pending.kind !== "movie" && pending.kind !== "tv")) return false;
    if (!pending.range || typeof pending.range.startDate !== "string" || typeof pending.range.endDate !== "string") {
      return false;
    }
    try {
      validateTmdbDateRange(pending.range);
      return pending.range.startDate >= progress.startDate! && pending.range.endDate <= progress.endDate!;
    } catch {
      return false;
    }
  });

  if (
    progress.version !== TMDB_IMPORT_PROGRESS_VERSION ||
    typeof progress.runId !== "string" ||
    !validDateRange ||
    !Number.isInteger(progress.delayMs) || progress.delayMs! < 100 || progress.delayMs! > 60_000 ||
    !Number.isInteger(progress.concurrency) || progress.concurrency! < 1 || progress.concurrency! > 8 ||
    !pendingRangesValid ||
    !isNonNegativeInteger(progress.pagesFetched) ||
    !isNonNegativeInteger(progress.rangesScanned) ||
    !isNonNegativeInteger(progress.movies) ||
    !isNonNegativeInteger(progress.series) ||
    !isNonNegativeInteger(progress.animes) ||
    !isNonNegativeInteger(progress.assetsUpserted) ||
    typeof progress.startedAt !== "string" ||
    typeof progress.updatedAt !== "string" ||
    typeof progress.complete !== "boolean" ||
    progress.complete !== (pendingRanges?.length === 0) ||
    (expected?.startDate !== undefined && expected.startDate !== progress.startDate) ||
    (expected?.endDate !== undefined && expected.endDate !== progress.endDate) ||
    (expected?.delayMs !== undefined && expected.delayMs !== progress.delayMs) ||
    (expected?.concurrency !== undefined && expected.concurrency !== progress.concurrency)
  ) {
    throw new Error("Le checkpoint TMDB est invalide ou incompatible avec les options de reprise.");
  }

  return progress as TmdbImportProgress;
}

export async function readTmdbImportProgress(
  checkpointPath: string,
  expected?: Partial<TmdbImportProgressOptions>,
): Promise<TmdbImportProgress | null> {
  try {
    return parseTmdbImportProgress(JSON.parse(await readFile(checkpointPath, "utf8")), expected);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
    if (error instanceof SyntaxError) throw new Error("Le fichier de checkpoint TMDB est corrompu.");
    throw error;
  }
}

export async function writeTmdbImportProgress(
  checkpointPath: string,
  progress: TmdbImportProgress,
): Promise<void> {
  const directory = path.dirname(checkpointPath);
  const temporaryPath = `${checkpointPath}.${randomUUID()}.tmp`;
  await mkdir(directory, { recursive: true });
  try {
    const file = await open(temporaryPath, "wx");
    try {
      await file.writeFile(`${JSON.stringify(progress)}\n`, "utf8");
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporaryPath, checkpointPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}

export function replacePendingTmdbRange(
  progress: TmdbImportProgress,
  parent: TmdbPendingRange,
  children: readonly TmdbPendingRange[],
): TmdbImportProgress {
  if (!pendingRangeMatches(progress.pendingRanges[0], parent) || children.length !== 2) {
    throw new Error("La file de reprise TMDB ne correspond pas à la plage en cours de découpage.");
  }
  const [left, right] = children;
  const { end: leftEnd } = validateTmdbDateRange(left.range);
  validateTmdbDateRange(right.range);
  const expectedRightStart = new Date(leftEnd + 86_400_000).toISOString().slice(0, 10);
  if (
    left.kind !== parent.kind || right.kind !== parent.kind ||
    left.range.startDate !== parent.range.startDate || right.range.endDate !== parent.range.endDate ||
    right.range.startDate !== expectedRightStart
  ) {
    throw new Error("Les sous-plages de reprise TMDB sont incohérentes.");
  }

  return {
    ...progress,
    pendingRanges: [left, right, ...progress.pendingRanges.slice(1)],
    updatedAt: new Date().toISOString(),
  };
}

export function completePendingTmdbRange(
  progress: TmdbImportProgress,
  completed: TmdbPendingRange,
): TmdbImportProgress {
  if (!pendingRangeMatches(progress.pendingRanges[0], completed)) {
    throw new Error("La plage TMDB ne peut pas être validée avant son upsert ou dans le désordre.");
  }
  const pendingRanges = progress.pendingRanges.slice(1);
  return {
    ...progress,
    pendingRanges,
    complete: pendingRanges.length === 0,
    updatedAt: new Date().toISOString(),
  };
}

export async function withTmdbImportProgressLock<T>(
  checkpointPath: string,
  operation: (refreshLock: () => Promise<void>) => Promise<T>,
): Promise<T> {
  const lockPath = `${checkpointPath}.lock`;
  const token = randomUUID();
  await mkdir(path.dirname(checkpointPath), { recursive: true });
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
      throw new Error("Un import TMDB utilisant ce checkpoint est déjà en cours.");
    }
  }

  if (!acquired) throw new Error("Impossible de réserver le checkpoint de l'import TMDB.");

  const refreshLock = async (): Promise<void> => {
    const owner = await readFile(lockPath, "utf8").catch(() => "");
    if (owner !== token) throw new Error("Le verrou local de l'import TMDB a été repris par un autre processus.");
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

export function resolveTmdbImportProgressPath(value?: string): string {
  return path.resolve(value ?? ".tmdb-import-progress.json");
}