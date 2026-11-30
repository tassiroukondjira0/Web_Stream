import type { Prisma } from "@/generated/client";

export type NotificationTarget = "ALL" | "SUBSCRIBERS" | "MOBILE_APP" | "NEWSLETTER";

export function buildNotificationRecipientWhere(
  target: NotificationTarget,
  senderId: string,
): Prisma.UserWhereInput | null {
  if (target === "NEWSLETTER") return null;

  const filters: Prisma.UserWhereInput[] = [{ id: { not: senderId } }];
  if (target === "SUBSCRIBERS") {
    filters.push({ role: "SUBSCRIBER" });
  } else if (target === "MOBILE_APP") {
    filters.push({ NOT: [{ pushToken: null }, { pushToken: "" }] });
  }

  return filters.length === 1 ? filters[0] : { AND: filters };
}