import { hashOtp } from "@/lib/otp";

export function hashPasswordResetCode(userId: string, code: string): string {
  return hashOtp(userId, "PASSWORD_RESET", code);
}