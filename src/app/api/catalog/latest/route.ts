import { NextResponse } from "next/server";
import { getLatestPartnerAssets } from "@/lib/provider-catalog";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limitValue = Number(searchParams.get("limit") || 48);

  if (!Number.isInteger(limitValue) || limitValue < 1) {
    return NextResponse.json({ error: "limit doit être un entier positif." }, { status: 400 });
  }

  try {
    const items = await getLatestPartnerAssets(Math.min(limitValue, 60));
    return NextResponse.json(
      {
        items: items.map((item) => ({
          id: item.id,
          externalId: item.externalId,
          provider: item.provider,
          type: item.contentType,
          title: item.title,
          releaseYear: item.releaseYear,
          posterUrl: item.posterUrl,
          totalEpisodes: item.totalEpisodes,
          categorySlug: item.categorySlug ?? null,
          language: item.language ?? null,
          theme: item.theme ?? null,
        })),
      },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900" } },
    );
  } catch (error) {
    console.error("Latest catalog API error:", error);
    return NextResponse.json(
      { error: "Impossible de récupérer les nouveautés." },
      { status: 500 },
    );
  }
}