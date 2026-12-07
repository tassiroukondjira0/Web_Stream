import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getAppUrl } from "@/lib/env";
import { getAdditionalSitemapIds, getSitemapPage } from "@/lib/sitemap-data";

export async function generateSitemaps(): Promise<{ id: number }[]> {
  return getAdditionalSitemapIds();
}

export default async function sitemap(props: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  await connection();
  const sitemapId = Number(await props.id);
  if (!Number.isSafeInteger(sitemapId) || sitemapId < 0) return [];
  return getSitemapPage(sitemapId + 1, getAppUrl());
}