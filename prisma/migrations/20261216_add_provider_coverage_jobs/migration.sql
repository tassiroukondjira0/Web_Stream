CREATE TABLE "provider_coverage_jobs" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IDLE',
    "progress" JSONB,
    "error" TEXT,
    "lockToken" TEXT,
    "lockExpiresAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "provider_coverage_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "provider_coverage_jobs_status_lockExpiresAt_idx"
    ON "provider_coverage_jobs"("status", "lockExpiresAt");