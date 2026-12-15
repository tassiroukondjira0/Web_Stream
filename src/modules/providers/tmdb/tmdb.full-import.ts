import { prisma } from "@/lib/prisma";
import { bulkUpsertProviderAssets, type BulkProviderAsset } from "../bulk-upsert";
import { reclassifyProviderAssets } from "../reclass";
import { mapTmdbItem, TMDB_PROVIDER, type TmdbCatalogItem } from "./tmdb.client";
import {
  scanTmdbDiscoverRange,
  type TmdbDateRange,
  validateTmdbDateRange,
} from "./tmdb.discover-scan";
import {
  completePendingTmdbRange,
  createTmdbImportProgress,
  readTmdbImportProgress,
  replacePendingTmdbRange,
  resolveTmdbImportProgressPath,
  withTmdbImportProgressLock,
  writeTmdbImportProgress,
  type TmdbImportProgress,
  type TmdbPendingRange,
} from "./tmdb-import-progress";

const DEFAULT_START_DATE = "1870-01-01";
const TRENDING_RANK_OFFSET = 1_000_000;
const DEFAULT_WRITE_SLICE_MS = 5 * 60 * 1000;

export interface TmdbFullImportOptions {
  dryRun?: boolean;
  startDate?: string;
  endDate?: string;
  delayMs?: number;
  concurrency?: number;
  resume?: boolean;
  checkpointPath?: string;
  maxRuntimeMs?: number;
  onRange?: (kind: "movie" | "tv", range: TmdbDateRange, count: number) => void;
}

export interface TmdbFullImportReport {
  provider: string;
  dryRun: boolean;
  startDate: string;
  endDate: string;
  pagesFetched: number;
  rangesScanned: number;
  movies: number;
  series: number;
  animes: number;
  assetsUpserted: number;
  durationMs: number;
  runId: string | null;
  complete: boolean;
}

function defaultEndDate(): string {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
}

function mapUniqueItems(items: TmdbCatalogItem[]): TmdbCatalogItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.contentType}:${item.externalId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function toAsset(item: TmdbCatalogItem, trendingRank: number): BulkProviderAsset {
  return {
    provider: TMDB_PROVIDER,
    externalId: item.externalId,
    contentType: item.contentType,
    title: item.title,
    releaseYear: item.releaseYear,
    posterUrl: item.posterUrl,
    totalEpisodes: null,
    sourceType: item.sourceType,
    categorySlug: item.categorySlug,
    trendingRank,
    hasSources: false,
  };
}

function reportFromProgress(
  progress: TmdbImportProgress,
  dryRun: boolean,
  durationMs: number,
): TmdbFullImportReport {
  return {
    provider: TMDB_PROVIDER,
    dryRun,
    startDate: progress.startDate,
    endDate: progress.endDate,
    pagesFetched: progress.pagesFetched,
    rangesScanned: progress.rangesScanned,
    movies: progress.movies,
    series: progress.series,
    animes: progress.animes,
    assetsUpserted: progress.assetsUpserted,
    durationMs,
    runId: dryRun ? null : progress.runId,
    complete: progress.complete,
  };
}

async function createSyncRun(): Promise<string> {
  try {
    const run = await prisma.providerSyncRun.create({
      data: { provider: TMDB_PROVIDER, status: "RUNNING" },
      select: { id: true },
    });
    return run.id;
  } catch (error) {
    throw new Error(
      `Impossible de créer le suivi PostgreSQL avant l'import TMDB. Aucune page n'a été récupérée. Vérifiez DATABASE_URL et l'état de la base. Cause : ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

async function reopenSyncRun(progress: TmdbImportProgress, checkpointPath: string): Promise<string> {
  const existingRun = await prisma.providerSyncRun.findUnique({
    where: { id: progress.runId },
    select: { id: true, provider: true },
  });
  if (!existingRun || existingRun.provider !== TMDB_PROVIDER) {
    const runId = await createSyncRun();
    const updatedProgress = { ...progress, runId, updatedAt: new Date().toISOString() };
    await writeTmdbImportProgress(checkpointPath, updatedProgress);
    progress.runId = runId;
    return runId;
  }

  await prisma.providerSyncRun.update({
    where: { id: existingRun.id },
    data: { status: "RUNNING", error: null, finishedAt: null },
  });
  return existingRun.id;
}

async function updateSyncRun(
  runId: string,
  progress: TmdbImportProgress,
  status: "RUNNING" | "SUCCESS" | "PARTIAL" | "FAILED",
  error?: string,
): Promise<void> {
  await prisma.providerSyncRun.update({
    where: { id: runId },
    data: {
      status,
      pagesFetched: progress.pagesFetched,
      assetsUpserted: progress.assetsUpserted,
      assetsPruned: 0,
      error: error?.slice(0, 1000) ?? null,
      finishedAt: status === "RUNNING" ? null : new Date(),
    },
  });
}

/** Importe les plages TMDB en lots atomiques et reprend depuis le checkpoint local. */
export async function importAllTmdbCatalog(
  options: TmdbFullImportOptions = {},
): Promise<TmdbFullImportReport> {
  const dryRun = options.dryRun ?? true;
  const resume = options.resume ?? false;
  if (resume && dryRun) throw new Error("La reprise TMDB nécessite --write.");

  const delayMs = options.delayMs ?? 250;
  const concurrency = options.concurrency ?? 4;
  if (!Number.isInteger(delayMs) || delayMs < 100 || delayMs > 60_000) {
    throw new Error("Le délai entre requêtes doit être compris entre 100 et 60000 ms.");
  }
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
    throw new Error("La concurrence TMDB doit être comprise entre 1 et 8.");
  }

  const maxRuntimeMs = dryRun ? undefined : (options.maxRuntimeMs ?? DEFAULT_WRITE_SLICE_MS);
  if (maxRuntimeMs !== undefined && (!Number.isInteger(maxRuntimeMs) || maxRuntimeMs < 1_000 || maxRuntimeMs > 86_400_000)) {
    throw new Error("La durée maximale d'une tranche doit être comprise entre 1000 ms et 24 heures.");
  }

  const initialStartDate = options.startDate ?? DEFAULT_START_DATE;
  const initialEndDate = options.endDate ?? defaultEndDate();
  validateTmdbDateRange({ startDate: initialStartDate, endDate: initialEndDate });
  const startedAt = Date.now();

  const execute = async (
    initialProgress: TmdbImportProgress,
    runId: string | null,
    checkpointPath?: string,
    refreshLock?: () => Promise<void>,
  ): Promise<TmdbFullImportReport> => {
    let progress = initialProgress;
    let stopAfterCurrentRange = false;
    const persist = async (nextProgress: TmdbImportProgress): Promise<void> => {
      progress = nextProgress;
      if (checkpointPath) await writeTmdbImportProgress(checkpointPath, progress);
      await refreshLock?.();
    };

    while (progress.pendingRanges.length > 0) {
      if (maxRuntimeMs !== undefined && Date.now() - startedAt >= maxRuntimeMs) break;
      const current = progress.pendingRanges[0];
      stopAfterCurrentRange = false;

      await scanTmdbDiscoverRange(current.kind, current.range, {
        delayMs: progress.delayMs,
        concurrency: progress.concurrency,
        onPage: () => {
          progress = { ...progress, pagesFetched: progress.pagesFetched + 1 };
        },
        onSplit: async (parent, children) => {
          const parentPending: TmdbPendingRange = { kind: current.kind, range: parent };
          const childRanges: [TmdbPendingRange, TmdbPendingRange] = children.map((range) => ({
            kind: current.kind,
            range,
          })) as [TmdbPendingRange, TmdbPendingRange];
          await persist(replacePendingTmdbRange(progress, parentPending, childRanges));
        },
        onRange: async (range, rawItems) => {
          const items = mapUniqueItems(
            rawItems
              .map((item) => mapTmdbItem(item, current.kind))
              .filter((item): item is TmdbCatalogItem => item !== null),
          );
          const animeIds = items
            .filter((item) => item.contentType === "ANIME")
            .map((item) => item.externalId);
          if (!dryRun && animeIds.length > 0) {
            await reclassifyProviderAssets(
              TMDB_PROVIDER,
              animeIds,
              "SERIES",
              "ANIME",
              { categorySlug: "animation" },
            );
          }

          let nextTrendingRank = TRENDING_RANK_OFFSET + progress.assetsUpserted;
          let movies = progress.movies;
          let series = progress.series;
          let animes = progress.animes;
          const rows = items.map((item) => {
            if (item.contentType === "MOVIE") movies++;
            else if (item.contentType === "ANIME") animes++;
            else series++;
            nextTrendingRank++;
            return toAsset(item, nextTrendingRank);
          });
          const upserted = dryRun ? rows.length : rows.length > 0 ? await bulkUpsertProviderAssets(rows) : 0;
          const completedRange: TmdbPendingRange = { kind: current.kind, range };
          const nextProgress = completePendingTmdbRange(
            {
              ...progress,
              pagesFetched: progress.pagesFetched,
              rangesScanned: progress.rangesScanned + 1,
              movies,
              series,
              animes,
              assetsUpserted: progress.assetsUpserted + upserted,
            },
            completedRange,
          );
          await persist(nextProgress);
          options.onRange?.(current.kind, range, rows.length);

          if (runId) await updateSyncRun(runId, progress, "RUNNING");
          if (maxRuntimeMs !== undefined && Date.now() - startedAt >= maxRuntimeMs) {
            stopAfterCurrentRange = true;
          }
        },
        shouldStop: () => stopAfterCurrentRange,
      });
    }

    progress = {
      ...progress,
      complete: progress.pendingRanges.length === 0,
      updatedAt: new Date().toISOString(),
    };
    if (checkpointPath) await writeTmdbImportProgress(checkpointPath, progress);

    const durationMs = Date.now() - startedAt;
    if (runId) {
      const status = progress.complete && progress.assetsUpserted > 0 ? "SUCCESS" : "PARTIAL";
      await updateSyncRun(runId, progress, status);
    }
    return reportFromProgress(progress, dryRun, durationMs);
  };

  if (dryRun) {
    const progress = createTmdbImportProgress(
      { startDate: initialStartDate, endDate: initialEndDate, delayMs, concurrency },
      "dry-run",
    );
    return execute(progress, null);
  }

  const checkpointPath = resolveTmdbImportProgressPath(options.checkpointPath);
  return withTmdbImportProgressLock(checkpointPath, async (refreshLock) => {
    let progress: TmdbImportProgress | null = null;
    let runId: string | null = null;
    try {
      if (resume) {
        progress = await readTmdbImportProgress(checkpointPath, {
          ...(options.startDate === undefined ? {} : { startDate: options.startDate }),
          ...(options.endDate === undefined ? {} : { endDate: options.endDate }),
          ...(options.delayMs === undefined ? {} : { delayMs: options.delayMs }),
          ...(options.concurrency === undefined ? {} : { concurrency: options.concurrency }),
        });
        if (!progress) throw new Error(`Aucun checkpoint TMDB à reprendre (${checkpointPath}).`);
        runId = await reopenSyncRun(progress, checkpointPath);
        if (progress.complete) {
          await updateSyncRun(runId, progress, progress.assetsUpserted > 0 ? "SUCCESS" : "PARTIAL");
          return reportFromProgress(progress, false, Date.now() - startedAt);
        }
      } else {
        const existingProgress = await readTmdbImportProgress(checkpointPath);
        if (existingProgress && !existingProgress.complete) {
          throw new Error(`Un checkpoint TMDB incomplet existe déjà (${checkpointPath}); utilisez --resume.`);
        }
        runId = await createSyncRun();
        progress = createTmdbImportProgress(
          { startDate: initialStartDate, endDate: initialEndDate, delayMs, concurrency },
          runId,
        );
        await writeTmdbImportProgress(checkpointPath, progress);
      }

      return await execute(progress, runId, checkpointPath, refreshLock);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (progress) {
        progress = { ...progress, updatedAt: new Date().toISOString() };
        await writeTmdbImportProgress(checkpointPath, progress).catch(() => undefined);
      }
      if (runId && progress) {
        try {
          await updateSyncRun(runId, progress, progress.assetsUpserted > 0 ? "PARTIAL" : "FAILED", message);
        } catch (trackingError) {
          throw new Error(
            `Import TMDB interrompu après ${progress.assetsUpserted} fiches traitées. Cause : ${message}. La mise à jour du suivi a aussi échoué : ${trackingError instanceof Error ? trackingError.message : String(trackingError)}`,
            { cause: error },
          );
        }
      }
      throw new Error(
        `Import TMDB interrompu après ${progress?.assetsUpserted ?? 0} fiches traitées. Les plages non validées restent reprenables. Cause : ${message}`,
        { cause: error },
      );
    }
  });
}