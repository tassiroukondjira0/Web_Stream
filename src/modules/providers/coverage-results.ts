export interface VidzyCoverageCheck {
  id: string;
  available: boolean | null;
}

export interface VidzyCoveragePartition {
  available: string[];
  unavailable: string[];
  unknown: string[];
}

/** Une indisponibilité inconnue ne doit pas écraser l'état déjà stocké. */
export function partitionVidzyCoverageChecks(
  checks: readonly VidzyCoverageCheck[],
): VidzyCoveragePartition {
  const partition: VidzyCoveragePartition = { available: [], unavailable: [], unknown: [] };

  for (const check of checks) {
    if (check.available === true) partition.available.push(check.id);
    else if (check.available === false) partition.unavailable.push(check.id);
    else partition.unknown.push(check.id);
  }

  return partition;
}