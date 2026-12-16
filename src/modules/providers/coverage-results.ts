export interface VidzyCoverageCheck {
  id: string;
  available: boolean | null;
}

export interface VidzyCoveragePartition {
  available: string[];
  unavailable: string[];
  unknown: string[];
}

export function appendCoverageIds(target: string[], ids: readonly string[]): void {
  for (const id of ids) target.push(id);
}

/** En mode exhaustif, consulte Vidzy même si un fournisseur partenaire correspond déjà. */
export function selectVidzyCoverageChecks<T extends { id: string }>(
  assets: readonly T[],
  titleMatchedIds: ReadonlySet<string>,
  checkAllVidzy: boolean,
): T[] {
  return assets.filter((asset) => checkAllVidzy || !titleMatchedIds.has(asset.id));
}

/** Une indisponibilité inconnue ne doit pas écraser l'état déjà stocké. */
export function partitionVidzyCoverageChecks(
  checks: readonly VidzyCoverageCheck[],
  alreadyAvailableIds: ReadonlySet<string> = new Set(),
): VidzyCoveragePartition {
  const partition: VidzyCoveragePartition = { available: [], unavailable: [], unknown: [] };

  for (const check of checks) {
    if (check.available === true) partition.available.push(check.id);
    else if (check.available === false) {
      if (!alreadyAvailableIds.has(check.id)) partition.unavailable.push(check.id);
    } else partition.unknown.push(check.id);
  }

  return partition;
}