import "dotenv/config";
import { importAllPartnerCatalog } from "../src/modules/providers/partner/partner.import";

const MAX_PAGES_PER_SECTION = 3500;
const DEFAULT_DELAY_MS = 200;

function parseArgs(argv: string[]): {
  dryRun: boolean;
  delayMs: number;
  maxPagesPerSection: number;
} {
  const options = {
    dryRun: false,
    delayMs: DEFAULT_DELAY_MS,
    maxPagesPerSection: MAX_PAGES_PER_SECTION,
  };

  for (const arg of argv) {
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }

    const delayMatch = arg.match(/^--delay-ms=(\d{1,5})$/);
    if (delayMatch) {
      options.delayMs = Number.parseInt(delayMatch[1], 10);
      continue;
    }

    const pageMatch = arg.match(/^--max-pages=(\d{1,4})$/);
    if (pageMatch) {
      options.maxPagesPerSection = Number.parseInt(pageMatch[1], 10);
      continue;
    }

    throw new Error(`Option inconnue : ${arg}`);
  }

  if (options.delayMs < 100) {
    throw new Error("Le délai minimal entre les pages est de 100 ms.");
  }
  if (options.maxPagesPerSection < 1 || options.maxPagesPerSection > MAX_PAGES_PER_SECTION) {
    throw new Error(`La limite de pages doit être comprise entre 1 et ${MAX_PAGES_PER_SECTION}.`);
  }

  return options;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  console.log(
    `${options.dryRun ? "Simulation" : "Import"} complet du catalogue french-stream.net…`,
  );
  console.log(`Délai entre les pages : ${options.delayMs} ms`);

  const report = await importAllPartnerCatalog(options);
  console.log(`\n${report.dryRun ? "Simulation terminée (aucune écriture)" : "Import terminé"}`);
  console.log(`  Pages films      : ${report.filmPages}`);
  console.log(`  Pages séries     : ${report.seriesPages}`);
  console.log(`  Pages animation  : ${report.animationPages}`);
  console.log(`  Films importés   : ${report.fetchedMovies}`);
  console.log(`  Séries importées : ${report.fetchedSeries}`);
  console.log(`  Animés importés  : ${report.fetchedAnimes}`);
  console.log(`  Doublons ignorés : ${report.skippedDuplicates}`);
  console.log(`  Fiches traitées  : ${report.upserted}`);
  console.log(`  Durée            : ${(report.durationMs / 1000).toFixed(1)} s`);
}

main().catch((error) => {
  console.error(
    "Échec de l'import du catalogue :",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});