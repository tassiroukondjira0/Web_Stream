export function isHoneypotTriggered(input: unknown, fieldName = "website"): boolean {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;

  const value = (input as Record<string, unknown>)[fieldName];
  return typeof value === "string" ? value.trim().length > 0 : value !== undefined && value !== null;
}