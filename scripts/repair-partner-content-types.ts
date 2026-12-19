import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { PARTNER_PROVIDER, fetchFicheMeta } from "@/modules/providers/partner/partner.client";
import { findSeriesEntriesMislistedAsMovies } from "@/modules/providers/partner/partner-content-type";

const UPDATE_BATCH_SIZE = 500;

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  if (args.has("--help")) {
    console.log(
      "Usage: npm run catalog:repair-content-types -- [--write --confirm-provider-type-corrections] [--max-items=<nombre>]\n" +
        "Sans --write, contrôle les fiches FRENCHSTREAM SERIES/ANIME sans totalEpisodes sans modifier PostgreSQL.\n" +
        "--write applique uniquement les reclassements confirmés par la fiche; les fiches déjà en MOVIE sont ignorées.\n" +
        "Options : --title-contains=<texte>, --conflicts-only, --count-only, --max-items=<nombre> et --after-id=<id> pour reprendre après une tranche.",
    );
    return;
  }

  const write = args.has("--write");
  const titleFilterArg = process.argv.find((arg) => arg.startsWith("--title-contains="));
  const titleFilter = titleFilterArg?.slice("--title-contains=".length).trim();
  if (titleFilterArg && !titleFilter) throw new Error("--title-contains ne peut pas être vide.");
  if (write && !args.has("--confirm-provider-type-corrections")) {
    throw new Error("Ajoute --confirm-provider-type-corrections pour autoriser les reclassements confirmés par FRENCHSTREAM.");
  }
  const maxItemsArg = process.argv.find((arg) => arg.startsWith("--max-items="));
  const parsedMaxItems = maxItemsArg ? Number.parseInt(maxItemsArg.slice("--max-items=".length), 10) : null;
  if (maxItemsArg && (!Number.isSafeInteger(parsedMaxItems) || parsedMaxItems! < 1)) {
    throw new Error("--max-items doit être un entier positif.");
  }
  const afterIdArg = process.argv.find((arg) => arg.startsWith("--after-id="));
  const afterId = afterIdArg?.slice("--after-id=".length).trim();
  if (afterIdArg && !afterId) throw new Error("--after-id ne peut pas être vide.");

  console.log("Recherche des fiches FRENCHSTREAM classées comme séries sans nombre d'épisodes…");
  const candidateWhere = {
    provider: PARTNER_PROVIDER,
    contentType: { in: ["SERIES" as const, "ANIME" as const] },
    isPublished: true,
    totalEpisodes: null,
    ...(afterId ? { externalId: { gt: afterId } } : {}),
    ...(titleFilter ? { title: { contains: titleFilter, mode: "insensitive" as const } } : {}),
  };
  const candidateRows = await prisma.providerAsset.findMany({
    where: candidateWhere,
    select: { externalId: true, title: true, totalEpisodes: true },
    orderBy: { externalId: "asc" },
  });
  let candidates = candidateRows;
  if (args.has("--conflicts-only")) {
    const movieAssets = await prisma.providerAsset.findMany({
      where: {
        provider: PARTNER_PROVIDER,
        contentType: "MOVIE",
        externalId: { in: candidateRows.map((candidate) => candidate.externalId) },
      },
      select: { externalId: true },
    });
    const movieIds = new Set(movieAssets.map((asset) => asset.externalId));
    candidates = candidateRows.filter((candidate) => movieIds.has(candidate.externalId));
  }
  const candidateTotal = candidates.length;
  if (args.has("--count-only")) {
    console.log(`  Fiches FRENCHSTREAM SERIES/ANIME à contrôler : ${candidateTotal}`);
    console.log("Mode comptage : aucun appel au fournisseur et aucune écriture effectués.");
    return;
  }
  const candidatesToCheck = candidates.slice(0, parsedMaxItems ?? candidates.length);
  const typeHints = new Map<string, "MOVIE" | "SERIES" | null>();
  const ficheMetadata = new Map<string, Awaited<ReturnType<typeof fetchFicheMeta>>>();
  const titlesById = new Map(candidatesToCheck.map((candidate) => [candidate.externalId, candidate.title]));
  const mislistedIds = new Set<string>();
  let reclassified = 0;
  let conflictingIdsCount = 0;
  let duplicateRowsHidden = 0;

  for (let offset = 0; offset < candidatesToCheck.length; offset += UPDATE_BATCH_SIZE) {
    const batch = candidatesToCheck.slice(offset, offset + UPDATE_BATCH_SIZE);
    const batchIds = await findSeriesEntriesMislistedAsMovies(
      batch,
      async (externalId) => {
        const metadata = await fetchFicheMeta(externalId);
        ficheMetadata.set(externalId, metadata);
        return metadata.contentTypeHint;
      },
      4,
      (externalId, typeHint) => typeHints.set(externalId, typeHint),
    );
    for (const id of batchIds) mislistedIds.add(id);

    if (write && batchIds.size > 0) {
      const movieIds = Array.from(batchIds);
      const existingMovies = await prisma.providerAsset.findMany({
        where: { provider: PARTNER_PROVIDER, contentType: "MOVIE", externalId: { in: movieIds } },
        select: { externalId: true },
      });
      const conflicts = new Set(existingMovies.map((asset) => asset.externalId));
      const safeIds = movieIds.filter((id) => !conflicts.has(id));
      conflictingIdsCount += conflicts.size;

      if (conflicts.size > 0) {
        const hidden = await prisma.providerAsset.updateMany({
          where: {
            provider: PARTNER_PROVIDER,
            contentType: { in: ["SERIES", "ANIME"] },
            totalEpisodes: null,
            isPublished: true,
            externalId: { in: Array.from(conflicts) },
          },
          data: { isPublished: false },
        });
        duplicateRowsHidden += hidden.count;
      }

      if (safeIds.length > 0) {
        const result = await prisma.providerAsset.updateMany({
          where: {
            provider: PARTNER_PROVIDER,
            contentType: { in: ["SERIES", "ANIME"] },
            totalEpisodes: null,
            externalId: { in: safeIds },
          },
          data: {
            contentType: "MOVIE",
            sourceType: "movie",
            categorySlug: null,
          },
        });
        reclassified += result.count;
      }
    }

    console.log(
      `  Progression : ${Math.min(offset + batch.length, candidatesToCheck.length)} / ${candidatesToCheck.length} | dernier ID : ${batch.at(-1)?.externalId ?? "inconnu"} | films détectés : ${mislistedIds.size}${write ? ` | reclassements : ${reclassified}` : ""}`,
    );
  }

  console.log(`  Fiches vérifiées : ${candidatesToCheck.length}`);
  console.log(`  Marqueur « film » confirmé sur la fiche : ${mislistedIds.size}`);
  console.log(`  Non concluantes ou bien des séries : ${candidatesToCheck.length - mislistedIds.size}`);
  if (titleFilter) {
    for (const candidate of candidates) {
      const metadata = ficheMetadata.get(candidate.externalId);
      console.log(
        `    Diagnostic ${candidate.externalId} | ${candidate.title} | type fiche : ${typeHints.get(candidate.externalId) ?? "non déterminé"} | année : ${metadata?.releaseYear ?? "inconnue"} | synopsis : ${metadata?.synopsis ? "oui" : "non"} | durée : ${metadata?.runtime ?? "inconnue"}`,
      );
    }
    const sameNameAssets = await prisma.providerAsset.findMany({
      where: { title: { contains: titleFilter, mode: "insensitive" } },
      select: { provider: true, externalId: true, title: true, contentType: true, releaseYear: true },
      take: 50,
    });
    console.log("  Fiches proches trouvées dans le catalogue :");
    for (const asset of sameNameAssets) {
      console.log(
        `    ${asset.provider} ${asset.externalId} | ${asset.title} | ${asset.contentType} | ${asset.releaseYear ?? "année inconnue"}`,
      );
    }
  }
  if (mislistedIds.size > 0) {
    console.log("  Exemples :");
    for (const id of Array.from(mislistedIds).slice(0, 20)) {
      console.log(`    ${id} | ${titlesById.get(id) ?? "titre inconnu"}`);
    }
  }

  if (!write) {
    console.log("\nMode aperçu : aucune écriture effectuée.");
  } else {
    console.log(`\nTerminé : ${reclassified} fiches corrigées.`);
  }

  if (conflictingIdsCount > 0) {
    console.warn(
      `${conflictingIdsCount} doublons ont une fiche MOVIE déjà présente; ${duplicateRowsHidden} anciennes lignes SERIES/ANIME ont été masquées, sans suppression.`,
    );
  }
  if (candidatesToCheck.length < candidateTotal) {
    const cursor = candidatesToCheck.at(-1)?.externalId;
    console.log(
      `Reste ${candidateTotal - candidatesToCheck.length} candidates dans ce segment; reprends ensuite avec --after-id=${cursor ?? afterId ?? "<dernier-id>"}.`,
    );
  }
}

main()
  .catch((error) => {
    console.error("Échec de la réparation des types :", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });