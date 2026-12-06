import { prisma } from "@/lib/prisma";
import { buildNewsletterDigest, getNewsletterPeriodKey } from "@/lib/newsletter-digest";
import { sendNewsletterCampaign } from "@/lib/resend-newsletter";

const CONTENT_TYPES = ["MOVIE", "SERIES", "ANIME"] as const;
const NEWSLETTER_PROVIDERS = ["FRENCHMANGA", "FRENCHSTREAM", "FSTREAMTV", "TMDB"];

export interface NewsletterRunResult {
  success: boolean;
  skipped?: boolean;
  alreadyProcessed?: boolean;
  reason?: string;
  periodKey?: string;
  recipientCount?: number;
  sent?: number;
  failed?: number;
  error?: string;
}

function isUniqueConflict(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

export async function runWeeklyNewsletter(): Promise<NewsletterRunResult> {
  if (process.env.DATABASE_READY !== "true") {
    throw new Error("Base de données indisponible.");
  }

  const subscribers = await prisma.newsletterSubscriber.findMany({
    where: { unsubscribedAt: null },
    select: { email: true, unsubscribeToken: true },
  });
  if (subscribers.length === 0) {
    return { success: true, skipped: true, reason: "Aucun inscrit." };
  }

  const [trendingGroups, latest] = await Promise.all([
    Promise.all(CONTENT_TYPES.map((contentType) =>
      prisma.providerAsset.findMany({
        where: {
          provider: { in: NEWSLETTER_PROVIDERS },
          contentType,
          isPublished: true,
          isDuplicate: false,
          hasSources: true,
          trendingRank: { not: null },
        },
        orderBy: { trendingRank: "asc" },
        take: 3,
        select: { title: true, contentType: true, releaseYear: true },
      }),
    )),
    prisma.providerAsset.findMany({
      where: {
        provider: { in: NEWSLETTER_PROVIDERS },
        isPublished: true,
        isDuplicate: false,
        hasSources: true,
      },
      orderBy: { firstSeenAt: "desc" },
      take: 8,
      select: { title: true, contentType: true, releaseYear: true },
    }),
  ]);
  const content = buildNewsletterDigest(trendingGroups.flat(), latest);
  const periodKey = getNewsletterPeriodKey(new Date());

  let campaignId: string;
  try {
    const campaign = await prisma.newsletterCampaign.create({
      data: {
        periodKey,
        title: content.title,
        recipientCount: subscribers.length,
      },
      select: { id: true },
    });
    campaignId = campaign.id;
  } catch (error) {
    if (isUniqueConflict(error)) {
      return { success: true, alreadyProcessed: true, periodKey };
    }
    throw error;
  }

  const delivery = await sendNewsletterCampaign(
    subscribers,
    content,
  );
  const status = delivery.failed === 0 ? "SENT" : delivery.sent === 0 ? "FAILED" : "PARTIAL";
  await prisma.newsletterCampaign.update({
    where: { id: campaignId },
    data: { sentCount: delivery.sent, failedCount: delivery.failed, status },
  });

  return {
    success: delivery.failed === 0,
    periodKey,
    recipientCount: subscribers.length,
    sent: delivery.sent,
    failed: delivery.failed,
    error: delivery.error,
  };
}