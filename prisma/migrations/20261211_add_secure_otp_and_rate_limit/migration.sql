CREATE TYPE "TemporaryCodePurpose" AS ENUM (
  'EMAIL_VERIFICATION',
  'TWO_FACTOR',
  'PASSWORD_RESET'
);

ALTER TABLE "users"
ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

UPDATE "users" SET "sessionVersion" = 1;

UPDATE "users"
SET "verificationCode" = NULL,
    "verificationCodeExpiry" = NULL,
    "resetCode" = NULL,
    "resetCodeExpiry" = NULL;

CREATE TABLE "temporary_codes" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "purpose" "TemporaryCodePurpose" NOT NULL,
  "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "failedAttempts" INTEGER NOT NULL DEFAULT 0,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "temporary_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "temporary_codes_userId_purpose_key"
ON "temporary_codes"("userId", "purpose");

CREATE INDEX "temporary_codes_purpose_expiresAt_idx"
ON "temporary_codes"("purpose", "expiresAt");

CREATE INDEX "temporary_codes_expiresAt_idx"
ON "temporary_codes"("expiresAt");

ALTER TABLE "temporary_codes"
ADD CONSTRAINT "temporary_codes_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "rate_limit_buckets" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "resetAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "rate_limit_buckets_resetAt_idx"
ON "rate_limit_buckets"("resetAt");