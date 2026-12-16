import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import {
  markProviderCoverageResumable,
  type CoverageProgressStore,
  type ResumableCoverageReport,
} from "./coverage";
import { parseCoverageProgress, type CoverageProgress } from "./coverage-progress-state";

const DASHBOARD_JOB_ID = "vidzy-coverage";
const LOCK_TTL_MS = 2 * 60 * 1000;
const SLICE_RUNTIME_MS = 30_000;
const SLICE_BATCH_SIZE = 30;

export type CoverageDashboardJobStatus = "IDLE" | "RUNNING" | "PAUSED" | "COMPLETED" | "FAILED";

export interface CoverageDashboardJobView {
  status: CoverageDashboardJobStatus;
  runId: string | null;
  scanned: number;
  totalAssets: number;
  matchedByTitle: number;
  matchedByVidzy: number;
  markedUnavailable: number;
  availabilityUnknown: number;
  percent: number;
  error: string | null;
  updatedAt: string | null;
}

interface CoverageDashboardJobRecord {
  status: string;
  progress: unknown;
  error: string | null;
  lockExpiresAt: Date | null;
  updatedAt: Date;
}

export function toCoverageDashboardJobView(
  record: CoverageDashboardJobRecord | null,
  now = Date.now(),
): CoverageDashboardJobView {
  if (!record) {
    return {
      status: "IDLE",
      runId: null,
      scanned: 0,
      totalAssets: 0,
      matchedByTitle: 0,
      matchedByVidzy: 0,
      markedUnavailable: 0,
      availabilityUnknown: 0,
      percent: 0,
      error: null,
      updatedAt: null,
    };
  }

  let progress: CoverageProgress | null = null;
  try {
    if (record.progress) progress = parseCoverageProgress(record.progress);
  } catch {
    // Keep malformed persisted data from making the admin status endpoint fail.
  }
  const knownStatus: CoverageDashboardJobStatus[] = ["RUNNING", "PAUSED", "COMPLETED", "FAILED"];
  let status: CoverageDashboardJobStatus = knownStatus.includes(record.status as CoverageDashboardJobStatus)
    ? (record.status as CoverageDashboardJobStatus)
    : "IDLE";
  if (status === "RUNNING" && record.lockExpiresAt && record.lockExpiresAt.getTime() <= now) {
    status = "PAUSED";
  }

  return {
    status,
    runId: progress?.runId ?? null,
    scanned: progress?.scanned ?? 0,
    totalAssets: progress?.totalAssets ?? 0,
    matchedByTitle: progress?.matchedByTitle ?? 0,
    matchedByVidzy: progress?.matchedByVidzy ?? 0,
    markedUnavailable: progress?.markedUnavailable ?? 0,
    availabilityUnknown: progress?.availabilityUnknown ?? 0,
    percent: progress?.totalAssets
      ? Math.min(100, Math.floor((progress.scanned / progress.totalAssets) * 100))
      : 0,
    error: record.error,
    updatedAt: record.updatedAt.toISOString(),
  };
}

async function ensureDashboardJob() {
  return prisma.providerCoverageJob.upsert({
    where: { id: DASHBOARD_JOB_ID },
    create: { id: DASHBOARD_JOB_ID },
    update: {},
  });
}

export async function getCoverageDashboardJob(): Promise<CoverageDashboardJobView> {
  const record = await prisma.providerCoverageJob.findUnique({
    where: { id: DASHBOARD_JOB_ID },
    select: { status: true, progress: true, error: true, lockExpiresAt: true, updatedAt: true },
  });
  return toCoverageDashboardJobView(record);
}

export async function runCoverageDashboardSlice(): Promise<CoverageDashboardJobView> {
  await ensureDashboardJob();
  const token = randomUUID();
  const now = new Date();
  const acquired = await prisma.providerCoverageJob.updateMany({
    where: {
      id: DASHBOARD_JOB_ID,
      OR: [{ lockToken: null }, { lockExpiresAt: { lt: now } }],
    },
    data: {
      status: "RUNNING",
      lockToken: token,
      lockExpiresAt: new Date(now.getTime() + LOCK_TTL_MS),
      error: null,
    },
  });

  if (acquired.count !== 1) return getCoverageDashboardJob();

  const ownsLock = { id: DASHBOARD_JOB_ID, lockToken: token };
  const refreshLock = async (): Promise<void> => {
    const refreshed = await prisma.providerCoverageJob.updateMany({
      where: ownsLock,
      data: { lockExpiresAt: new Date(Date.now() + LOCK_TTL_MS) },
    });
    if (refreshed.count !== 1) throw new Error("Le verrou du scan de couverture a expiré.");
  };

  const store: CoverageProgressStore = {
    async read(checkVidzy, checkAllVidzy) {
      const current = await prisma.providerCoverageJob.findUnique({
        where: { id: DASHBOARD_JOB_ID },
        select: { progress: true },
      });
      return current?.progress ? parseCoverageProgress(current.progress, checkVidzy, checkAllVidzy) : null;
    },
    async write(progress) {
      const saved = await prisma.providerCoverageJob.updateMany({
        where: ownsLock,
        data: {
          progress: JSON.parse(JSON.stringify(progress)),
          lockExpiresAt: new Date(Date.now() + LOCK_TTL_MS),
          status: "RUNNING",
          error: null,
        },
      });
      if (saved.count !== 1) throw new Error("Le verrou du scan de couverture a expiré.");
    },
    refreshLock,
  };

  try {
    const current = await prisma.providerCoverageJob.findUnique({
      where: { id: DASHBOARD_JOB_ID },
      select: { progress: true },
    });
    const currentProgress = current?.progress ? parseCoverageProgress(current.progress, true) : null;
    if (currentProgress?.complete) {
      await prisma.providerCoverageJob.updateMany({
        where: ownsLock,
        data: { progress: Prisma.DbNull, startedAt: new Date(), finishedAt: null },
      });
    } else if (!currentProgress) {
      await prisma.providerCoverageJob.updateMany({
        where: ownsLock,
        data: { startedAt: new Date(), finishedAt: null },
      });
    }

    const report: ResumableCoverageReport = await markProviderCoverageResumable({
      checkVidzy: true,
      resume: true,
      batchSize: SLICE_BATCH_SIZE,
      concurrency: 12,
      delayMs: 100,
      maxRuntimeMs: SLICE_RUNTIME_MS,
      progressStore: store,
    });
    const finishedAt = new Date();
    const released = await prisma.providerCoverageJob.updateMany({
      where: ownsLock,
      data: {
        status: report.complete ? "COMPLETED" : "PAUSED",
        lockToken: null,
        lockExpiresAt: null,
        error: null,
        finishedAt: report.complete ? finishedAt : null,
      },
    });
    if (released.count !== 1) throw new Error("Le verrou du scan de couverture a expiré.");
    return getCoverageDashboardJob();
  } catch {
    await prisma.providerCoverageJob.updateMany({
      where: ownsLock,
      data: {
        status: "FAILED",
        lockToken: null,
        lockExpiresAt: null,
        error: "La tranche a échoué; les lots validés sont conservés. Réessayez pour reprendre.",
      },
    }).catch(() => undefined);
    return getCoverageDashboardJob();
  }
}