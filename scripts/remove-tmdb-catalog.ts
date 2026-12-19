import { readFileSync } from "node:fs";
import { prisma } from "../src/lib/prisma";
import { TMDB_PROVIDER } from "../src/modules/providers/tmdb/tmdb.client";
import {
  TMDB_CATALOG_PURGE_WHERE,
  TMDB_RETAINED_ANIME_WHERE,
} from "../src/modules/providers/tmdb/catalog-purge";

function loadEnv(): void {
  try {
    const raw = readFileSync(".env", "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
      }
    }
  } catch {
    // .env absent : utiliser l'environnement du processus.
  }
}

function parseArgs(argv: string[]) {
  const options: { write: boolean; confirmRemoveCount?: number; confirmDbHost?: string; help: boolean } = {
    write: false,
    help: false,
  };
  for (const arg of argv) {
    if (arg === "--write") options.write = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (/^--confirm-remove-count=\d+$/.test(arg)) {
      options.confirmRemoveCount = Number.parseInt(arg.slice("--confirm-remove-count=".length), 10);
    } else if (arg.startsWith("--confirm-db-host=")) {
      options.confirmDbHost = arg.slice("--confirm-db-host=".length).toLowerCase();
    } else {
      throw new Error(`Option inconnue ou invalide : ${arg}`);
    }
  }
  return options;
}

function getDatabaseTarget(): { host: string; database: string } {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL n'est pas configurée.");
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL n'est pas une URL reconnue.");
  }
  return { host: url.hostname.toLowerCase(), database: url.pathname.replace(/^\//, "") };
}

function printHelp(): void {
  console.log(
    [
      "Suppression des assets TMDB du catalogue fournisseur; les animes vérifiés sont conservés.",
      "Aperçu en lecture seule par défaut.",
      "",
      "  npm run catalog:remove-tmdb",
      "  npm run catalog:remove-tmdb -- --write --confirm-remove-count=N --confirm-db-host=HOST",
      "",
      "La fiche TMDB conservée doit être de type ANIME, publiée, non dupliquée et hasSources=true.",
      "Les tables Media, FRENCHSTREAM, FSTREAMTV et FRENCHMANGA ne sont jamais modifiées.",
    ].join("\n"),
  );
}

async function getCounts() {
  const [total, movies, series, animes, retainedAnimes, toRemove] = await Promise.all([
    prisma.providerAsset.count({ where: { provider: TMDB_PROVIDER } }),
    prisma.providerAsset.count({ where: { provider: TMDB_PROVIDER, contentType: "MOVIE" } }),
    prisma.providerAsset.count({ where: { provider: TMDB_PROVIDER, contentType: "SERIES" } }),
    prisma.providerAsset.count({ where: { provider: TMDB_PROVIDER, contentType: "ANIME" } }),
    prisma.providerAsset.count({ where: TMDB_RETAINED_ANIME_WHERE }),
    prisma.providerAsset.count({ where: TMDB_CATALOG_PURGE_WHERE }),
  ]);
  return { total, movies, series, animes, retainedAnimes, toRemove };
}

async function main(): Promise<void> {
  loadEnv();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const target = getDatabaseTarget();
  const preview = await getCounts();
  console.log(`Cible base de données : ${target.host}/${target.database}`);
  console.log(`Assets TMDB total     : ${preview.total}`);
  console.log(`  Films                : ${preview.movies}`);
  console.log(`  Séries               : ${preview.series}`);
  console.log(`  Animes               : ${preview.animes}`);
  console.log(`  Animes vérifiés gardés : ${preview.retainedAnimes}`);
  console.log(`  Suppressions prévues : ${preview.toRemove}`);

  if (!options.write) {
    console.log("\nAucun changement effectué (aperçu). Utilise --write avec le nombre et l'hôte affichés pour confirmer.");
    return;
  }
  if (options.confirmRemoveCount !== preview.toRemove) {
    throw new Error("Confirmation requise : --confirm-remove-count doit correspondre au nombre affiché.");
  }
  if (options.confirmDbHost !== target.host) {
    throw new Error("Confirmation requise : --confirm-db-host doit correspondre exactement à l'hôte affiché.");
  }

  const removedCount = await prisma.$transaction(async (transaction) => {
    const [currentTotal, currentRetained] = await Promise.all([
      transaction.providerAsset.count({ where: { provider: TMDB_PROVIDER } }),
      transaction.providerAsset.count({ where: TMDB_RETAINED_ANIME_WHERE }),
    ]);
    if (currentTotal - currentRetained !== options.confirmRemoveCount) {
      throw new Error("Le nombre de fiches a changé depuis l'aperçu; aucun enregistrement n'a été supprimé.");
    }
    const result = await transaction.providerAsset.deleteMany({ where: TMDB_CATALOG_PURGE_WHERE });
    if (result.count !== options.confirmRemoveCount) {
      throw new Error("Le nombre supprimé diffère de la confirmation; la transaction a été annulée.");
    }
    return result.count;
  }, { maxWait: 10_000, timeout: 600_000 });

  console.log(`\nSuppression terminée : ${removedCount} asset(s) TMDB retiré(s); ${preview.retainedAnimes} anime(s) vérifié(s) conservé(s).`);
}

main()
  .catch((error) => {
    console.error("Échec de la suppression TMDB :", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });