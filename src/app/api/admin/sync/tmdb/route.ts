import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { TMDB_PROVIDER } from "@/modules/providers/tmdb/tmdb.client";

/**
 * Synchro incrémentale du catalogue TMDB (films + séries lus via Vidzy).
 *
 * - GET  : état du catalogue TMDB (compteurs + historique des synchros).
 * - POST : lance une synchro (nombre de pages par liste paramétrable).
 */

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return null;
  return user;
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Action réservée aux administrateurs." },
      { status: 403 },
    );
  }

  try {
    const [total, movies, series, runs] = await Promise.all([
      prisma.providerAsset.count({ where: { provider: TMDB_PROVIDER } }),
      prisma.providerAsset.count({
        where: { provider: TMDB_PROVIDER, contentType: "MOVIE" },
      }),
      prisma.providerAsset.count({
        where: { provider: TMDB_PROVIDER, contentType: "SERIES" },
      }),
      prisma.providerSyncRun.findMany({
        where: { provider: TMDB_PROVIDER },
        orderBy: { startedAt: "desc" },
        take: 8,
      }),
    ]);

    return NextResponse.json({
      success: true,
      assets: { total, movies, series, animes: 0 },
      runs: runs.map((r) => ({
        id: r.id,
        status: r.status,
        pagesFetched: r.pagesFetched,
        assetsUpserted: r.assetsUpserted,
        assetsPruned: r.assetsPruned,
        error: r.error,
        startedAt: r.startedAt.toISOString(),
        finishedAt: r.finishedAt?.toISOString() ?? null,
      })),
    });
  } catch {
    return NextResponse.json({ success: false, message: "Base indisponible." }, { status: 500 });
  }
}

export async function POST() {
  if (!(await requireAdmin())) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Action réservée aux administrateurs." },
      { status: 403 },
    );
  }
  return NextResponse.json(
    { success: false, message: "La synchronisation des films et séries TMDB a été désactivée." },
    { status: 410 },
  );
}





