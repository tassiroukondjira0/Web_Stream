ALTER TABLE "newsletter_subscribers"
ADD COLUMN "unsubscribeToken" TEXT;

UPDATE "newsletter_subscribers"
SET "unsubscribeToken" = gen_random_uuid()::text
WHERE "unsubscribeToken" IS NULL;

ALTER TABLE "newsletter_subscribers"
ALTER COLUMN "unsubscribeToken" SET NOT NULL,
ADD COLUMN "unsubscribedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "newsletter_subscribers_unsubscribeToken_key"
ON "newsletter_subscribers"("unsubscribeToken");