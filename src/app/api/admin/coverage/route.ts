import { NextResponse } from "next/server";
import { getCurrentUser, hasSuperAdminAccess } from "@/lib/auth";
import {
  getCoverageDashboardJob,
  runCoverageDashboardSlice,
} from "@/modules/providers/coverage-dashboard";

export const maxDuration = 60;

/**
 * Passe de couverture — met à jour `hasSources` sur les assets TMDB.
 *
 * - GET : retourne l'état durable et la progression du scan.
 * - POST : exécute une tranche, puis conserve le checkpoint pour la reprise.
 *
 * Seuls les administrateurs peuvent déclencher cette opération.
 */

async function requireSuperAdmin() {
  const user = await getCurrentUser();
  if (!user || !hasSuperAdminAccess(user.role)) return null;
  return user;
}

export async function GET() {
  if (!(await requireSuperAdmin())) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Action réservée au super administrateur." },
      { status: 403 },
    );
  }

  try {
    return NextResponse.json(
      { success: true, job: await getCoverageDashboardJob() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { success: false, message: "Impossible de lire l'état de la couverture." },
      { status: 500 },
    );
  }
}

export async function POST() {
  if (!(await requireSuperAdmin())) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Action réservée au super administrateur." },
      { status: 403 },
    );
  }

  try {
    const job = await runCoverageDashboardSlice();
    return NextResponse.json(
      {
        success: job.status !== "FAILED",
        message:
          job.status === "COMPLETED"
            ? "La couverture Vidzy est terminée."
            : job.status === "RUNNING"
              ? "Une tranche de couverture est déjà en cours."
              : job.status === "FAILED"
                ? job.error
                : "Tranche terminée; le checkpoint est conservé pour la reprise.",
        job,
      },
      {
        status: job.status === "RUNNING" ? 202 : job.status === "FAILED" ? 500 : 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return NextResponse.json(
      { success: false, message: "Erreur lors de la passe de couverture; le checkpoint est conservé." },
      { status: 500 },
    );
  }
}
