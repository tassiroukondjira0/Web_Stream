export interface CatalogPageScanOptions<T> {
  maxPages: number;
  delayMs?: number;
  onPage?: (page: number, items: T[]) => Promise<void> | void;
}

export interface CatalogPageScanResult<T> {
  items: T[];
  pagesFetched: number;
}

/** Parcourt des pages jusqu'à la première page vide, avec une limite de sécurité. */
export async function scanCatalogPages<T>(
  fetchPage: (page: number) => Promise<T[]>,
  options: CatalogPageScanOptions<T>,
): Promise<CatalogPageScanResult<T>> {
  const { maxPages, delayMs = 0, onPage } = options;
  if (!Number.isSafeInteger(maxPages) || maxPages < 1) {
    throw new Error("La limite de pages doit être un entier positif.");
  }
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new Error("Le délai entre les pages ne peut pas être négatif.");
  }

  const items: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const pageItems = await fetchPage(page);
    if (!Array.isArray(pageItems)) {
      throw new Error(`La page ${page} n'a pas renvoyé une liste valide.`);
    }
    if (pageItems.length === 0) return { items, pagesFetched: page - 1 };

    items.push(...pageItems);
    await onPage?.(page, pageItems);

    if (page < maxPages && delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw new Error(
    `La limite de sécurité de ${maxPages} pages a été atteinte avant la fin du catalogue.`,
  );
}