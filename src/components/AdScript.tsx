import { Suspense } from "react";
import { ConsentAwareScripts } from "@/components/ConsentAwareScripts";
import { getCurrentUser, hasPremiumAccess } from "@/lib/auth";

async function AdScriptInner() {
  const user = await getCurrentUser().catch(() => null);
  if (user && hasPremiumAccess(user.role)) return null;
  return <ConsentAwareScripts isPremium={Boolean(user && hasPremiumAccess(user.role))} />;
}

export function AdScript() {
  return (
    <Suspense fallback={null}>
      <AdScriptInner />
    </Suspense>
  );
}
