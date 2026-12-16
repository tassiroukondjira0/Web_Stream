/**
 * CLI de la passe de couverture : marque `ProviderAsset.hasSources` des titres
 * TMDB selon qu'un fournisseur expose un titre homologue (et, en option, que
 * Vidzy annonce la disponibilité).
 *
 *   npm run coverage:mark                  # appariement par titre (base)
 *   npm run coverage:mark -- --check-vidzy # Vidzy pour les titres sans correspondance partenaire
 *   npm run coverage:vidzy:all            # Vidzy pour toutes les fiches TMDB
 *   npm run coverage:mark -- --dry-run
 */

import { readFileSync } from "node:fs";
import {
  markProviderCoverageResumable,
  type CoverageProgressStore,
  type ResumableCoverageReport,
} from "../src/modules/providers/coverage";
import {
  readCoverageProgress,
  resolveCoverageProgressPath,
  withCoverageProgressLock,
  writeCoverageProgress,
} from "../src/modules/providers/coverage-progress";

function loadEnv(): void {
  try {
    const raw = readFileSync(".env", "utf8");
    for (const l of raw.split(/\r?\n/)) {
      const m = l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // .env absent : on s'appuie sur l'environnement.
  }
}

interface CliOptions {
  checkVidzy: boolean;
  checkAllVidzy: boolean;
  dryRun: boolean;
  resume: boolean;
  batchSize: number;
  concurrency: number;
  delayMs: number;
  maxRuntimeMs?: number;
  checkpointPath?: string;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    checkVidzy: false,
    checkAllVidzy: false,
    dryRun: false,
    resume: false,
    batchSize: 500,
    concurrency: 12,
    delayMs: 100,
    help: false,
  };

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--check-vidzy") options.checkVidzy = true;
    else if (arg === "--all-vidzy") {
      options.checkVidzy = true;
      options.checkAllVidzy = true;
    }
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--resume") options.resume = true;
    else if (/^--batch-size=\d+$/.test(arg)) options.batchSize = Number.parseInt(arg.slice(13), 10);
    else if (/^--concurrency=\d+$/.test(arg)) {
      options.concurrency = Number.parseInt(arg.slice("--concurrency=".length), 10);
    }
    else if (/^--delay-ms=\d+$/.test(arg)) options.delayMs = Number.parseInt(arg.slice(11), 10);
    else if (/^--max-runtime-ms=\d+$/.test(arg)) options.maxRuntimeMs = Number.parseInt(arg.slice(17), 10);
    else if (arg.startsWith("--checkpoint=")) {
      options.checkpointPath = arg.slice("--checkpoint=".length);
      if (!options.checkpointPath) throw new Error("Le chemin --checkpoint ne peut pas être vide.");
    }
    else throw new Error(`Option inconnue ou invalide : ${arg}`);
  }

  if (options.batchSize < 1 || options.batchSize > 5_000) {
    throw new Error("La taille d'un lot doit être comprise entre 1 et 5000.");
  }
  if (options.concurrency < 1 || options.concurrency > 12) {
    throw new Error("La concurrence doit être comprise entre 1 et 12.");
  }
  if (options.delayMs < 100 || options.delayMs > 60_000) {
    throw new Error("Le délai entre les requêtes Vidzy doit être compris entre 100 et 60000 ms.");
  }
  if (options.maxRuntimeMs !== undefined && options.maxRuntimeMs < 1_000) {
    throw new Error("La durée maximale d'une tranche doit être d'au moins 1000 ms.");
  }
  if (options.resume && options.dryRun) {
    throw new Error("--resume ne peut pas être utilisé avec --dry-run.");
  }

  return options;
}

function printHelp(): void {
  console.log(
    [
      "Passe de couverture TMDB : vérifie les sources Vidzy et met à jour hasSources par lots.",
      "",
      "  npm run coverage:mark -- --check-vidzy [options]",
      "  npm run coverage:mark -- --check-vidzy --resume",
      "  npm run coverage:vidzy:all [-- --resume]",
      "",
      "  --check-vidzy               Interroger l'API Vidzy pour les titres sans correspondance fournisseur",
      "  --all-vidzy                 Vérifier chaque fiche TMDB avec Vidzy, y compris les correspondances partenaires",
      "  --dry-run                   Simuler sans écrire en base ni checkpoint",
      "  --resume                    Reprendre le dernier checkpoint incomplet",
      "  --batch-size=N              Titres par lot (défaut : 500)",
      "  --concurrency=N             Requêtes simultanées, 1 à 12 (défaut : 12)",
      "  --delay-ms=MS               Intervalle minimal entre départs (défaut : 100)",
      "  --max-runtime-ms=MS         Finir proprement après une tranche puis reprendre",
      "  --checkpoint=PATH           Fichier local (défaut : .coverage-progress.json; checkpoint distinct pour --all-vidzy)",
    ].join("\n"),
  );
}

function printReport(report: ResumableCoverageReport, checkVidzy: boolean, checkAllVidzy: boolean): void {
  const status = report.complete
    ? "✅ Couverture terminée"
    : report.dryRun
      ? "🧪 Simulation partielle"
      : "⏸️ Tranche terminée; checkpoint conservé";
  console.log(`\n${status}`);
  console.log(`  Titres TMDB scannés   : ${report.scanned} / ${report.totalAssets}`);
  console.log(`  Appariés par titre    : ${report.matchedByTitle}`);
  console.log(`  Appariés par Vidzy    : ${report.matchedByVidzy}`);
  console.log(`  Marqués disponibles   : ${report.markedAvailable}`);
  console.log(`  Marqués indisponibles : ${report.markedUnavailable}`);
  console.log(`  Résultat indéterminé  : ${report.availabilityUnknown} (état conservé)`);
  console.log(`  Durée                 : ${(report.durationMs / 1000).toFixed(1)} s`);
  console.log(`  Exécution             : ${report.runId}`);
  if (!report.complete && !report.dryRun) {
    const resumeCommand = checkAllVidzy
      ? "npm run coverage:vidzy:all -- --resume"
      : `npm run coverage:mark -- ${checkVidzy ? "--check-vidzy " : ""}--resume`;
    console.log(`  Reprise               : ${resumeCommand}`);
  }
}

async function main(): Promise<void> {
  loadEnv();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  console.log("🔄 Passe de couverture (marquage hasSources)…");
  if (options.checkAllVidzy) console.log("   (vérification Vidzy exhaustive pour toutes les fiches TMDB — très lente)");
  else if (options.checkVidzy) console.log("   (vérification Vidzy activée pour les titres sans correspondance partenaire)");
  if (options.resume) console.log("   (reprise du checkpoint local)");
  const defaultCheckpoint = options.checkAllVidzy ? ".coverage-vidzy-all-progress.json" : undefined;
  const checkpointPath = options.dryRun
    ? undefined
    : resolveCoverageProgressPath(options.checkpointPath ?? defaultCheckpoint);
  const run = (progressStore?: CoverageProgressStore) =>
    markProviderCoverageResumable({
      checkVidzy: options.checkVidzy,
      checkAllVidzy: options.checkAllVidzy,
      dryRun: options.dryRun,
      resume: options.resume,
      batchSize: options.batchSize,
      concurrency: options.concurrency,
      delayMs: options.delayMs,
      maxRuntimeMs: options.maxRuntimeMs,
      progressStore,
      onProgress: ({ scanned, totalAssets }) => {
        if (scanned % 10_000 === 0 || scanned === totalAssets) {
          console.log(`  Progression : ${scanned} / ${totalAssets} titres TMDB`);
        }
      },
    });
  const report = checkpointPath
    ? await withCoverageProgressLock(checkpointPath, (refreshLock) =>
        run({
          read: (checkVidzy, checkAllVidzy) =>
            readCoverageProgress(checkpointPath, checkVidzy, checkAllVidzy),
          write: (progress) => writeCoverageProgress(checkpointPath, progress),
          refreshLock,
        }),
      )
    : await run();

  if (options.dryRun) console.log("🧪 Simulation (aucune écriture en base)");
  printReport(report, options.checkVidzy, options.checkAllVidzy);
}

main().catch((e) => {
  console.error("❌ Échec de la passe :", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});