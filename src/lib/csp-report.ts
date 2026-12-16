type ReportRecord = Record<string, unknown>;

export interface NormalizedCspReport {
  documentUri: string | null;
  blockedUri: string | null;
  directive: string | null;
}

function isRecord(value: unknown): value is ReportRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function firstString(record: ReportRecord, keys: string[]): string | null {
  for (const key of keys) {
    if (typeof record[key] === "string") return record[key] as string;
  }
  return null;
}

/** Accept legacy report-uri and Reporting API report shapes without retaining raw URLs. */
export function normalizeCspReport(value: unknown): NormalizedCspReport | null {
  if (!isRecord(value)) return null;

  let details = value;
  for (let depth = 0; depth < 3; depth++) {
    const legacyBody = details["csp-report"];
    if (isRecord(legacyBody)) {
      details = legacyBody;
      continue;
    }
    if (isRecord(details.body)) {
      details = details.body;
      continue;
    }
    break;
  }

  return {
    documentUri: firstString(details, ["document-uri", "documentURL", "document-url"]),
    blockedUri: firstString(details, ["blocked-uri", "blockedURL", "blocked-url"]),
    directive:
      firstString(details, ["effective-directive", "effectiveDirective"]) ??
      firstString(details, ["violated-directive", "violatedDirective"]),
  };
}