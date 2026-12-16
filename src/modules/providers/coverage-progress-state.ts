import { randomUUID } from "node:crypto";

const COVERAGE_PROGRESS_VERSION = 1;

export interface CoverageProgress {
  version: 1;
  runId: string;
  checkVidzy: boolean;
  checkAllVidzy: boolean;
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
  checkAllVidzy?: boolean;
  upperBoundId: string | null;
  totalAssets: number;
}): CoverageProgress {
  const now = new Date().toISOString();
  return {
    version: COVERAGE_PROGRESS_VERSION,
    runId: randomUUID(),
    checkVidzy: options.checkVidzy,
    checkAllVidzy: options.checkAllVidzy ?? false,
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

export function parseCoverageProgress(
  value: unknown,
  checkVidzy?: boolean,
  checkAllVidzy?: boolean,
): CoverageProgress {
  if (!value || typeof value !== "object") throw new Error("Le checkpoint de couverture est invalide.");
  const progress = value as Partial<CoverageProgress>;
  const savedCheckAllVidzy = progress.checkAllVidzy === undefined ? false : progress.checkAllVidzy;
  if (
    progress.version !== COVERAGE_PROGRESS_VERSION ||
    typeof progress.runId !== "string" ||
    (checkVidzy !== undefined && progress.checkVidzy !== checkVidzy) ||
    typeof savedCheckAllVidzy !== "boolean" ||
    (checkAllVidzy !== undefined && savedCheckAllVidzy !== checkAllVidzy) ||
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
  return { ...progress, checkAllVidzy: savedCheckAllVidzy } as CoverageProgress;
}