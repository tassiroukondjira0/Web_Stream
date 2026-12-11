import { Suspense } from "react";
import { headers } from "next/headers";
import { ConsentAwareScripts } from "@/components/ConsentAwareScripts";
import { getCurrentUser, hasPremiumAccess } from "@/lib/auth";

async function AdScriptInner() {
  const user = await getCurrentUser().catch(() => null);
  if (user && hasPremiumAccess(user.role)) return null;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <ConsentAwareScripts isPremium={Boolean(user && hasPremiumAccess(user.role))} nonce={nonce} />;
}

export function AdScript() {
  return (
    <Suspense fallback={null}>
      <AdScriptInner />
    </Suspense>
  );
}
