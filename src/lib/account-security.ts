export function serializeAccountSecurity(user: {
  emailVerified: Date | null;
  twoFactorEnabled: boolean;
}) {
  return {
    emailVerified: user.emailVerified !== null,
    emailVerifiedAt: user.emailVerified?.toISOString() ?? null,
    twoFactorEnabled: user.twoFactorEnabled,
  };
}

export function buildEmailVerificationUpdateData(verifiedAt: Date) {
  return {
    emailVerified: verifiedAt,
    verificationCode: null,
    verificationCodeExpiry: null,
  };
}