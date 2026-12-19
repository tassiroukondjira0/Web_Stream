import { readFileSync } from "node:fs";
import { readFile, open, rename, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { probeFstreamTvAvailability } from "../src/modules/providers/fstreamtv/fallback";
import {
  parseFstreamTvCoverageProgress,
  runFstreamTvCoverage,
  type FstreamTvCoverageProgress,
} from "../src/modules/providers/fstreamtv/fstreamtv-coverage";
import {
  resolveCoverageProgressPath,
  withCoverageProgressLock,
} from "../src/modules/providers/coverage-progress";

const PROVIDER = "FSTREAMTV";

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

interface CliOptions {
  dryRun: boolean;
  resume: boolean;
  batchSize: number;
  concurrency: number;
  delayMs: number;
  maxRuntimeMs: number;
  checkpointPath?: string;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    dryRun: true,
    resume: false,
    batchSize: 50,
    concurrency: 2,
    delayMs: 200,
    maxRuntimeMs: 300_000,
    help: false,
  };

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--write") options.dryRun = false;
    else if (arg === "--resume") options.resume = true;
    else if (/^--batch-size=\d+$/.test(arg)) options.batchSize = Number.parseInt(arg.slice(13), 10);
    else if (/^--concurrency=\d+$/.test(arg)) {
      options.concurrency = Number.parseInt(arg.slice("--concurrency=".length), 10);
    } else if (/^--delay-ms=\d+$/.test(arg)) {
      options.delayMs = Number.parseInt(arg.slice("--delay-ms=".length), 10);
    } else if (/^--max-runtime-ms=\d+$/.test(arg)) {
      options.maxRuntimeMs = Number.parseInt(arg.slice("--max-runtime-ms=".length), 10);
    } else if (arg.startsWith("--checkpoint=")) {
      options.checkpointPath = arg.slice("--checkpoint=".length);
      if (!options.checkpointPath) throw new Error("Le chemin --checkpoint ne peut pas être vide.");
    } else {
      throw new Error(`Option inconnue ou invalide : ${arg}`);
    }
  }

  if (options.batchSize < 1 || options.batchSize > 500) {
    throw new Error("La taille d'un lot doit être comprise entre 1 et 500.");
  }
  if (options.concurrency < 1 || options.concurrency > 4) {
    throw new Error("La concurrence doit être comprise entre 1 et 4.");
  }
  if (options.delayMs < 100 || options.delayMs > 60_000) {
    throw new Error("Le délai entre les titres doit être compris entre 100 et 60000 ms.");
  }
  if (options.maxRuntimeMs < 1_000) {
    throw new Error("La durée maximale d'une tranche doit être d'au moins 1000 ms.");
  }
  if (options.resume && options.dryRun) {
    throw new Error("--resume nécessite le mode --write.");
  }
  return options;
}

function printHelp(): void {
  console.log(
    [
      "Vérification reprenable des sources du catalogue FSTREAMTV.",
      "Par défaut, le script fonctionne en simulation sans écriture.",
      "",
      "  npm run coverage:fstreamtv -- --dry-run",
      "  npm run coverage:fstreamtv -- --write",
      "  npm run coverage:fstreamtv -- --write --resume",
      "",
      "  --dry-run             Simuler sans mettre à jour hasSources (défaut)",
      "  --write               Enregistrer uniquement les résultats confirmés",
      "  --resume              Reprendre le checkpoint incomplet",
      "  --batch-size=N        Titres par lot (défaut : 50, maximum : 500)",
      "  --concurrency=N       Requêtes simultanées (défaut : 2, maximum : 4)",
      "  --delay-ms=MS         Délai par titre (défaut : 200)",
      "  --max-runtime-ms=MS   Durée de la tranche (défaut : 300000)",
      "  --checkpoint=PATH     Checkpoint local (défaut : .coverage-fstreamtv-progress.json)",
    ].join("\n"),
  );
}

async function readProgress(path: string | undefined): Promise<FstreamTvCoverageProgress | null> {
  if (!path) return null;
  try {
    const content = await readFile(path, "utf8");
    const progress = parseFstreamTvCoverageProgress(JSON.parse(content));
    if (!progress) throw new Error("Le fichier de checkpoint FSTREAMTV est invalide.");
    return progress;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
    if (error instanceof SyntaxError) throw new Error("Le fichier de checkpoint FSTREAMTV est corrompu.");
    throw error;
  }
}

async function writeProgress(path: string | undefined, progress: FstreamTvCoverageProgress): Promise<void> {
  if (!path) return;
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    const file = await open(temporaryPath, "wx");
    try {
      await file.writeFile(`${JSON.stringify(progress)}\n`, "utf8");
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporaryPath, path);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}

function createDependencies(checkpointPath?: string) {
  return {
    countAssets: () => prisma.providerAsset.count({ where: { provider: PROVIDER } }),
    async getUpperBoundId() {
      const last = await prisma.providerAsset.findFirst({
        where: { provider: PROVIDER },
        orderBy: { id: "desc" },
        select: { id: true },
      });
      return last?.id ?? null;
    },
    async loadBatch(cursor: string | null, upperBoundId: string, take: number) {
      const idFilter = {
        ...(cursor ? { gt: cursor } : {}),
        lte: upperBoundId,
      };
      return prisma.providerAsset.findMany({
        where: { provider: PROVIDER, id: idFilter },
        select: { id: true, externalId: true, title: true, contentType: true, releaseYear: true },
        orderBy: { id: "asc" },
        take,
      });
    },
    async checkAsset(asset: {
      externalId: string;
      title: string;
      contentType: "MOVIE" | "SERIES" | "ANIME";
      releaseYear: number | null;
    }) {
      const result = await probeFstreamTvAvailability({
        externalId: asset.externalId,
        title: asset.title,
        contentType: asset.contentType,
        year: asset.releaseYear,
      });
      return result;
    },
    async markAvailable(ids: readonly string[]) {
      await prisma.providerAsset.updateMany({
        where: { provider: PROVIDER, id: { in: [...ids] }, hasSources: false },
        data: { hasSources: true },
      });
    },
    async markUnavailable(ids: readonly string[]) {
      await prisma.providerAsset.updateMany({
        where: { provider: PROVIDER, id: { in: [...ids] }, hasSources: true },
        data: { hasSources: false },
      });
    },
    readProgress: () => readProgress(checkpointPath),
    writeProgress: (progress: FstreamTvCoverageProgress) => writeProgress(checkpointPath, progress),
  };
}

async function main(): Promise<void> {
  loadEnv();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const checkpointPath = options.dryRun
    ? undefined
    : resolveCoverageProgressPath(options.checkpointPath ?? ".coverage-fstreamtv-progress.json");
  const dependencies = createDependencies(checkpointPath);
  const run = (refreshLock?: () => Promise<void>) =>
    runFstreamTvCoverage(
      { ...dependencies, refreshLock },
      {
        dryRun: options.dryRun,
        resume: options.resume,
        batchSize: options.batchSize,
        concurrency: options.concurrency,
        delayMs: options.delayMs,
        maxRuntimeMs: options.maxRuntimeMs,
      },
    );

  console.log(`Couverture FSTREAMTV ${options.dryRun ? "(simulation)" : "(écriture)"}…`);
  if (options.resume) console.log("Reprise du checkpoint local.");
  const report = checkpointPath
    ? await withCoverageProgressLock(checkpointPath, run)
    : await run();

  console.log(`\n${report.complete ? "Couverture terminée" : "Tranche terminée; checkpoint conservé"}`);
  console.log(`  Fiches scannées       : ${report.scanned} / ${report.totalAssets}`);
  console.log(`  Lecteurs confirmés    : ${report.available}`);
  console.log(`  Indisponibles confirmés : ${report.unavailable}`);
  console.log(`  Indéterminés          : ${report.unconfirmed} (état conservé)`);
  console.log(`  Durée                 : ${(report.durationMs / 1000).toFixed(1)} s`);
  if (!report.complete && !report.dryRun) {
    console.log("  Reprise               : npm run coverage:fstreamtv -- --write --resume");
  }
}

main().catch((error) => {
  console.error("Échec de la couverture FSTREAMTV :", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});