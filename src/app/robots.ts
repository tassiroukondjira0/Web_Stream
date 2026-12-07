import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getAppUrl } from "@/lib/env";
import { getAdditionalSitemapIds } from "@/lib/sitemap-data";

export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  const baseUrl = getAppUrl();
  const additionalSitemaps = await getAdditionalSitemapIds();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/films", "/films/", "/series", "/series/", "/nouveautes"],
        disallow: [
          "/admin",
          "/admin/",
          "/api/",
          "/mon-compte",
          "/mon-compte/",
          "/connexion",
          "/inscription",
        ],
      },
    ],
    sitemap: [
      `${baseUrl}/sitemap.xml`,
      ...additionalSitemaps.map(({ id }) => `${baseUrl}/sitemaps/sitemap/${id}.xml`),
    ],
  };
}
