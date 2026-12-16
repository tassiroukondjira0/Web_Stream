import { randomUUID } from "node:crypto";
import { open, readFile, rename, stat, unlink, utimes } from "node:fs/promises";
import path from "node:path";
import { parseCoverageProgress, type CoverageProgress } from "./coverage-progress-state";

const STALE_LOCK_MS = 15 * 60 * 1000;

export { createCoverageProgress, parseCoverageProgress } from "./coverage-progress-state";
export type { CoverageProgress } from "./coverage-progress-state";

export async function readCoverageProgress(
  checkpointPath: string,
  checkVidzy?: boolean,
  checkAllVidzy?: boolean,
): Promise<CoverageProgress | null> {
  try {
    const raw = await readFile(checkpointPath, "utf8");
    return parseCoverageProgress(JSON.parse(raw), checkVidzy, checkAllVidzy);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
    if (error instanceof SyntaxError) throw new Error("Le fichier de checkpoint de couverture est corrompu.");
    throw error;
  }
}

export async function writeCoverageProgress(checkpointPath: string, progress: CoverageProgress): Promise<void> {
  const temporaryPath = `${checkpointPath}.${randomUUID()}.tmp`;
  try {
    await open(temporaryPath, "wx").then(async (file) => {
      try {
        await file.writeFile(`${JSON.stringify(progress)}\n`, "utf8");
        await file.sync();
      } finally {
        await file.close();
      }
    });
    await rename(temporaryPath, checkpointPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}

export async function withCoverageProgressLock<T>(
  checkpointPath: string,
  operation: (refreshLock: () => Promise<void>) => Promise<T>,
): Promise<T> {
  const lockPath = `${checkpointPath}.lock`;
  const token = randomUUID();
  let acquired = false;

  for (let attempt = 0; attempt < 2 && !acquired; attempt++) {
    try {
      const lock = await open(lockPath, "wx");
      try {
        await lock.writeFile(token, "utf8");
        await lock.sync();
      } finally {
        await lock.close();
      }
      acquired = true;
    } catch (error) {
      if (!error || typeof error !== "object" || !("code" in error) || error.code !== "EEXIST") throw error;
      const details = await stat(lockPath).catch(() => null);
      if (!details || Date.now() - details.mtimeMs >= STALE_LOCK_MS) {
        await unlink(lockPath).catch(() => undefined);
        continue;
      }
      throw new Error("Une autre passe de couverture est en cours; réessayez après sa fin.");
    }
  }

  if (!acquired) throw new Error("Impossible de réserver le checkpoint de couverture.");

  const refreshLock = async (): Promise<void> => {
    const owner = await readFile(lockPath, "utf8").catch(() => "");
    if (owner !== token) throw new Error("Le verrou local de couverture a été repris par un autre processus.");
    const now = new Date();
    await utimes(lockPath, now, now);
  };

  try {
    return await operation(refreshLock);
  } finally {
    const owner = await readFile(lockPath, "utf8").catch(() => "");
    if (owner === token) await unlink(lockPath).catch(() => undefined);
  }
}

export function resolveCoverageProgressPath(value?: string): string {
  return path.resolve(value ?? ".coverage-progress.json");
}