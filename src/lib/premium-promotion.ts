export const PREMIUM_PROMOTION_START_AT = "2026-12-10T00:00:00.000Z";
export const PREMIUM_PROMOTION_END_AT = "2027-01-03T00:00:00.000Z";

export const PREMIUM_PROMOTION_OFFERS = [
  { plan: "MONTHLY", months: 1, discountPercent: 15 },
  { plan: "THREE_MONTHS", months: 3, discountPercent: 20 },
  { plan: "SIX_MONTHS", months: 6, discountPercent: 33 },
  { plan: "NINE_MONTHS", months: 9, discountPercent: 45 },
  { plan: "YEARLY", months: 12, discountPercent: 45 },
] as const;

export type PremiumPromotionPlan = (typeof PREMIUM_PROMOTION_OFFERS)[number]["plan"];

export function isPremiumPromotionActive(
  now: Date | number = Date.now(),
  startsAt = PREMIUM_PROMOTION_START_AT,
  endsAt = PREMIUM_PROMOTION_END_AT,
): boolean {
  const timestamp = now instanceof Date ? now.getTime() : now;
  return timestamp >= Date.parse(startsAt) && timestamp < Date.parse(endsAt);
}

export function calculatePremiumPromotionalAmount(
  baseAmount: number,
  plan: string,
  now: Date | number = Date.now(),
): number | null {
  const offer = PREMIUM_PROMOTION_OFFERS.find((item) => item.plan === plan);
  if (!offer || !Number.isFinite(baseAmount) || baseAmount < 0 || !isPremiumPromotionActive(now)) {
    return null;
  }

  return Math.round((baseAmount * (100 - offer.discountPercent)) / 100);
}