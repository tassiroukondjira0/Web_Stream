import "dotenv/config";
import { importAllTmdbCatalog } from "../src/modules/providers/tmdb/tmdb.full-import";

const DEFAULT_DELAY_MS = 250;
const DEFAULT_CONCURRENCY = 4;
const MAX_CONCURRENCY = 8;

interface CliOptions {
  dryRun: boolean;
  writeRequested: boolean;
  resume: boolean;
  checkpointPath?: string;
  startDate?: string;
  endDate?: string;
  delayMs?: number;
  concurrency?: number;
  maxRuntimeMs?: number;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    dryRun: true,
    writeRequested: false,
    resume: false,
    help: false,
  };

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    if (arg === "--write") {
      options.writeRequested = true;
      options.dryRun = false;
      continue;
    }
    if (arg === "--resume") {
      options.resume = true;
      continue;
    }

    if (arg.startsWith("--checkpoint=")) {
      options.checkpointPath = arg.slice("--checkpoint=".length);
      if (!options.checkpointPath) throw new Error("Le chemin --checkpoint ne peut pas être vide.");
      continue;
    }

    const startDate = arg.match(/^--start-date=(\d{4}-\d{2}-\d{2})$/);
    if (startDate) {
      options.startDate = startDate[1];
      continue;
    }
    const endDate = arg.match(/^--end-date=(\d{4}-\d{2}-\d{2})$/);
    if (endDate) {
      options.endDate = endDate[1];
      continue;
    }
    const delay = arg.match(/^--delay-ms=(\d{1,5})$/);
    if (delay) {
      options.delayMs = Number.parseInt(delay[1], 10);
      continue;
    }
    const concurrency = arg.match(/^--concurrency=(\d{1,2})$/);
    if (concurrency) {
      options.concurrency = Number.parseInt(concurrency[1], 10);
      continue;
    }
    const maxRuntime = arg.match(/^--max-runtime-ms=(\d{1,8})$/);
    if (maxRuntime) {
      options.maxRuntimeMs = Number.parseInt(maxRuntime[1], 10);
      continue;
    }
    throw new Error(`Option inconnue ou invalide : ${arg}`);
  }

  if (options.writeRequested && argv.includes("--dry-run")) {
    throw new Error("Choisissez soit --write, soit --dry-run, pas les deux.");
  }
  if (options.delayMs !== undefined && (options.delayMs < 100 || options.delayMs > 60_000)) {
    throw new Error("Le délai entre requêtes doit être compris entre 100 et 60000 ms.");
  }
  if (options.concurrency !== undefined && (options.concurrency < 1 || options.concurrency > MAX_CONCURRENCY)) {
    throw new Error(`La concurrence doit être comprise entre 1 et ${MAX_CONCURRENCY}.`);
  }
  if (options.maxRuntimeMs !== undefined && (options.maxRuntimeMs < 1_000 || options.maxRuntimeMs > 86_400_000)) {
    throw new Error("La durée maximale d'une tranche doit être comprise entre 1000 ms et 24 heures.");
  }
  if (options.resume && !options.writeRequested) throw new Error("Utilisez --write avec --resume.");
  if (options.checkpointPath && !options.writeRequested) throw new Error("--checkpoint nécessite --write.");
  if (options.maxRuntimeMs !== undefined && !options.writeRequested) {
    throw new Error("--max-runtime-ms ne s'applique qu'à l'import avec --write.");
  }
  return options;
}

function printHelp(): void {
  console.log(
    [
      "Import complet des films et séries découvrables par date dans TMDB.",
      "",
      "  npm run tmdb:import-all -- [options]",
      "",
      "Sans --write, le script fonctionne en simulation et n'écrit pas en base.",
      "L'import avec --write utilise un checkpoint local et s'arrête par défaut après 5 minutes.",
      "Les nouvelles fiches restent en attente de vérification de leur source vidéo.",
      "Les plages TMDB atteignant 500 pages sont subdivisées automatiquement.",
      "",
      "  --write                       Enregistrer l'import dans PostgreSQL",
      "  --dry-run                     Forcer la simulation (option par défaut)",
      "  --resume                      Reprendre le checkpoint incomplet (avec --write)",
      "  --checkpoint=PATH             Chemin local du checkpoint (défaut : .tmdb-import-progress.json)",
      "  --start-date=AAAA-MM-JJ       Début inclus (défaut : 1870-01-01)",
      "  --end-date=AAAA-MM-JJ         Fin incluse (défaut : aujourd'hui + 1 an)",
      "  --delay-ms=MS                 Délai global entre requêtes (défaut : 250)",
      "  --concurrency=N               Pages simultanées, 1 à 8 (défaut : 4)",
      "  --max-runtime-ms=MS           Durée maximale d'une tranche (défaut écriture : 300000)",
    ].join("\n"),
  );
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  console.log(
    `${options.dryRun ? "Simulation" : "Import"} complet du catalogue TMDB ` +
      `(films + séries + animés)${options.startDate ? ` depuis ${options.startDate}` : ""}…`,
  );
  console.log(
    `Délai global : ${options.delayMs ?? DEFAULT_DELAY_MS} ms; concurrence : ${options.concurrency ?? DEFAULT_CONCURRENCY}`,
  );
  if (options.resume) console.log("Reprise du checkpoint local…");

  const report = await importAllTmdbCatalog({
    dryRun: options.dryRun,
    resume: options.resume,
    checkpointPath: options.checkpointPath,
    startDate: options.startDate,
    endDate: options.endDate,
    delayMs: options.delayMs,
    concurrency: options.concurrency,
    maxRuntimeMs: options.maxRuntimeMs,
    onRange: (kind, range, count) => {
      console.log(`  ${kind} ${range.startDate}–${range.endDate} : ${count} titres`);
    },
  });

  console.log(
    `\n${report.dryRun ? "Simulation terminée (aucune écriture)" : report.complete ? "Import terminé" : "Tranche terminée; checkpoint conservé"}`,
  );
  console.log(`  Période         : ${report.startDate} – ${report.endDate}`);
  console.log(`  Pages TMDB      : ${report.pagesFetched}`);
  console.log(`  Plages traitées : ${report.rangesScanned}`);
  console.log(`  Films           : ${report.movies}`);
  console.log(`  Séries          : ${report.series}`);
  console.log(`  Animés          : ${report.animes}`);
  console.log(`  Fiches traitées : ${report.assetsUpserted}`);
  console.log(`  Durée           : ${(report.durationMs / 1000).toFixed(1)} s`);
  if (report.runId) console.log(`  Exécution       : ${report.runId}`);
  if (!report.complete && !report.dryRun) {
    const checkpointArgument = options.checkpointPath ? ` --checkpoint=${options.checkpointPath}` : "";
    console.log(`  Reprise         : npm run tmdb:import-all -- --write --resume${checkpointArgument}`);
  }
}

main().catch((error) => {
  console.error("Échec de l'import TMDB :", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});