export function logSecurityEvent(
  event: string,
  subjectId: string,
  details: Record<string, string> = {},
): void {
  console.info("[security-event]", JSON.stringify({
    event,
    subjectId,
    details,
    timestamp: new Date().toISOString(),
  }));
}