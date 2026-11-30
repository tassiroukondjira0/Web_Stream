CREATE TABLE "notification_broadcasts" (
    "id" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "senderName" TEXT NOT NULL,
    "senderEmail" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "target" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "recipientCount" INTEGER NOT NULL DEFAULT 0,
    "pushCount" INTEGER NOT NULL DEFAULT 0,
    "newsletterSentCount" INTEGER NOT NULL DEFAULT 0,
    "newsletterFailedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_broadcasts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notification_broadcasts_createdAt_idx" ON "notification_broadcasts"("createdAt");
CREATE INDEX "notification_broadcasts_senderId_createdAt_idx" ON "notification_broadcasts"("senderId", "createdAt");