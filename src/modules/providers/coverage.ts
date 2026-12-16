/**
 * Passe de couverture : marque `ProviderAsset.hasSources` pour les titres TMDB
 * selon qu'un fournisseur de repli expose un titre homologue.
 *
 * Un titre TMDB est marqué `hasSources=true` si :
 *   1. un asset d'un fournisseur de streaming (FRENCHSTREAM /
 *      FRENCHMANGA) porte le même titre normalisé (et la même année quand elle
 *      est connue) — critère calculé en base, rapide ; ou
 *   2. (option `--check-vidzy`) l'API Vidzy annonce sa disponibilité pour
 *      l'identifiant TMDB.
 *
 * Les grilles filtrent `hasSources=true` pour ne pas exposer de fiches mortes.
 * Les assets des fournisseurs eux-mêmes sont toujours marqués `true` (leur fiche
 * expose des flux à la lecture).
 *
 * Usage : npm run coverage:mark [-- --check-vidzy] [-- --dry-run]
 */

import { prisma } from "@/lib/prisma";
import { normalizeTitleKey } from "@/lib/title-key";
import { fetchVidzyAvailability } from "@/lib/vidzy";
import {
  appendCoverageIds,
  partitionVidzyCoverageChecks,
  selectVidzyCoverageChecks,
} from "./coverage-results";
import { createCoverageProgress, type CoverageProgress } from "./coverage-progress-state";

/** Fournisseurs de streaming (leur fiche expose des flux). */
const STREAM_PROVIDERS = ["FRENCHSTREAM", "FRENCHMANGA"] as const;

const VIDZY_CONCURRENCY = 12;
const UPDATE_CHUNK = 500;
const DEFAULT_COVERAGE_BATCH_SIZE = 500;

export interface CoverageReport {
  scanned: number;
  matchedByTitle: number;
  matchedByVidzy: number;
  availabilityUnknown: number;
  markedAvailable: number;
  markedUnavailable: number;
  dryRun: boolean;
  durationMs: number;
}

export interface CoverageProgressStore {
  read(checkVidzy: boolean, checkAllVidzy?: boolean): Promise<CoverageProgress | null>;
  write(progress: CoverageProgress): Promise<void>;
  refreshLock(): Promise<void>;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Exécute `worker` sur `items` avec une concurrence bornée. */
async function mapLimit<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function run(): Promise<void> {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await worker(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

export async function markProviderCoverage(
  options: { checkVidzy?: boolean; dryRun?: boolean; tmdbExternalIds?: string[] } = {},
): Promise<CoverageReport> {
  const startedAt = Date.now();
  const dryRun = options.dryRun ?? false;

  // 1. Index des titres des fournisseurs de streaming (titre normalisé + année).
  const streamAssets = await prisma.providerAsset.findMany({
    where: { provider: { in: [...STREAM_PROVIDERS] } },
    select: { title: true, releaseYear: true },
  });
  const streamTitles = new Set(streamAssets.map((a) => normalizeTitleKey(a.title)));

  // 2. Titres TMDB à évaluer.
  const tmdbAssets = await prisma.providerAsset.findMany({
    where: {
      provider: "TMDB",
      ...(options.tmdbExternalIds ? { externalId: { in: options.tmdbExternalIds } } : {}),
    },
    select: { id: true, externalId: true, title: true, releaseYear: true, contentType: true },
  });

  const unavailable: string[] = [];
  let matchedByTitle = 0;

  const byTitle: string[] = [];
  for (const a of tmdbAssets) {
    if (streamTitles.has(normalizeTitleKey(a.title))) {
      matchedByTitle++;
      byTitle.push(a.id);
    }
  }
  const available = byTitle;
  const titleSet = new Set(byTitle);

  // 3. Vérification Vidzy (optionnelle) pour les titres sans correspondance.
  let matchedByVidzy = 0;
  let availabilityUnknown = 0;
  if (options.checkVidzy) {
    const rest = tmdbAssets.filter((a) => !titleSet.has(a.id));
    const checks = await mapLimit(rest, VIDZY_CONCURRENCY, async (a) => {
      try {
        const info = await fetchVidzyAvailability(a.externalId);
        return { id: a.id, available: info?.available ?? null };
      } catch {
        return { id: a.id, available: null };
      }
    });
    const partition = partitionVidzyCoverageChecks(checks);
    appendCoverageIds(available, partition.available);
    appendCoverageIds(unavailable, partition.unavailable);
    availabilityUnknown = partition.unknown.length;
    matchedByVidzy = partition.available.length;
  } else {
    const rest = tmdbAssets.filter((a) => !titleSet.has(a.id));
    for (const asset of rest) unavailable.push(asset.id);
  }

  // 4. Écriture. Les fournisseurs de streaming restent toujours `true`.
  if (!dryRun) {
    for (const batch of chunk(available, UPDATE_CHUNK)) {
      await prisma.providerAsset.updateMany({
        where: { id: { in: batch } },
        data: { hasSources: true },
      });
    }
    for (const batch of chunk(unavailable, UPDATE_CHUNK)) {
      await prisma.providerAsset.updateMany({
        where: { id: { in: batch } },
        data: { hasSources: false },
      });
    }
    await prisma.providerAsset.updateMany({
      where: { provider: { in: [...STREAM_PROVIDERS] } },
      data: { hasSources: true },
    });
  }

  return {
    scanned: tmdbAssets.length,
    matchedByTitle,
    matchedByVidzy,
    availabilityUnknown,
    markedAvailable: available.length,
    markedUnavailable: unavailable.length,
    dryRun,
    durationMs: Date.now() - startedAt,
  };
}

export interface ResumableCoverageReport extends CoverageReport {
  totalAssets: number;
  complete: boolean;
  cursor: string | null;
  runId: string;
}

export async function markProviderCoverageResumable(options: {
  checkVidzy?: boolean;
  checkAllVidzy?: boolean;
  dryRun?: boolean;
  resume?: boolean;
  batchSize?: number;
  concurrency?: number;
  delayMs?: number;
  maxRuntimeMs?: number;
  progressStore?: CoverageProgressStore;
  onProgress?: (progress: { scanned: number; totalAssets: number; cursor: string | null }) => void;
} = {}): Promise<ResumableCoverageReport> {
  const startedAt = Date.now();
  const checkAllVidzy = options.checkAllVidzy ?? false;
  const checkVidzy = options.checkVidzy === true || checkAllVidzy;
  const dryRun = options.dryRun ?? false;
  const batchSize = options.batchSize ?? DEFAULT_COVERAGE_BATCH_SIZE;
  const concurrency = options.concurrency ?? VIDZY_CONCURRENCY;
  const delayMs = options.delayMs ?? 100;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 5_000) {
    throw new Error("La taille d'un lot de couverture doit être comprise entre 1 et 5000.");
  }
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > VIDZY_CONCURRENCY) {
    throw new Error(`La concurrence Vidzy doit être comprise entre 1 et ${VIDZY_CONCURRENCY}.`);
  }
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 60_000) {
    throw new Error("Le délai Vidzy doit être compris entre 0 et 60000 ms.");
  }
  if (options.maxRuntimeMs !== undefined && (!Number.isInteger(options.maxRuntimeMs) || options.maxRuntimeMs < 1_000)) {
    throw new Error("La durée maximale d'une tranche doit être d'au moins 1000 ms.");
  }
  if (options.resume && (!options.progressStore || dryRun)) {
    throw new Error("La reprise nécessite un scan avec écriture et un checkpoint.");
  }

  const readProgress = () => options.progressStore?.read(checkVidzy, checkAllVidzy) ?? Promise.resolve(null);
  const persistProgress = (progress: CoverageProgress) => {
    if (dryRun) return Promise.resolve();
    return options.progressStore?.write(progress) ?? Promise.resolve();
  };

  const execute = async (): Promise<ResumableCoverageReport> => {
    const streamAssets = await prisma.providerAsset.findMany({
      where: { provider: { in: [...STREAM_PROVIDERS] } },
      select: { title: true },
    });
    const streamTitles = new Set(streamAssets.map((asset) => normalizeTitleKey(asset.title)));
    let progress = await readProgress();

    if (options.resume) {
      if (!progress && !options.progressStore) throw new Error("Aucun checkpoint de couverture à reprendre.");
      if (progress && (progress.checkVidzy !== checkVidzy || progress.checkAllVidzy !== checkAllVidzy)) {
        throw new Error("Le mode de couverture Vidzy ne correspond pas au checkpoint; reprenez avec les mêmes options.");
      }
      if (progress?.complete) {
        return {
          scanned: progress.scanned,
          matchedByTitle: progress.matchedByTitle,
          matchedByVidzy: progress.matchedByVidzy,
          availabilityUnknown: progress.availabilityUnknown,
          markedAvailable: progress.matchedByTitle + progress.matchedByVidzy,
          markedUnavailable: progress.markedUnavailable,
          dryRun,
          durationMs: Date.now() - startedAt,
          totalAssets: progress.totalAssets,
          complete: true,
          cursor: progress.cursor,
          runId: progress.runId,
        };
      }
    } else if (progress && !progress.complete) {
      throw new Error("Un scan inachevé existe déjà; relancez avec --resume pour continuer sans doublons.");
    }

    if (!progress || progress.complete) {
      const lastAsset = await prisma.providerAsset.findFirst({
        where: { provider: "TMDB" },
        orderBy: { id: "desc" },
        select: { id: true },
      });
      const upperBoundId = lastAsset?.id ?? null;
      const totalAssets = upperBoundId
        ? await prisma.providerAsset.count({ where: { provider: "TMDB", id: { lte: upperBoundId } } })
        : 0;
      progress = createCoverageProgress({ checkVidzy, checkAllVidzy, upperBoundId, totalAssets });
      await persistProgress(progress);
    }

    let nextRequestAt = 0;
    let complete = false;

    while (true) {
      if (options.maxRuntimeMs !== undefined && Date.now() - startedAt >= options.maxRuntimeMs) break;
      await options.progressStore?.refreshLock();

      if (!progress.upperBoundId) {
        complete = true;
        break;
      }

      const idFilter: { gt?: string; lte: string } = {
        ...(progress.cursor ? { gt: progress.cursor } : {}),
        lte: progress.upperBoundId,
      };
      const batch: { id: string; externalId: string; title: string }[] = await prisma.providerAsset.findMany({
        where: { provider: "TMDB", id: idFilter },
        orderBy: { id: "asc" },
        take: batchSize,
        select: { id: true, externalId: true, title: true },
      });
      if (batch.length === 0) {
        complete = true;
        break;
      }

      const matchedIds: string[] = [];
      const unmatched: typeof batch = [];
      for (const asset of batch) {
        if (streamTitles.has(normalizeTitleKey(asset.title))) matchedIds.push(asset.id);
        else unmatched.push(asset);
      }

      const titleMatchedIds = new Set(matchedIds);
      const availableIds = matchedIds;
      const unavailableIds: string[] = [];
      let matchedByVidzy = 0;
      let availabilityUnknown = 0;
      if (checkVidzy) {
        const vidzyAssets = selectVidzyCoverageChecks(batch, titleMatchedIds, checkAllVidzy);
        const checks = await mapLimit(vidzyAssets, concurrency, async (asset) => {
          if (delayMs > 0) {
            const requestAt = Math.max(Date.now(), nextRequestAt);
            nextRequestAt = requestAt + delayMs;
            const waitMs = requestAt - Date.now();
            if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
          }
          try {
            const info = await fetchVidzyAvailability(asset.externalId);
            return { id: asset.id, available: info?.available ?? null };
          } catch {
            return { id: asset.id, available: null };
          }
        });
        const partition = partitionVidzyCoverageChecks(checks, titleMatchedIds);
        appendCoverageIds(availableIds, partition.available.filter((id) => !titleMatchedIds.has(id)));
        appendCoverageIds(unavailableIds, partition.unavailable);
        matchedByVidzy = partition.available.filter((id) => !titleMatchedIds.has(id)).length;
        availabilityUnknown = partition.unknown.length;
      } else {
        for (const asset of unmatched) unavailableIds.push(asset.id);
      }

      if (!dryRun) {
        for (const ids of chunk(availableIds, UPDATE_CHUNK)) {
          await prisma.providerAsset.updateMany({ where: { id: { in: ids } }, data: { hasSources: true } });
        }
        for (const ids of chunk(unavailableIds, UPDATE_CHUNK)) {
          await prisma.providerAsset.updateMany({ where: { id: { in: ids } }, data: { hasSources: false } });
        }
      }

      progress = {
        ...progress,
        cursor: batch[batch.length - 1].id,
        scanned: progress.scanned + batch.length,
        matchedByTitle: progress.matchedByTitle + matchedIds.length,
        matchedByVidzy: progress.matchedByVidzy + matchedByVidzy,
        markedUnavailable: progress.markedUnavailable + unavailableIds.length,
        availabilityUnknown: progress.availabilityUnknown + availabilityUnknown,
        updatedAt: new Date().toISOString(),
      };
      await persistProgress(progress);
      options.onProgress?.({ scanned: progress.scanned, totalAssets: progress.totalAssets, cursor: progress.cursor });
    }

    if (complete) {
      if (!dryRun) {
        await prisma.providerAsset.updateMany({
          where: { provider: { in: [...STREAM_PROVIDERS] } },
          data: { hasSources: true },
        });
      }
      progress = { ...progress, complete: true, updatedAt: new Date().toISOString() };
      await persistProgress(progress);
    }

    return {
      scanned: progress.scanned,
      matchedByTitle: progress.matchedByTitle,
      matchedByVidzy: progress.matchedByVidzy,
      availabilityUnknown: progress.availabilityUnknown,
      markedAvailable: progress.matchedByTitle + progress.matchedByVidzy,
      markedUnavailable: progress.markedUnavailable,
      dryRun,
      durationMs: Date.now() - startedAt,
      totalAssets: progress.totalAssets,
      complete,
      cursor: progress.cursor,
      runId: progress.runId,
    };
  };

  return execute();
}
