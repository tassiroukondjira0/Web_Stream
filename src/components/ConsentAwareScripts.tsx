"use client";

import Script from "next/script";
import { useCookieConsent } from "@/components/CookieConsentProvider";

function resolveUmamiScriptUrl(configuredUrl: string | undefined): string | null {
  if (!configuredUrl) return "https://cloud.umami.is/script.js";
  if (/^https:\/\//i.test(configuredUrl)) return configuredUrl;
  if (/^http:\/\//i.test(configuredUrl)) return configuredUrl.replace(/^http:/i, "https:");
  return null;
}

export function ConsentAwareScripts({ isPremium, nonce }: { isPremium: boolean; nonce?: string }) {
  const { preferences } = useCookieConsent();
  if (!preferences) return null;

  const umamiWebsiteId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID?.trim();
  const umamiScriptUrl = resolveUmamiScriptUrl(process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL?.trim());

  return (
    <>
      {preferences.analytics && umamiWebsiteId && umamiScriptUrl ? (
        <Script
          src={umamiScriptUrl}
          data-website-id={umamiWebsiteId}
          nonce={nonce}
          strategy="lazyOnload"
        />
      ) : null}
      {preferences.advertising && !isPremium ? (
        <>
          <Script
            id="vignette-ad"
            nonce={nonce}
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `(function(s){s.dataset.zone='12152322',s.src='https://n6wxm.com/vignette.min.js'})([document.documentElement, document.body].filter(Boolean).pop().appendChild(document.createElement('script')))` ,
            }}
          />
          <Script
            id="inpage-push-ad"
            nonce={nonce}
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `(function(s){s.dataset.zone='12152404',s.src='https://nap5k.com/tag.min.js'})([document.documentElement, document.body].filter(Boolean).pop().appendChild(document.createElement('script')))` ,
            }}
          />
          <Script
            src="https://5gvci.com/act/files/tag.min.js?z=12152406"
            nonce={nonce}
            data-cfasync="false"
            async
            strategy="afterInteractive"
          />
        </>
      ) : null}
    </>
  );
}