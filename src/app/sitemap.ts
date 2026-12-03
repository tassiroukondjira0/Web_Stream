import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getAllMedias } from "@/lib/catalog";
import { getAppUrl } from "@/lib/env";
import { providerItemHref } from "@/lib/provider-catalog.types";
import { prisma } from "@/lib/prisma";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const baseUrl = getAppUrl();
  const medias = await getAllMedias();

  // Pages statiques principales
  const staticPages: MetadataRoute.Sitemap = [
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

  // Les fiches anime ont des routes fournisseur dédiées, pas /animes/[slug].
  const dynamicPages: MetadataRoute.Sitemap = medias
    .filter((m) => m.isPublished && (m.type === "MOVIE" || m.type === "SERIES"))
    .map((item) => ({
      url: item.type === "MOVIE" ? `${baseUrl}/films/${item.slug}` : `${baseUrl}/series/${item.slug}`,
      lastModified: new Date("2026-10-12"),
      changeFrequency: "weekly" as const,
      priority: 0.85,
    }));

  const providerAssets =
    process.env.DATABASE_READY === "true"
      ? await prisma.providerAsset
          .findMany({
            where: {
              isPublished: true,
              isDuplicate: false,
              hasSources: true,
              OR: [
                { provider: "FRENCHMANGA", contentType: "ANIME" },
                { provider: "FRENCHSTREAM" },
                { provider: "FSTREAMTV", contentType: { in: ["MOVIE", "SERIES"] } },
                { provider: "TMDB" },
              ],
            },
            select: {
              provider: true,
              externalId: true,
              contentType: true,
              lastSeenAt: true,
            },
          })
          .catch(() => [])
      : [];

  const providerPages: MetadataRoute.Sitemap = providerAssets.map((asset) => ({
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

  return [...staticPages, ...dynamicPages, ...providerPages];
}
