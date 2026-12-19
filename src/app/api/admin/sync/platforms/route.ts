import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PLATFORM_SYNC_PROVIDER } from "@/modules/providers/tmdb/platform.sync";
import { TMDB_PROVIDER } from "@/modules/providers/tmdb/tmdb.client";

/**
 * Synchro des plateformes de diffusion (Netflix, Prime Video, Disney+,
 * Paramount+, Apple TV+) — métadonnées TMDB via `/discover`.
 *
 * - GET  : état de la synchro (compteurs de titres tagués + historique).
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
    const [tagged, runs] = await Promise.all([
      prisma.providerAsset.count({
        where: { provider: TMDB_PROVIDER, platforms: { not: null } },
      }),
      prisma.providerSyncRun.findMany({
        where: { provider: PLATFORM_SYNC_PROVIDER },
        orderBy: { startedAt: "desc" },
        take: 8,
      }),
    ]);

    return NextResponse.json({
      success: true,
      assets: { tagged },
      runs: runs.map((r) => ({
        id: r.id,
        status: r.status,
        pagesFetched: r.pagesFetched,
        assetsUpserted: r.assetsUpserted,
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
    { success: false, message: "La synchronisation des plateformes TMDB a été désactivée pour le catalogue public." },
    { status: 410 },
  );
}





