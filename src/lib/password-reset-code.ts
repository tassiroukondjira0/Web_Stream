export function isPasswordResetCodeValid(
  storedCode: string | null,
  expiresAt: Date | null,
  candidate: string,
  now = new Date(),
): boolean {
  if (!storedCode || !expiresAt || !/^\d{6}$/.test(candidate)) return false;
  return storedCode === candidate && expiresAt.getTime() > now.getTime();
}