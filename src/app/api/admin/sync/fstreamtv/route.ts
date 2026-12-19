import { NextResponse } from "next/server";
import { getCurrentUser, hasSuperAdminAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { FSTREAMTV_PROVIDER } from "@/modules/providers/fstreamtv/fstreamtv.client";
import { syncFStreamTvCatalog } from "@/modules/providers/fstreamtv/fstreamtv.sync";

const MAX_PAGES = 20;

async function requireSuperAdmin() {
  const user = await getCurrentUser();
  if (!user || !hasSuperAdminAccess(user.role)) return null;
  return user;
}

export async function GET() {
  if (!(await requireSuperAdmin())) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Action réservée au super administrateur." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const [total, movies, series, runs] = await Promise.all([
      prisma.providerAsset.count({ where: { provider: FSTREAMTV_PROVIDER } }),
      prisma.providerAsset.count({ where: { provider: FSTREAMTV_PROVIDER, contentType: "MOVIE" } }),
      prisma.providerAsset.count({ where: { provider: FSTREAMTV_PROVIDER, contentType: "SERIES" } }),
      prisma.providerSyncRun.findMany({
        where: { provider: FSTREAMTV_PROVIDER },
        orderBy: { startedAt: "desc" },
        take: 8,
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        assets: { total, movies, series },
        runs: runs.map((run) => ({
          id: run.id,
          status: run.status,
          pagesFetched: run.pagesFetched,
          assetsUpserted: run.assetsUpserted,
          assetsPruned: run.assetsPruned,
          error: run.error,
          startedAt: run.startedAt.toISOString(),
          finishedAt: run.finishedAt?.toISOString() ?? null,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { success: false, message: "Base indisponible." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(request: Request) {
  if (!(await requireSuperAdmin())) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Action réservée au super administrateur." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  let pages = 2;
  try {
    const body: unknown = await request.json();
    if (
      typeof body === "object" && body !== null &&
      "pages" in body && typeof body.pages === "number" && Number.isFinite(body.pages)
    ) {
      pages = Math.min(Math.max(Math.floor(body.pages), 1), MAX_PAGES);
    }
  } catch {
    // Corps vide ou invalide : utiliser le nombre de pages par défaut.
  }

  try {
    const report = await syncFStreamTvCatalog({ filmPages: pages, seriesPages: pages });
    return NextResponse.json(
      {
        success: true,
        message: `Synchronisation FSTREAMTV terminée : ${report.fetchedMovies} films et ${report.fetchedSeries} séries importés (${report.upserted} fiches traitées). Aucune fiche obsolète n'a été supprimée.`,
        report,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: `Erreur lors de la synchronisation FSTREAMTV : ${error instanceof Error ? error.message : "erreur inconnue"}`,
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}