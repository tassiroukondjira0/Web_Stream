function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Preserve the import failure when recording its status also fails. */
export async function rethrowPartnerCatalogImportFailure(
  importError: unknown,
  updateRunStatus: () => Promise<void>,
  runId: string,
  processed: number,
): Promise<never> {
  try {
    await updateRunStatus();
  } catch (trackingError) {
    throw new Error(
      `Échec de l'import : ${errorMessage(importError)}. ` +
        `Le statut du suivi ${runId} n'a pas pu être enregistré : ${errorMessage(trackingError)}. ` +
        `${processed} fiche(s) avaient été traitées; certaines écritures peuvent déjà être présentes.`,
      { cause: importError },
    );
  }

  throw importError;
}