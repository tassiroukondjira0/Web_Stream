import type { MetadataRoute } from "next";
import type { Prisma } from "@/generated/client";
import { getSitemapIds, getSitemapRange, SITEMAP_URL_LIMIT } from "@/lib/sitemap";
import { providerItemHref } from "@/lib/provider-catalog.types";
import { prisma } from "@/lib/prisma";

function getStaticPages(baseUrl: string): MetadataRoute.Sitemap {
  return [
    {
      url: baseUrl,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/films`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/series`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/animes`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/nouveautes`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/premium`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/conditions`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/confidentialite`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/mentions-legales`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "monthly",
      priority: 0.3,
    },
  ];
}

function getPublishedMediaWhere(): Prisma.MediaWhereInput {
  return {
    isPublished: true,
    type: { in: ["MOVIE", "SERIES"] },
    OR: [{ rightsValidUntil: null }, { rightsValidUntil: { gte: new Date() } }],
  };
}

function getProviderAssetWhere(): Prisma.ProviderAssetWhereInput {
  return {
    isPublished: true,
    isDuplicate: false,
    hasSources: true,
    OR: [
      { provider: "FRENCHMANGA", contentType: "ANIME" },
      { provider: "FRENCHSTREAM" },
      { provider: "FSTREAMTV", contentType: { in: ["MOVIE", "SERIES"] } },
      { provider: "TMDB" },
    ],
  };
}

async function getSitemapCounts(): Promise<{ localCount: number; providerCount: number }> {
  if (process.env.DATABASE_READY !== "true") return { localCount: 0, providerCount: 0 };

  const [localCount, providerCount] = await Promise.all([
    prisma.media.count({ where: getPublishedMediaWhere() }).catch(() => 0),
    prisma.providerAsset.count({ where: getProviderAssetWhere() }).catch(() => 0),
  ]);
  return { localCount, providerCount };
}

async function getLocalPages(
  baseUrl: string,
  skip: number,
  take: number,
): Promise<MetadataRoute.Sitemap> {
  if (take <= 0 || process.env.DATABASE_READY !== "true") return [];

  try {
    const medias = await prisma.media.findMany({
      where: getPublishedMediaWhere(),
      select: { slug: true, type: true },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip,
      take,
    });
    return medias.map((item) => ({
      url: item.type === "MOVIE" ? `${baseUrl}/films/${item.slug}` : `${baseUrl}/series/${item.slug}`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "weekly",
      priority: 0.85,
    }));
  } catch {
    return [];
  }
}

export async function getAdditionalSitemapIds(): Promise<{ id: number }[]> {
  const { localCount, providerCount } = await getSitemapCounts();
  const totalUrlCount = getStaticPages("").length + localCount + providerCount;
  return getSitemapIds(Math.max(0, totalUrlCount - SITEMAP_URL_LIMIT));
}

export async function getSitemapPage(pageIndex: number, baseUrl: string): Promise<MetadataRoute.Sitemap> {
  const range = getSitemapRange(pageIndex);
  if (!range) return [];

  const staticPages = getStaticPages(baseUrl);
  const { localCount, providerCount } = await getSitemapCounts();
  const localStart = Math.max(0, range.start - staticPages.length);
  const localEnd = Math.min(localCount, Math.max(0, range.end - staticPages.length));
  const localTake = Math.max(0, localEnd - localStart);
  const localPages = await getLocalPages(baseUrl, localStart, localTake);

  const providerStart = Math.max(0, range.start - staticPages.length - localCount);
  const providerEnd = Math.max(0, range.end - staticPages.length - localCount);
  const providerTake = Math.min(providerCount - providerStart, Math.max(0, providerEnd - providerStart));
  let providerPages: MetadataRoute.Sitemap = [];

  if (providerTake > 0 && process.env.DATABASE_READY === "true") {
    const providerAssets = await prisma.providerAsset
      .findMany({
        where: getProviderAssetWhere(),
        select: {
          provider: true,
          externalId: true,
          contentType: true,
          lastSeenAt: true,
        },
        orderBy: { id: "asc" },
        skip: providerStart,
        take: providerTake,
      })
      .catch(() => []);

    providerPages = providerAssets.map((asset) => ({
      url: `${baseUrl}${providerItemHref({
        provider: asset.provider,
        externalId: asset.externalId,
        contentType: asset.contentType,
        sourceType: null,
      })}`,
      lastModified: asset.lastSeenAt,
      changeFrequency: "weekly",
      priority: 0.75,
    }));
  }

  return [...staticPages.slice(range.start, range.end), ...localPages, ...providerPages];
}