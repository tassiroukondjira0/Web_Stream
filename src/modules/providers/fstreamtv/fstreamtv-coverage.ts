export interface FstreamTvCoverageAsset {
  id: string;
  externalId: string;
  title: string;
  contentType: "MOVIE" | "SERIES" | "ANIME";
  releaseYear: number | null;
}

export interface FstreamTvCoverageProgress {
  version: 1;
  runId: string;
  upperBoundId: string | null;
  cursor: string | null;
  totalAssets: number;
  scanned: number;
  available: number;
  unavailable: number;
  unconfirmed: number;
  startedAt: string;
  updatedAt: string;
  complete: boolean;
}

export interface FstreamTvCoverageReport {
  totalAssets: number;
  scanned: number;
  available: number;
  unavailable: number;
  unconfirmed: number;
  cursor: string | null;
  complete: boolean;
  dryRun: boolean;
  durationMs: number;
}

export interface FstreamTvCoverageDependencies {
  countAssets(): Promise<number>;
  getUpperBoundId(): Promise<string | null>;
  loadBatch(cursor: string | null, upperBoundId: string, take: number): Promise<FstreamTvCoverageAsset[]>;
  checkAsset(asset: FstreamTvCoverageAsset): Promise<boolean | null>;
  markAvailable(ids: readonly string[]): Promise<void>;
  markUnavailable(ids: readonly string[]): Promise<void>;
  readProgress(): Promise<FstreamTvCoverageProgress | null>;
  writeProgress(progress: FstreamTvCoverageProgress): Promise<void>;
  refreshLock?(): Promise<void>;
  now?: () => Date;
  sleep?: (milliseconds: number) => Promise<void>;
}

export interface FstreamTvCoverageOptions {
  dryRun?: boolean;
  resume?: boolean;
  batchSize?: number;
  concurrency?: number;
  delayMs?: number;
  maxRuntimeMs?: number;
}

export function createFstreamTvCoverageProgress(input: {
  runId: string;
  upperBoundId: string | null;
  totalAssets: number;
  now?: Date;
}): FstreamTvCoverageProgress {
  const timestamp = (input.now ?? new Date()).toISOString();
  return {
    version: 1,
    runId: input.runId,
    upperBoundId: input.upperBoundId,
    cursor: null,
    totalAssets: input.totalAssets,
    scanned: 0,
    available: 0,
    unavailable: 0,
    unconfirmed: 0,
    startedAt: timestamp,
    updatedAt: timestamp,
    complete: input.upperBoundId === null || input.totalAssets === 0,
  };
}

export function parseFstreamTvCoverageProgress(value: unknown): FstreamTvCoverageProgress | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<FstreamTvCoverageProgress>;
  if (
    candidate.version !== 1 ||
    typeof candidate.runId !== "string" ||
    (candidate.upperBoundId !== null && typeof candidate.upperBoundId !== "string") ||
    (candidate.cursor !== null && typeof candidate.cursor !== "string") ||
    !Number.isSafeInteger(candidate.totalAssets) || candidate.totalAssets! < 0 ||
    !Number.isSafeInteger(candidate.scanned) || candidate.scanned! < 0 ||
    !Number.isSafeInteger(candidate.available) || candidate.available! < 0 ||
    !Number.isSafeInteger(candidate.unavailable) || candidate.unavailable! < 0 ||
    !Number.isSafeInteger(candidate.unconfirmed) || candidate.unconfirmed! < 0 ||
    typeof candidate.startedAt !== "string" ||
    typeof candidate.updatedAt !== "string" ||
    typeof candidate.complete !== "boolean" ||
    candidate.scanned! > candidate.totalAssets! ||
    candidate.available! + candidate.unavailable! + candidate.unconfirmed! > candidate.scanned!
  ) {
    return null;
  }
  return candidate as FstreamTvCoverageProgress;
}

async function mapLimit<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function run(): Promise<void> {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return results;
}

export async function runFstreamTvCoverage(
  dependencies: FstreamTvCoverageDependencies,
  options: FstreamTvCoverageOptions = {},
): Promise<FstreamTvCoverageReport> {
  const started = Date.now();
  const dryRun = options.dryRun ?? true;
  const batchSize = options.batchSize ?? 50;
  const concurrency = options.concurrency ?? 2;
  const delayMs = options.delayMs ?? 200;
  const maxRuntimeMs = options.maxRuntimeMs ?? 300_000;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500) {
    throw new Error("La taille d'un lot FSTREAMTV doit être comprise entre 1 et 500.");
  }
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 4) {
    throw new Error("La concurrence FSTREAMTV doit être comprise entre 1 et 4.");
  }
  if (!Number.isSafeInteger(delayMs) || delayMs < 100 || delayMs > 60_000) {
    throw new Error("Le délai FSTREAMTV doit être compris entre 100 et 60000 ms.");
  }
  if (!Number.isSafeInteger(maxRuntimeMs) || maxRuntimeMs < 1_000) {
    throw new Error("La durée maximale d'une tranche doit être d'au moins 1000 ms.");
  }
  if (dryRun && options.resume) throw new Error("--resume nécessite le mode --write.");

  let progress: FstreamTvCoverageProgress;
  if (options.resume) {
    const saved = await dependencies.readProgress();
    if (!saved || saved.complete) throw new Error("Aucun checkpoint FSTREAMTV incomplet à reprendre.");
    progress = saved;
  } else {
    const previous = await dependencies.readProgress();
    if (previous && !previous.complete && !dryRun) {
      throw new Error("Un checkpoint FSTREAMTV existe; utilisez --resume ou un autre fichier.");
    }
    const [totalAssets, upperBoundId] = await Promise.all([
      dependencies.countAssets(),
      dependencies.getUpperBoundId(),
    ]);
    progress = createFstreamTvCoverageProgress({
      runId: `fstreamtv-${Date.now()}`,
      totalAssets,
      upperBoundId,
      now: dependencies.now?.(),
    });
    if (!dryRun) await dependencies.writeProgress(progress);
  }

  const sleep = dependencies.sleep ?? ((milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  while (!progress.complete && Date.now() - started < maxRuntimeMs) {
    await dependencies.refreshLock?.();
    const batch = await dependencies.loadBatch(progress.cursor, progress.upperBoundId!, batchSize);
    if (batch.length === 0) {
      progress.complete = true;
      break;
    }

    const checks = await mapLimit(batch, concurrency, async (asset) => {
      await sleep(delayMs);
      try {
        return await dependencies.checkAsset(asset);
      } catch {
        return null;
      }
    });
    const availableIds = batch.filter((_asset, index) => checks[index] === true).map((asset) => asset.id);
    const unavailableIds = batch.filter((_asset, index) => checks[index] === false).map((asset) => asset.id);
    if (!dryRun && availableIds.length > 0) await dependencies.markAvailable(availableIds);
    if (!dryRun && unavailableIds.length > 0) await dependencies.markUnavailable(unavailableIds);

    progress.cursor = batch[batch.length - 1].id;
    progress.scanned += batch.length;
    progress.available += availableIds.length;
    progress.unavailable += unavailableIds.length;
    progress.unconfirmed += checks.filter((result) => result === null).length;
    progress.updatedAt = (dependencies.now?.() ?? new Date()).toISOString();
    progress.complete = batch.length < batchSize || progress.scanned >= progress.totalAssets;
    if (!dryRun) await dependencies.writeProgress(progress);
  }

  return {
    totalAssets: progress.totalAssets,
    scanned: progress.scanned,
    available: progress.available,
    unavailable: progress.unavailable,
    unconfirmed: progress.unconfirmed,
    cursor: progress.cursor,
    complete: progress.complete,
    dryRun,
    durationMs: Date.now() - started,
  };
}