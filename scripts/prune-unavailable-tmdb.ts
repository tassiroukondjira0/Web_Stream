import "dotenv/config";
import { prisma } from "@/lib/prisma";
import {
  buildTmdbPrunePlan,
  type FrenchStreamCandidate,
  type FstreamTvCandidate,
  type TmdbPruneCandidate,
} from "@/modules/providers/tmdb/prune-unavailable";
import type { PartnerItem } from "@/modules/providers/partner/partner.types";
import { fetchFstreamTvCatalogPage } from "@/modules/providers/fstreamtv/fstreamtv.client";
import { syncFStreamTvCatalog } from "@/modules/providers/fstreamtv/fstreamtv.sync";

const MAX_CATALOG_PAGES = 1500;
const DELETE_BATCH_SIZE = 5000;

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "erreur inconnue";
  return message.replace(/(?:postgres(?:ql)?:\/\/)[^\s]+/gi, "[URL de base masquée]");
}

async function collectFstreamTvCatalog(): Promise<{
  items: FstreamTvCandidate[];
  pagesFetched: number;
}> {
  const items: FstreamTvCandidate[] = [];
  const report = await syncFStreamTvCatalog(
    {
      filmPages: MAX_CATALOG_PAGES,
      seriesPages: MAX_CATALOG_PAGES,
      dryRun: true,
      delayMs: 200,
      maxRetries: 3,
      retryDelayMs: 500,
    },
    {
      async fetchPage(kind, page): Promise<PartnerItem[] | null> {
        const pageItems = await fetchFstreamTvCatalogPage(kind, page);
        if (pageItems) {
          items.push(...pageItems.map((item) => ({ ...item, kind })));
        }
        return pageItems;
      },
      async createRun() {
        throw new Error("Le relevé FSTREAMTV ne doit pas créer de suivi en base.");
      },
      async finishRun() {},
      async upsert() {
        throw new Error("Le relevé FSTREAMTV ne doit rien écrire en base.");
      },
    },
  );

  return { items, pagesFetched: report.pagesFetched };
}

async function deleteTmdbAssets(assets: TmdbPruneCandidate[]): Promise<number> {
  let deleted = 0;
  for (let offset = 0; offset < assets.length; offset += DELETE_BATCH_SIZE) {
    const batch = assets.slice(offset, offset + DELETE_BATCH_SIZE);
    const result = await prisma.providerAsset.deleteMany({
      where: {
        id: { in: batch.map((asset) => asset.id) },
        provider: "TMDB",
        hasSources: false,
      },
    });
    deleted += result.count;
    console.log(`  Suppression TMDB : ${deleted} / ${assets.length}`);
  }
  return deleted;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  if (args.has("--help")) {
    console.log(
      "Usage: npm run catalog:prune-unavailable-tmdb -- [--write --confirm-production --confirm-delete-count=<aperçu>]\n" +
        "Sans --write, affiche un aperçu et ne modifie pas la base. Le relevé FSTREAMTV complet reste en lecture seule.",
    );
    return;
  }

  const write = args.has("--write");
  const confirmedCountArg = process.argv.find((arg) => arg.startsWith("--confirm-delete-count="));
  const confirmedCount = confirmedCountArg
    ? Number.parseInt(confirmedCountArg.slice("--confirm-delete-count=".length), 10)
    : null;
  if (
    write &&
    (!args.has("--confirm-production") || !Number.isSafeInteger(confirmedCount) || confirmedCount! < 0)
  ) {
    throw new Error(
      "Pour écrire en production, ajoute --confirm-production et --confirm-delete-count=<nombre validé dans l'aperçu>.",
    );
  }

  console.log("Relevé FSTREAMTV complet (lecture seule)…");
  const [tmdbAssets, frenchStreamAssets] = await Promise.all([
    prisma.providerAsset.findMany({
      where: { provider: "TMDB", hasSources: false },
      select: {
        id: true,
        externalId: true,
        title: true,
        releaseYear: true,
        contentType: true,
        hasSources: true,
      },
    }),
    prisma.providerAsset.findMany({
      where: { provider: "FRENCHSTREAM", hasSources: true },
      select: {
        externalId: true,
        title: true,
        releaseYear: true,
        contentType: true,
        hasSources: true,
      },
    }),
  ]);

  const fstreamTvCatalog = await collectFstreamTvCatalog();
  console.log(`  Pages FSTREAMTV parcourues : ${fstreamTvCatalog.pagesFetched}`);
  console.log(`  Fiches FSTREAMTV trouvées : ${fstreamTvCatalog.items.length}`);

  const plan = buildTmdbPrunePlan(
    tmdbAssets,
    frenchStreamAssets as FrenchStreamCandidate[],
    fstreamTvCatalog.items,
  );

  console.log("\nAperçu (aucune fiche partenaire ne sera modifiée) :");
  console.log(`  TMDB sans source : ${tmdbAssets.length}`);
  console.log(`  Protégées par FRENCHSTREAM (hasSources=true) : ${plan.protectedByFrenchStream.length}`);
  console.log(`  Protégées par correspondance au catalogue FSTREAMTV : ${plan.protectedByFstreamTv.length}`);
  console.log(`  TMDB candidates à supprimer : ${plan.toDelete.length}`);
  if (plan.toDelete.length > 0) {
    console.log("  Exemples :");
    for (const asset of plan.toDelete.slice(0, 20)) {
      console.log(`    ${asset.externalId} | ${asset.contentType} | ${asset.releaseYear ?? "année inconnue"} | ${asset.title}`);
    }
  }

  if (!write) {
    console.log("\nMode aperçu : aucune écriture effectuée.");
    return;
  }
  if (confirmedCount !== plan.toDelete.length) {
    throw new Error(
      `Le volume prévu (${plan.toDelete.length}) diffère du nombre confirmé (${confirmedCount}); aucune suppression effectuée.`,
    );
  }

  const deleted = await deleteTmdbAssets(plan.toDelete);
  console.log(`\nTerminé : ${deleted} fiches TMDB supprimées; FRENCHSTREAM et FSTREAMTV inchangés.`);
}

main()
  .catch((error) => {
    console.error(`Échec de l'opération : ${safeErrorMessage(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });