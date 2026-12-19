import { readFileSync } from "node:fs";
import { syncFStreamTvCatalog } from "../src/modules/providers/fstreamtv/fstreamtv.sync";

function loadEnv(): void {
  try {
    const raw = readFileSync(".env", "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // .env absent : utiliser l'environnement courant.
  }
}

function parseArgs(argv: string[]): {
  filmPages: number;
  seriesPages: number;
  dryRun: boolean;
  help: boolean;
  delayMs: number;
  maxRetries: number;
  retryDelayMs: number;
} {
  const options = {
    filmPages: 5,
    seriesPages: 5,
    dryRun: true,
    help: false,
    delayMs: 200,
    maxRetries: 3,
    retryDelayMs: 500,
  };
  for (const arg of argv) {
    if (arg === "--dry-run") options.dryRun = true;
    if (arg === "--write") options.dryRun = false;
    if (arg === "--help" || arg === "-h") options.help = true;
    const filmMatch = arg.match(/^--film-pages=(\d{1,4})$/);
    if (filmMatch) options.filmPages = Number.parseInt(filmMatch[1], 10);
    const seriesMatch = arg.match(/^--series-pages=(\d{1,4})$/);
    if (seriesMatch) options.seriesPages = Number.parseInt(seriesMatch[1], 10);
    const delayMatch = arg.match(/^--delay-ms=(\d{1,5})$/);
    if (delayMatch) options.delayMs = Number.parseInt(delayMatch[1], 10);
    const retriesMatch = arg.match(/^--retries=(\d{1})$/);
    if (retriesMatch) options.maxRetries = Number.parseInt(retriesMatch[1], 10);
    const retryDelayMatch = arg.match(/^--retry-delay-ms=(\d{1,5})$/);
    if (retryDelayMatch) options.retryDelayMs = Number.parseInt(retryDelayMatch[1], 10);
  }
  return options;
}

async function main(): Promise<void> {
  loadEnv();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(
      "Usage: npm run fstreamtv:sync -- [--dry-run | --write] [--film-pages=5] [--series-pages=5] [--delay-ms=200] [--retries=3] [--retry-delay-ms=500]",
    );
    return;
  }

  console.log(
    `${options.dryRun ? "Simulation" : "Synchronisation"} FSTREAMTV : ${options.filmPages} pages films, ${options.seriesPages} pages séries.`,
  );
  console.log(`Délai entre pages : ${options.delayMs} ms; reprises transitoires : ${options.maxRetries}.`);
  const report = await syncFStreamTvCatalog(options);
  console.log(`\n${report.dryRun ? "Simulation terminée (aucune écriture)" : "Synchronisation terminée"}`);
  console.log(`  Pages récupérées : ${report.pagesFetched}`);
  console.log(`  Films            : ${report.fetchedMovies}`);
  console.log(`  Séries           : ${report.fetchedSeries}`);
  console.log(`  Fiches traitées  : ${report.upserted}`);
  console.log(`  Durée            : ${(report.durationMs / 1000).toFixed(1)} s`);
}

main().catch((error: unknown) => {
  console.error("Échec de la synchronisation FSTREAMTV :", error instanceof Error ? error.message : "erreur inconnue");
  process.exitCode = 1;
});