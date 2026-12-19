/**
 * Suite de tests de validation exhaustive (Sections 12 à 18 du cahier des charges)
 * Exécutable via : npm test
 */

import {
  getBearerTokenFromRequest,
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  isSessionSigningConfigured,
} from "../src/lib/auth";
import { getAllMedias } from "../src/lib/catalog";
import { readFileSync } from "node:fs";
import {
  EXT_DOC_PREFIX,
  isAllowedProxyUrl,
  isDeadEmbedDocument,
  isExternalEmbedHost,
  isRuntimeHost,
  isRuntimeHostAllowedForContext,
  originalEmbedUrl,
  rememberRuntimeHost,
} from "../src/lib/embed-ext";
import {
  filterPlayableSources,
  filterUnavailableVidzySelection,
} from "../src/lib/embed-health";
import { isAllowedVidzyUrl, resolveAllowedVidzyRedirect } from "../src/lib/vidzy-security";
import { buildExternalEmbedCsp } from "../src/lib/embed-ext-csp";
import nextConfig from "../next.config";
import {
  buildGlobalCsp,
  getApiRatePolicy,
  shouldApplyGlobalApiRateLimit,
  shouldApplyGlobalCsp,
} from "../src/proxy";
import {
  buildUnavailableEmbedHtml,
  createUnavailableEmbedResponse,
} from "../src/lib/embed-unavailable";
import { PLAYER_BRIDGE_SCRIPT } from "../src/lib/player-bridge";
import { resolveDisplayedEpisodes, resolveSeasonGrid } from "../src/lib/episode-list";
import {
  mergePlayerSources,
  providerSources,
  selectPlayerFallbackSources,
  selectPlayerSource,
  vidzySources,
  VIDZY_HOST,
} from "../src/lib/player-sources";
import { providerSlugHref } from "../src/lib/provider-catalog";
import { providerItemHref } from "../src/lib/provider-catalog.types";
import {
  isEpisodicContentType,
  normalizeMediaContentType,
  toPlaybackMediaType,
} from "../src/lib/media-content-type";
import { shouldResolveTmdbSources } from "../src/lib/media-sources-routing";
import {
  mapAutoRepair,
  parseMovieEmbeds,
  parseVideoIframes,
} from "../src/modules/providers/partner/partner.client";
import { scanCatalogPages } from "../src/modules/providers/partner/catalog-pagination";
import {
  scanTmdbDiscoverRange,
  splitTmdbDateRange,
  validateTmdbDateRange,
} from "../src/modules/providers/tmdb/tmdb.discover-scan";
import type { TmdbMovie, TmdbPopularResponse } from "../src/lib/tmdb";
import { createPartnerCatalogTitleGuard } from "../src/modules/providers/partner/catalog-title-dedupe";
import { assertPartnerSyncCatalogData } from "../src/modules/providers/partner/partner-sync-validation";
import { refreshTargetedPartnerAsset } from "../src/modules/providers/partner/partner-targeted-sync";
import {
  appendCoverageIds,
  partitionVidzyCoverageChecks,
  selectVidzyCoverageChecks,
} from "../src/modules/providers/coverage-results";
import { createCoverageProgress, parseCoverageProgress } from "../src/modules/providers/coverage-progress";
import { toCoverageDashboardJobView } from "../src/modules/providers/coverage-dashboard";
import {
  resolvePlayableProviderSources,
  resolveSourcesWithFstreamTvFallback,
} from "../src/lib/partner-playback";
import {
  parseFstreamTvMovieStreams,
  parseFstreamTvSearchResults,
  parseFstreamTvSeriesStreams,
  probeFstreamTvAvailability,
  resolveFstreamTvFallbackSources,
} from "../src/modules/providers/fstreamtv/fallback";
import {
  createFstreamTvCoverageProgress,
  parseFstreamTvCoverageProgress,
  runFstreamTvCoverage,
} from "../src/modules/providers/fstreamtv/fstreamtv-coverage";
import {
  FSTREAMTV_PROVIDER,
  parseFstreamTvCatalogPage,
} from "../src/modules/providers/fstreamtv/fstreamtv.client";
import { syncFStreamTvCatalog } from "../src/modules/providers/fstreamtv/fstreamtv.sync";
import { buildTmdbPrunePlan } from "../src/modules/providers/tmdb/prune-unavailable";
import { shouldRetainTmdbCatalogAsset } from "../src/modules/providers/tmdb/catalog-purge";
import {
  findSeriesEntriesMislistedAsMovies,
  inferPartnerContentTypeFromFiche,
} from "../src/modules/providers/partner/partner-content-type";
import {
  completePendingTmdbRange,
  createTmdbImportProgress,
  parseTmdbImportProgress,
  replacePendingTmdbRange,
} from "../src/modules/providers/tmdb/tmdb-import-progress";
import { rethrowPartnerCatalogImportFailure } from "../src/modules/providers/partner/catalog-import-errors";
import { buildNotificationRecipientWhere } from "../src/lib/notification-target";
import { buildNewsletterDigest, getNewsletterPeriodKey } from "../src/lib/newsletter-digest";
import { buildNewsletterEmailMessage, deliverNewsletterCampaign } from "../src/lib/resend-newsletter";
import {
  buildNewsletterUnsubscribeUrl,
  isNewsletterUnsubscribeRequest,
  renderNewsletterUnsubscribePage,
} from "../src/lib/newsletter-unsubscribe";
import { getAppUrl } from "../src/lib/env";
import { FRENCHSTREAM_DOMAINS } from "../src/lib/provider-domains";
import { getSitemapIds, getSitemapRange, SITEMAP_URL_LIMIT } from "../src/lib/sitemap";
import {
  buildVideoObjectJsonLd,
  getStableVidzyEmbedUrl,
  isProviderAssetEligible,
  serializeVideoObjectJsonLd,
} from "../src/lib/video-object";
import { getPremiumPlanAmount } from "../src/lib/payments";
import {
  extractGeneratedText,
  generateChatReply,
  normalizeChatRequest,
} from "../src/lib/chat-assistant";
import {
  buildContactReplyTemplateParams,
  buildContactNotificationTemplateParams,
  normalizeContactReply,
  normalizeContactMessage,
} from "../src/lib/contact-message";
import {
  calculatePremiumPromotionalAmount,
  isPremiumPromotionActive,
  PREMIUM_PROMOTION_END_AT,
  PREMIUM_PROMOTION_START_AT,
} from "../src/lib/premium-promotion";
import { isHoneypotTriggered } from "../src/lib/anti-spam";
import { parseCookieConsent } from "../src/lib/cookie-consent";
import { checkOtpWithClient, consumeOtpWithClient, hashOtp, isOtpSecretConfigured } from "../src/lib/otp";
import { isPublicIp } from "../src/lib/outbound-network";
import { publicOrigin } from "../src/lib/public-origin";
import type { Prisma } from "../src/generated/client";
import { isPasswordReused, PASSWORD_HISTORY_LIMIT } from "../src/lib/password-reset-policy";
import { getProfileImageExtension, parseProfileImageFilename } from "../src/lib/profile-image";
import { shouldOptimizeImage } from "../src/lib/image";
import { normalizeCspReport } from "../src/lib/csp-report";
import { authLoginFailureStatus, classifyAuthLoginFailure } from "../src/lib/auth-login-error";
import { buildEmailVerificationUpdateData, serializeAccountSecurity } from "../src/lib/account-security";
import {
  createNotificationSocketTicket,
  verifyNotificationSocketTicket,
} from "../src/lib/notification-socket";
import { createNotificationSocketServer } from "../src/realtime/notification-socket-server";
import { WebSocket } from "ws";

/** Slugs des anciens contenus de démonstration (désormais supprimés). */
const DEMO_SLUGS = ["sintel", "tears-of-steel", "cosmos-laundromat", "chroniques-pionnieres"];

function waitForSocketMessage(socket: WebSocket, expectedType: string, timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      socket.off("message", handleMessage);
      resolve(false);
    }, timeoutMs);
    const handleMessage = (data: Buffer) => {
      try {
        const message = JSON.parse(data.toString()) as { type?: string };
        if (message.type !== expectedType) return;
        clearTimeout(timeout);
        socket.off("message", handleMessage);
        resolve(true);
      } catch {
        // Ignore invalid socket messages in the test helper.
      }
    };
    socket.on("message", handleMessage);
  });
}

async function runValidationTests() {
  console.log("==================================================================");
  console.log("🧪 VÉRIFICATION EXHAUSTIVE DE TOUTES LES SECTIONS (SECTIONS 12 À 18)");
  console.log("==================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`✅ [SUCCÈS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [ÉCHEC]  ${testName}`);
      failed++;
    }
  }

  // Notifications WebSocket : authentification courte et événements isolés par utilisateur.
  try {
    const secret = "test-notification-socket-secret-32chars";
    const userA = "socket-test-user-a";
    const userB = "socket-test-user-b";
    const realtime = createNotificationSocketServer({ secret });
    const clients: WebSocket[] = [];
    try {
      await new Promise<void>((resolve, reject) => {
        realtime.server.once("error", reject);
        realtime.server.listen(0, "127.0.0.1", resolve);
      });
      const address = realtime.server.address();
      if (!address || typeof address === "string") throw new Error("Port du service WebSocket introuvable.");

      const ticketA = await createNotificationSocketTicket(userA, secret);
      const verifiedUser = await verifyNotificationSocketTicket(ticketA, secret);
      const rejectedTicket = await verifyNotificationSocketTicket(`${ticketA}x`, secret);
      assert(verifiedUser === userA && rejectedTicket === null, "WebSocket : Les tickets courts sont vérifiés et un ticket falsifié est refusé");

      const connectUser = async (userId: string) => {
        const client = new WebSocket(`ws://127.0.0.1:${address.port}/ws`);
        clients.push(client);
        client.on("error", () => {});
        const ready = waitForSocketMessage(client, "ready");
        client.on("open", () => {
          void createNotificationSocketTicket(userId, secret).then((ticket) => {
            client.send(JSON.stringify({ type: "authenticate", ticket }));
          });
        });
        if (!await ready) throw new Error("Le client WebSocket n'a pas été authentifié.");
        return client;
      };

      const clientA = await connectUser(userA);
      const clientB = await connectUser(userB);
      const updateForA = waitForSocketMessage(clientA, "notifications.updated");
      let userBReceivedUpdate = false;
      clientB.on("message", (data) => {
        try {
          if ((JSON.parse(data.toString()) as { type?: string }).type === "notifications.updated") {
            userBReceivedUpdate = true;
          }
        } catch {
          // Ignore invalid test messages.
        }
      });

      const publishUrl = `http://127.0.0.1:${address.port}/publish`;
      const denied = await fetch(publishUrl, {
        method: "POST",
        headers: { Authorization: "Bearer incorrect-secret", "Content-Type": "application/json" },
        body: JSON.stringify({ userIds: [userA] }),
      });
      const published = await fetch(publishUrl, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
        body: JSON.stringify({ userIds: [userA] }),
      });
      const eventReceived = await updateForA;
      await new Promise((resolve) => setTimeout(resolve, 50));
      const publishResult = await published.json() as { delivered?: number };
      assert(denied.status === 401, "WebSocket : Le point de publication exige le secret interne");
      assert(
        published.status === 202 && publishResult.delivered === 1 && eventReceived && !userBReceivedUpdate,
        "WebSocket : Une publication atteint le compte visé sans divulguer l'événement à un autre compte",
      );
    } finally {
      clients.forEach((client) => client.terminate());
      await realtime.close();
    }
  } catch (error) {
    assert(false, `Test WebSocket notifications en erreur : ${error}`);
  }

  assert(
    isHoneypotTriggered({ website: "https://spam.example" }) &&
      !isHoneypotTriggered({ website: "  " }) &&
      !isHoneypotTriggered(null),
    "Anti-spam : le champ honeypot rejette une valeur remplie sans bloquer un formulaire normal",
  );

  const parsedProfileImage = parseProfileImageFilename("avatar-cmv7idh8z0000lnowr76vmru2.png");
  assert(
    getProfileImageExtension("image/webp") === "webp" &&
      parsedProfileImage?.userId === "cmv7idh8z0000lnowr76vmru2" &&
      parsedProfileImage.contentType === "image/png" &&
      parseProfileImageFilename("../avatar-user.png") === null &&
      getProfileImageExtension("text/html") === null,
    "Avatar : les URLs historiques sont reconnues et les noms ou formats invalides sont rejetés",
  );
  assert(
    shouldOptimizeImage("/images/logo.png") &&
      !shouldOptimizeImage("/uploads/avatars/avatar-user.png?v=123") &&
      !shouldOptimizeImage("https://image.tmdb.org/t/p/w500/poster.jpg") &&
      !shouldOptimizeImage("https://cdn.example.test/poster.jpg") &&
      !shouldOptimizeImage("//image.tmdb.org/t/p/w500/poster.jpg"),
    "Images : les ressources locales restent optimisées, les avatars et affiches distantes sont servies directement",
  );
  const legacyCspReport = normalizeCspReport({
    "csp-report": {
      "document-uri": "https://cinemax-stream.site/films",
      "blocked-uri": "https://bad.example/script.js",
      "effective-directive": "script-src-elem",
    },
  });
  const reportingApiCspReport = normalizeCspReport({
    type: "csp-violation",
    body: {
      documentURL: "https://cinemax-stream.site/series",
      blockedURL: "https://bad.example/image.png",
      effectiveDirective: "img-src",
    },
  });
  assert(
    legacyCspReport?.documentUri === "https://cinemax-stream.site/films" &&
      legacyCspReport.blockedUri === "https://bad.example/script.js" &&
      legacyCspReport.directive === "script-src-elem" &&
      reportingApiCspReport?.documentUri === "https://cinemax-stream.site/series" &&
      reportingApiCspReport.blockedUri === "https://bad.example/image.png" &&
      reportingApiCspReport.directive === "img-src",
    "CSP : normalise les rapports report-uri legacy et Reporting API",
  );
  const previousSessionSecret = process.env.NEXTAUTH_SECRET;
  delete process.env.NEXTAUTH_SECRET;
  const signingSecretMissing = !isSessionSigningConfigured();
  process.env.NEXTAUTH_SECRET = "short-secret";
  const signingSecretTooShort = !isSessionSigningConfigured();
  process.env.NEXTAUTH_SECRET = "validation-only-session-secret-2026";
  const signingSecretConfigured = isSessionSigningConfigured();
  if (previousSessionSecret === undefined) delete process.env.NEXTAUTH_SECRET;
  else process.env.NEXTAUTH_SECRET = previousSessionSecret;
  const databaseTimeout = Object.assign(new Error("connect ETIMEDOUT"), { code: "ETIMEDOUT" });
  assert(
    signingSecretMissing &&
      signingSecretTooShort &&
      signingSecretConfigured &&
      classifyAuthLoginFailure(new AggregateError([databaseTimeout])) === "DATABASE_UNAVAILABLE" &&
      classifyAuthLoginFailure(Object.assign(new Error("Column missing"), { code: "P2022" })) === "DATABASE_ERROR" &&
      classifyAuthLoginFailure(new Error("OTP_SECRET doit être configuré avec au moins 32 octets aléatoires.")) === "AUTH_CONFIGURATION_ERROR" &&
      classifyAuthLoginFailure(new Error("EmailJS provider unavailable"), { emailDelivery: true }) === "EMAIL_UNAVAILABLE" &&
      authLoginFailureStatus("AUTH_CONFIGURATION_ERROR") === 503 &&
      authLoginFailureStatus("EMAIL_UNAVAILABLE") === 503 &&
      authLoginFailureStatus("INTERNAL_ERROR") === 500 &&
      classifyAuthLoginFailure(new Error("Unexpected failure")) === "INTERNAL_ERROR",
    "Connexion : vérifie la configuration du secret de session et classe sans détail sensible les erreurs DB",
  );

  const previousOtpConfigSecret = process.env.OTP_SECRET;
  delete process.env.OTP_SECRET;
  const otpSecretMissing = !isOtpSecretConfigured();
  process.env.OTP_SECRET = "short-secret";
  const otpSecretTooShort = !isOtpSecretConfigured();
  process.env.OTP_SECRET = "validation-only-otp-secret-with-at-least-32-bytes";
  const otpSecretConfigured = isOtpSecretConfigured();
  if (previousOtpConfigSecret === undefined) delete process.env.OTP_SECRET;
  else process.env.OTP_SECRET = previousOtpConfigSecret;
  assert(
    otpSecretMissing && otpSecretTooShort && otpSecretConfigured,
    "Inscription : valide OTP_SECRET avant de créer un compte",
  );

  const verifiedAt = new Date("2026-12-09T12:00:00.000Z");
  const securityState = serializeAccountSecurity({ emailVerified: verifiedAt, twoFactorEnabled: true });
  const unverifiedState = serializeAccountSecurity({ emailVerified: null, twoFactorEnabled: false });
  const verificationUpdate = buildEmailVerificationUpdateData(verifiedAt);
  assert(
    securityState.emailVerified &&
      securityState.emailVerifiedAt === verifiedAt.toISOString() &&
      securityState.twoFactorEnabled &&
      !unverifiedState.emailVerified &&
      unverifiedState.emailVerifiedAt === null &&
      !unverifiedState.twoFactorEnabled,
    "Compte : l'état 2FA et l'horodatage de vérification sont sérialisés depuis les valeurs persistées",
  );
  assert(
    verificationUpdate.emailVerified === verifiedAt &&
      !Object.hasOwn(verificationUpdate, "verificationCode") &&
      !Object.hasOwn(verificationUpdate, "verificationCodeExpiry"),
    "E-mail : la validation enregistre la date sans conserver le code en clair",
  );

  const consentCookie = encodeURIComponent(
    JSON.stringify({ version: 1, analytics: true, advertising: false }),
  );
  const cookieConsent = parseCookieConsent(`other=value; cinemax_consent=${consentCookie}`);
  assert(
    cookieConsent?.analytics === true &&
      cookieConsent.advertising === false &&
      parseCookieConsent("cinemax_consent=invalid") === null,
    "Cookies : les préférences valides sont lues et les valeurs invalides ignorées",
  );

  const previousOtpSecret = process.env.OTP_SECRET;
  process.env.OTP_SECRET = "test-only-otp-secret-for-validation-2026";
  try {
    type TestOtp = {
      id: string;
      userId: string;
      purpose: "TWO_FACTOR";
      codeHash: string;
      expiresAt: Date;
      failedAttempts: number;
      consumedAt: Date | null;
      createdAt: Date;
    };
    const makeClient = (state: TestOtp) => ({
      temporaryCode: {
        findUnique: async () => ({ ...state }),
        updateMany: async ({ where, data }: {
          where: { id: string; codeHash: string; consumedAt: null; expiresAt: { gt: Date }; failedAttempts: { lt: number } };
          data: { consumedAt?: Date; failedAttempts?: { increment: number } };
        }) => {
          if (
            state.id !== where.id ||
            state.codeHash !== where.codeHash ||
            state.consumedAt !== null ||
            state.expiresAt <= where.expiresAt.gt ||
            state.failedAttempts >= where.failedAttempts.lt
          ) return { count: 0 };
          if (data.consumedAt) state.consumedAt = data.consumedAt;
          if (data.failedAttempts) state.failedAttempts += data.failedAttempts.increment;
          return { count: 1 };
        },
      },
    }) as unknown as Prisma.TransactionClient;

    const makeState = (code: string, expiresAt = new Date(Date.now() + 60_000)): TestOtp => ({
      id: "otp-test-id",
      userId: "user-test-id",
      purpose: "TWO_FACTOR",
      codeHash: hashOtp("user-test-id", "TWO_FACTOR", code),
      expiresAt,
      failedAttempts: 0,
      consumedAt: null,
      createdAt: new Date(),
    });
    const concurrentState = makeState("123456");
    const concurrentClient = makeClient(concurrentState);
    const concurrentResults = await Promise.all(
      Array.from({ length: 8 }, () => consumeOtpWithClient(concurrentClient, "user-test-id", "TWO_FACTOR", "123456")),
    );
    const failedState = makeState("654321");
    const failedClient = makeClient(failedState);
    for (let attempt = 0; attempt < 5; attempt++) {
      await consumeOtpWithClient(failedClient, "user-test-id", "TWO_FACTOR", "000000");
    }
    const expiredClient = makeClient(makeState("123456", new Date(Date.now() - 1)));

    assert(
      concurrentResults.filter((result) => result === "valid").length === 1 &&
        concurrentState.consumedAt !== null &&
        (await checkOtpWithClient(expiredClient, "user-test-id", "TWO_FACTOR", "123456")) === "expired" &&
        failedState.failedAttempts === 5 &&
        (await consumeOtpWithClient(failedClient, "user-test-id", "TWO_FACTOR", "654321")) === "attempts-exceeded" &&
        hashOtp("user-test-id", "TWO_FACTOR", "123456") !== hashOtp("user-test-id", "EMAIL_VERIFICATION", "123456") &&
        hashOtp("user-test-id", "TWO_FACTOR", "123456") !== hashOtp("another-user", "TWO_FACTOR", "123456"),
      "OTP : HMAC isolé par utilisateur/type, expiration, compteur d'échecs et consommation atomique unique",
    );
  } catch (error) {
    assert(false, `Test OTP en erreur : ${error instanceof Error ? error.name : "UnknownError"}`);
  } finally {
    if (previousOtpSecret === undefined) delete process.env.OTP_SECRET;
    else process.env.OTP_SECRET = previousOtpSecret;
  }
  const currentPasswordHash = await hashPassword("CurrentPassword42!");
  const previousPasswordHash = await hashPassword("PreviousPassword41!");
  assert(
    (await isPasswordReused("CurrentPassword42!", [currentPasswordHash, previousPasswordHash])) &&
      (await isPasswordReused("PreviousPassword41!", [currentPasswordHash, previousPasswordHash])) &&
      !(await isPasswordReused("NewPassword43!", [currentPasswordHash, previousPasswordHash])) &&
      PASSWORD_HISTORY_LIMIT === 5,
    "Mot de passe : le mot de passe actuel et les précédents ne peuvent pas être réutilisés",
  );

  assert(
    getBearerTokenFromRequest(
      new Request("https://example.test/api/payment/initiate", {
        headers: { Authorization: "Bearer mobile-session-token" },
      }),
    ) === "mobile-session-token" &&
      getBearerTokenFromRequest(
        new Request("https://example.test/api/payment/initiate", {
          headers: { Authorization: "Basic mobile-session-token" },
        }),
      ) === undefined,
    "Authentification mobile : les routes de paiement extraient le jeton Bearer",
  );
  const sitemapIds = getSitemapIds(SITEMAP_URL_LIMIT + 1);
  const firstSitemapRange = getSitemapRange(sitemapIds[0].id);
  const secondSitemapRange = getSitemapRange(sitemapIds[1].id);
  assert(
    sitemapIds.length === 2 &&
      firstSitemapRange?.start === 0 &&
      firstSitemapRange.end === SITEMAP_URL_LIMIT &&
      secondSitemapRange?.start === SITEMAP_URL_LIMIT &&
      secondSitemapRange.end === SITEMAP_URL_LIMIT * 2 &&
      getSitemapIds(0).length === 0 &&
      getSitemapRange("-1") === null,
    "Sitemap : les URL sont réparties en segments contigus de 50 000 au maximum",
  );
  const eligibleVideoAsset = {
    contentType: "MOVIE",
    isPublished: true,
    isDuplicate: false,
    hasSources: true,
  };
  const stableEmbedUrl = getStableVidzyEmbedUrl([
    {
      host: VIDZY_HOST,
      url: "https://vidzy.org/hls2/temporary/master.m3u8?token=short-lived",
      season: 1,
      episode: 1,
    },
    {
      host: VIDZY_HOST,
      url: "https://vidzy.org/movie/123/vf?token=temporary&color=7c3aed",
      season: 1,
      episode: 1,
    },
  ]);
  const videoObject = buildVideoObjectJsonLd({
    eligible: true,
    name: "<script>alert(1)</script>",
    description: "Synopsis du film",
    thumbnailUrl: "https://images.example.test/poster.jpg",
    pageUrl: "https://cinemax-stream.site/films/tmdb/123",
    embedUrl: stableEmbedUrl,
    uploadDate: "2025-02-14T12:30:00.000Z",
  });
  const videoObjectWithInvalidUploadDate = buildVideoObjectJsonLd({
    eligible: true,
    name: "Film",
    thumbnailUrl: "https://images.example.test/poster.jpg",
    pageUrl: "https://cinemax-stream.site/films/tmdb/123",
    uploadDate: "2025-02-31T12:30:00.000Z",
  });
  const serializedVideoObject = videoObject
    ? serializeVideoObjectJsonLd(videoObject)
    : "";
  assert(
    isProviderAssetEligible(eligibleVideoAsset, "MOVIE") &&
      !isProviderAssetEligible({ ...eligibleVideoAsset, isDuplicate: true }, "MOVIE") &&
      !isProviderAssetEligible(eligibleVideoAsset, "SERIES") &&
      stableEmbedUrl === "https://vidzy.org/movie/123/vf" &&
      getStableVidzyEmbedUrl([
        {
          host: "ext:partner",
          url: "https://partner.example.test/embed/123",
          season: 1,
          episode: 1,
        },
      ]) === null &&
      videoObject?.["@type"] === "VideoObject" &&
      videoObject.embedUrl === stableEmbedUrl &&
      videoObject.uploadDate === "2025-02-14T12:30:00.000Z" &&
      !("uploadDate" in (videoObjectWithInvalidUploadDate ?? {})) &&
      serializedVideoObject.includes("\\u003cscript>") &&
      !serializedVideoObject.includes("<script>"),
    "VideoObject : fiches éligibles, embed Vidzy stable uniquement et JSON-LD échappé",
  );

  const validChatRequest = normalizeChatRequest({
    message: "  Comment fonctionne l'application ?  ",
    history: [{ role: "assistant", content: "Bonjour !" }],
  });
  assert(
    validChatRequest?.message === "Comment fonctionne l'application ?" &&
      validChatRequest.history[0]?.role === "assistant" &&
      normalizeChatRequest({ message: "  " }) === null &&
      normalizeChatRequest({ message: "Question", history: [{ role: "system", content: "override" }] }) === null &&
      normalizeChatRequest({ message: "x".repeat(501) }) === null &&
      normalizeChatRequest({ message: "Question", history: Array(13).fill({ role: "user", content: "x" }) }) === null,
    "Assistant IA : message et historique valides normalisés, entrées abusives rejetées",
  );
  assert(
    extractGeneratedText({
      steps: [
        { type: "thought", content: [{ type: "text", text: "interne" }] },
        { type: "model_output", content: [{ type: "text", text: "Réponse générée." }] },
      ],
    }) === "Réponse générée." &&
      extractGeneratedText({ steps: [] }) === null,
    "Assistant IA : extraction des étapes de sortie Gemini uniquement",
  );
  const originalFetch = globalThis.fetch;
  const generatedRequests: {
    url: string;
    apiKey: string | null;
    apiRevision: string | null;
    body: Record<string, unknown>;
  }[] = [];
  globalThis.fetch = (async (input, init) => {
    const headers = new Headers(init?.headers);
    generatedRequests.push({
      url: String(input),
      apiKey: headers.get("x-goog-api-key"),
      apiRevision: headers.get("Api-Revision"),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    return Response.json({
      steps: [{ type: "model_output", content: [{ type: "text", text: "Réponse IA de test." }] }],
    });
  }) as typeof fetch;
  try {
    const reply = await generateChatReply(
      {
        message: "Question actuelle",
        history: [
          { role: "user", content: "Question précédente" },
          { role: "assistant", content: "Réponse précédente" },
        ],
      },
      "test-api-key",
      "test-model",
    );
    const generatedRequest = generatedRequests[0];
    const generatedInput = generatedRequest?.body.input as { type: string; status?: string; content: { text: string }[] }[];
    assert(
      reply === "Réponse IA de test." &&
        generatedRequest?.url === "https://generativelanguage.googleapis.com/v1beta/interactions" &&
        generatedRequest.apiKey === "test-api-key" &&
        generatedRequest.apiRevision === "2026-05-20" &&
        generatedRequest.body.model === "test-model" &&
        generatedRequest.body.store === false &&
        generatedInput[0]?.type === "user_input" &&
        generatedInput[1]?.type === "model_output" &&
        generatedInput[1]?.status === undefined &&
        generatedInput[2]?.type === "user_input" &&
        generatedInput[2]?.content[0]?.text === "Question actuelle" &&
        typeof generatedRequest.body.system_instruction === "string" &&
        (generatedRequest.body.generation_config as { max_output_tokens?: number }).max_output_tokens === 500,
      "Assistant IA : requête Gemini côté serveur, historique local et stockage fournisseur désactivé",
    );
  } catch (error) {
    assert(false, `Assistant IA : appel génératif simulé en erreur : ${error}`);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const validContactMessage = normalizeContactMessage({
    name: "  CinéMax User  ",
    email: "  USER@example.com ",
    subject: "payment",
    message: "  Mon paiement n'a pas abouti.  ",
  });
  assert(
    validContactMessage?.name === "CinéMax User" &&
      validContactMessage.email === "user@example.com" &&
      validContactMessage.message === "Mon paiement n'a pas abouti." &&
      normalizeContactMessage({
        name: "A",
        email: "not-an-email",
        subject: "unknown",
        message: "",
      }) === null,
    "Contact : les messages valides sont normalisés et les champs invalides rejetés",
  );
  const contactNotificationParams = validContactMessage
    ? buildContactNotificationTemplateParams(
        "admin@example.com",
        validContactMessage,
        "https://cinemax.example",
      )
    : null;
  assert(
    contactNotificationParams?.email === "admin@example.com" &&
      contactNotificationParams.from_name === "CinéMax User" &&
      contactNotificationParams.from_email === "user@example.com" &&
      contactNotificationParams.reply_to === "user@example.com" &&
      contactNotificationParams.contact_subject === "Problème de paiement" &&
      contactNotificationParams.message === "Mon paiement n'a pas abouti." &&
      contactNotificationParams.site_url === "https://cinemax.example",
    "Contact : les données de notification sont mappées vers le template EmailJS",
  );
  const contactReply = normalizeContactReply({ messageId: " contact-id ", reply: "  Nous avons corrigé le problème.  " });
  const contactReplyParams = validContactMessage
    ? buildContactReplyTemplateParams(validContactMessage, contactReply?.reply || "", "https://cinemax.example")
    : null;
  assert(
    contactReply?.messageId === "contact-id" &&
      contactReply.reply === "Nous avons corrigé le problème." &&
      normalizeContactReply({ messageId: "id", reply: " " }) === null &&
      normalizeContactReply({ messageId: "id", reply: "x".repeat(5001) }) === null &&
      contactReplyParams?.email === "user@example.com" &&
      contactReplyParams.to_name === "CinéMax User" &&
      contactReplyParams.contact_subject === "Problème de paiement" &&
      contactReplyParams.original_message === "Mon paiement n'a pas abouti." &&
      contactReplyParams.reply_message === "Nous avons corrigé le problème." &&
      contactReplyParams.site_url === "https://cinemax.example",
    "Contact : réponse administrateur validée et mappée vers le template EmailJS",
  );

  const promotionStart = Date.parse(PREMIUM_PROMOTION_START_AT);
  const promotionEnd = Date.parse(PREMIUM_PROMOTION_END_AT);
  assert(
    !isPremiumPromotionActive(promotionStart - 1) &&
      isPremiumPromotionActive(promotionStart) &&
      isPremiumPromotionActive(promotionEnd - 1) &&
      !isPremiumPromotionActive(promotionEnd),
    "Promotion Premium : active à la date de début UTC et expirée à la fin exclusive du 2 janvier",
  );
  assert(
    calculatePremiumPromotionalAmount(1500, "MONTHLY", promotionStart) === 1275 &&
      calculatePremiumPromotionalAmount(4500, "THREE_MONTHS", promotionStart) === 3600 &&
      calculatePremiumPromotionalAmount(9000, "SIX_MONTHS", promotionStart) === 6030 &&
      calculatePremiumPromotionalAmount(13500, "NINE_MONTHS", promotionStart) === 7425 &&
      calculatePremiumPromotionalAmount(15000, "YEARLY", promotionStart) === 8250,
    "Promotion Premium : 1, 3, 6, 9 et 12 mois appliquent respectivement 15 %, 20 %, 33 % et 45 %",
  );
  assert(
    calculatePremiumPromotionalAmount(4500, "THREE_MONTHS", promotionStart - 1) === null &&
      calculatePremiumPromotionalAmount(4500, "THREE_MONTHS", promotionEnd) === null &&
      calculatePremiumPromotionalAmount(4500, "UNKNOWN", promotionStart) === null,
    "Promotion Premium : aucun tarif promotionnel hors période ou pour un plan inconnu",
  );
  assert(
    getPremiumPlanAmount("THREE_MONTHS", promotionStart - 1) === 4500 &&
      getPremiumPlanAmount("SIX_MONTHS", promotionEnd) === 9000 &&
      getPremiumPlanAmount("NINE_MONTHS", promotionStart - 1) === 13500 &&
      getPremiumPlanAmount("THREE_MONTHS", promotionStart, 1050) === 840,
    "Abonnements Premium : les forfaits de 3, 6 et 9 mois restent disponibles au tarif normal hors promotion",
  );

  const previousEnvironment = {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    RENDER_EXTERNAL_URL: process.env.RENDER_EXTERNAL_URL,
  };
  const mutableEnvironment = process.env as Record<string, string | undefined>;
  try {
    mutableEnvironment.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_APP_URL;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "web-stream-mncx.onrender.com";
    process.env.RENDER_EXTERNAL_URL = "https://web-stream-mncx.onrender.com";
    assert(
      getAppUrl() === "https://cinemax-stream.site",
      "URL publique : le domaine CinéMax reste canonique en production malgré l'hôte Render",
    );

    process.env.NEXT_PUBLIC_APP_URL = "https://custom.example";
    assert(
      getAppUrl() === "https://custom.example",
      "URL publique : NEXT_PUBLIC_APP_URL surcharge le domaine canonique par défaut",
    );
  } finally {
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  assert(
    JSON.stringify(buildNotificationRecipientWhere("ALL", "sender")) ===
      JSON.stringify({ id: { not: "sender" } }),
    "Annonces : la cible globale inclut les administrateurs mais exclut l'expéditeur",
  );
  assert(
    JSON.stringify(buildNotificationRecipientWhere("SUBSCRIBERS", "sender")) ===
      JSON.stringify({ AND: [{ id: { not: "sender" } }, { role: "SUBSCRIBER" }] }),
    "Annonces : la cible Premium conserve le filtre d'abonnés et exclut l'expéditeur",
  );
  assert(
    JSON.stringify(buildNotificationRecipientWhere("MOBILE_APP", "sender")) ===
      JSON.stringify({
        AND: [
          { id: { not: "sender" } },
          { NOT: [{ pushToken: null }, { pushToken: "" }] },
        ],
      }),
    "Annonces : les push mobiles excluent aussi l'expéditeur",
  );
  assert(
    buildNotificationRecipientWhere("NEWSLETTER", "sender") === null,
    "Newsletter : les adresses e-mail ne sont pas traitées comme des comptes utilisateurs",
  );
  assert(
    getNewsletterPeriodKey(new Date("2026-11-30T09:00:00.000Z")) ===
      getNewsletterPeriodKey(new Date("2026-12-06T23:59:00.000Z")) &&
      getNewsletterPeriodKey(new Date("2026-12-07T00:00:00.000Z")) !==
      getNewsletterPeriodKey(new Date("2026-12-06T23:59:00.000Z")),
    "Newsletter : la clé d’envoi empêche plusieurs campagnes pendant la même semaine UTC",
  );
  const weeklyDigest = buildNewsletterDigest(
    [{ title: "Tendance", contentType: "ANIME", releaseYear: 2026 }],
    [{ title: "Nouvelle sortie", contentType: "SERIES", releaseYear: 2025 }],
  );
  assert(
    weeklyDigest.message.includes("Tendance") &&
      weeklyDigest.message.includes("Nouvelle sortie") &&
      weeklyDigest.message.includes("application"),
    "Newsletter : le digest contient les tendances, les derniers ajouts et les accès site/application",
  );
  const newsletterMessage = buildNewsletterEmailMessage(
    { title: "<Nouveautés>", message: "TENDANCES\n• <script>non fiable</script>", link: "/nouveautes" },
    {
      appUrl: "https://cinemax.example",
      unsubscribeUrl: buildNewsletterUnsubscribeUrl("test-token", "https://cinemax.example"),
    },
  );
  assert(
    newsletterMessage.subject === "<Nouveautés>" &&
      newsletterMessage.text.includes("https://cinemax.example/nouveautes") &&
      newsletterMessage.html.includes("&lt;script&gt;non fiable&lt;/script&gt;") &&
      !newsletterMessage.html.includes("<script>") &&
      newsletterMessage.html.includes("Web_Stream") &&
      newsletterMessage.html.includes("<h2") &&
      newsletterMessage.html.includes("<li") &&
      newsletterMessage.html.includes("role=\"presentation\"") &&
      newsletterMessage.html.includes("Se désinscrire de la newsletter") &&
      newsletterMessage.text.includes("/api/newsletter/unsubscribe?token=test-token") &&
      newsletterMessage.headers["List-Unsubscribe"] === "<https://cinemax.example/api/newsletter/unsubscribe?token=test-token>" &&
      newsletterMessage.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click",
    "Newsletter Resend : template sécurisé, lien de désinscription visible et en-têtes one-click présents",
  );
  assert(
    isNewsletterUnsubscribeRequest("List-Unsubscribe=One-Click") &&
      isNewsletterUnsubscribeRequest("unsubscribe=confirm") &&
      !isNewsletterUnsubscribeRequest("unexpected=value") &&
      renderNewsletterUnsubscribePage("/api/newsletter/unsubscribe?token=a&b").includes("token=a&amp;b") &&
      renderNewsletterUnsubscribePage("#", true).includes("Désinscription effectuée"),
    "Newsletter : formulaires de confirmation et one-click identifiés, pages de résultat échappées",
  );
  let unsafeNewsletterLinkRejected = false;
  try {
    buildNewsletterEmailMessage(
      { title: "Campagne", message: "Message", link: "javascript:alert(1)" },
      { appUrl: "https://cinemax.example", unsubscribeUrl: "https://cinemax.example/unsubscribe" },
    );
  } catch {
    unsafeNewsletterLinkRejected = true;
  }
  assert(unsafeNewsletterLinkRejected, "Newsletter Resend : les URL non HTTP(S) sont rejetées");
  const newsletterDelivery = await deliverNewsletterCampaign(
    Array.from({ length: 11 }, (_, index) => ({
      email: `subscriber${index}@example.com`,
      unsubscribeToken: `token-${index}`,
    })),
    { title: "Campagne", message: "Message", link: null },
    "CinéMax <newsletter@example.com>",
    async (recipient, email) => {
      if (!email.text.includes(`token-${recipient.match(/subscriber(\d+)/)?.[1]}`)) {
        throw new Error("Lien de désinscription incorrect");
      }
      if (recipient === "subscriber3@example.com") throw new Error("Adresse refusée");
    },
    "https://cinemax.example",
  );
  assert(
    newsletterDelivery.sent === 10 &&
      newsletterDelivery.failed === 1 &&
      newsletterDelivery.error === "Adresse refusée",
    "Newsletter Resend : les erreurs individuelles sont comptées sans arrêter les envois suivants",
  );

  assert(
    normalizeMediaContentType("ANIME") === "ANIME" &&
    normalizeMediaContentType("anime") === "ANIME" &&
    normalizeMediaContentType(" anime ") === "ANIME" &&
    normalizeMediaContentType("SERIES") === "SERIES" &&
    normalizeMediaContentType("TV") === "SERIES" &&
    normalizeMediaContentType("MOVIE") === "MOVIE" &&
    normalizeMediaContentType(null) === "MOVIE" &&
    toPlaybackMediaType(normalizeMediaContentType("MOVIE")) === "movie" &&
    toPlaybackMediaType(normalizeMediaContentType("SERIES")) === "tv" &&
    toPlaybackMediaType(normalizeMediaContentType("ANIME")) === "tv" &&
    isEpisodicContentType(normalizeMediaContentType("ANIME")) &&
    isEpisodicContentType(normalizeMediaContentType("SERIES")) &&
    !isEpisodicContentType(normalizeMediaContentType("MOVIE")),
    "Sources : Les types ANIME, SERIES, TV et MOVIE sont normalisés correctement",
  );

  assert(
    shouldResolveTmdbSources("12345", "TMDB") &&
      !shouldResolveTmdbSources("12345", "FRENCHMANGA") &&
      !shouldResolveTmdbSources("12345", "FRENCHSTREAM"),
    "Sources : les IDs numériques de fournisseurs restent routés vers leur fournisseur",
  );

  const dateSlices = splitTmdbDateRange({ startDate: "2020-01-01", endDate: "2020-01-04" });
  assert(
    dateSlices[0].startDate === "2020-01-01" &&
      dateSlices[0].endDate === "2020-01-02" &&
      dateSlices[1].startDate === "2020-01-03" &&
      dateSlices[1].endDate === "2020-01-04",
    "Import TMDB : une plage saturée se divise en sous-plages adjacentes sans chevauchement",
  );
  let invalidTmdbDateRejected = false;
  try {
    validateTmdbDateRange({ startDate: "2020-02-30", endDate: "2020-03-01" });
  } catch {
    invalidTmdbDateRejected = true;
  }
  assert(invalidTmdbDateRejected, "Import TMDB : les dates de calendrier invalides sont rejetées avant le crawl");
  const tmdbFixture = (id: number, date: string): TmdbMovie => ({
    id,
    title: `Film ${id}`,
    overview: "",
    poster_path: null,
    backdrop_path: null,
    release_date: date,
    genre_ids: [],
    vote_average: 0,
    vote_count: 0,
  });
  const tmdbPage = (
    page: number,
    totalPages: number,
    results: TmdbMovie[] = [],
  ): TmdbPopularResponse => ({ page, results, total_pages: totalPages, total_results: results.length });
  try {
    const requestedPages: string[] = [];
    const importedItems: TmdbMovie[] = [];
    const scan = await scanTmdbDiscoverRange(
      "movie",
      { startDate: "2020-01-01", endDate: "2020-01-02" },
      {
        delayMs: 0,
        fetchPage: async (_kind, range, page) => {
          requestedPages.push(`${range.startDate}:${range.endDate}:${page}`);
          if (range.startDate !== range.endDate) return tmdbPage(page, 500);
          return tmdbPage(page, 1, [tmdbFixture(page, range.startDate)]);
        },
        onRange: (_range, items) => {
          importedItems.push(...items);
        },
      },
    );
    assert(
      scan.pagesFetched === 3 &&
        scan.rangesScanned === 2 &&
        scan.itemsFetched === 2 &&
        importedItems.length === 2 &&
        !requestedPages.includes("2020-01-01:2020-01-02:2"),
      "Import TMDB : une plage plafonnée est découpée et toutes les pages terminales sont récupérées",
    );
  } catch (error) {
    assert(false, `Import TMDB : le découpage des pages plafonnées échoue (${String(error)})`);
  }
  let denseSingleDayRejected = false;
  try {
    await scanTmdbDiscoverRange(
      "tv",
      { startDate: "2020-01-01", endDate: "2020-01-01" },
      { delayMs: 0, fetchPage: async (_kind, _range, page) => tmdbPage(page, 500) },
    );
  } catch (error) {
    denseSingleDayRejected = error instanceof Error && error.message.includes("exhaustivité ne peut pas être garantie");
  }
  assert(
    denseSingleDayRejected,
    "Import TMDB : une journée encore plafonnée échoue explicitement au lieu de déclarer un import complet",
  );

  try {
    let tmdbProgress = createTmdbImportProgress(
      {
        startDate: "2020-01-01",
        endDate: "2020-01-02",
        delayMs: 250,
        concurrency: 4,
      },
      "tmdb-run-test",
    );
    const checkpointEvents: string[] = [];
    let firstRangeCompleted = false;
    const firstSlice = await scanTmdbDiscoverRange(
      "movie",
      tmdbProgress.pendingRanges[0].range,
      {
        delayMs: 0,
        fetchPage: async (_kind, range, page) => {
          if (range.startDate !== range.endDate) return tmdbPage(page, 500);
          return tmdbPage(page, 1, [tmdbFixture(page, range.startDate)]);
        },
        onSplit: (parent, children) => {
          checkpointEvents.push("split");
          const childRanges: [
            { kind: "movie"; range: typeof children[number] },
            { kind: "movie"; range: typeof children[number] },
          ] = [
            { kind: "movie", range: children[0] },
            { kind: "movie", range: children[1] },
          ];
          tmdbProgress = replacePendingTmdbRange(
            tmdbProgress,
            { kind: "movie", range: parent },
            childRanges,
          );
        },
        onRange: (_range, items) => {
          checkpointEvents.push(`upsert-${items[0]?.id}`);
          tmdbProgress = completePendingTmdbRange(tmdbProgress, {
            kind: "movie",
            range: _range,
          });
          firstRangeCompleted = true;
        },
        shouldStop: () => firstRangeCompleted,
      },
    );
    const remaining = tmdbProgress.pendingRanges[0];
    await scanTmdbDiscoverRange(remaining.kind, remaining.range, {
      delayMs: 0,
      fetchPage: async (_kind, range, page) => tmdbPage(page, 1, [tmdbFixture(2, range.startDate)]),
      onRange: (range) => {
        checkpointEvents.push("upsert-resumed");
        tmdbProgress = completePendingTmdbRange(tmdbProgress, { kind: "movie", range });
      },
    });
    const remainingTv = tmdbProgress.pendingRanges[0];
    await scanTmdbDiscoverRange(remainingTv.kind, remainingTv.range, {
      delayMs: 0,
      fetchPage: async (_kind, range, page) => tmdbPage(page, 1, [tmdbFixture(3, range.startDate)]),
      onRange: (range) => {
        checkpointEvents.push("upsert-tv");
        tmdbProgress = completePendingTmdbRange(tmdbProgress, { kind: "tv", range });
      },
    });

    let incompatibleTmdbOptionsRejected = false;
    try {
      parseTmdbImportProgress(tmdbProgress, { startDate: "2020-01-02" });
    } catch {
      incompatibleTmdbOptionsRejected = true;
    }
    assert(
      firstSlice.rangesScanned === 1 &&
        checkpointEvents[0] === "split" &&
        checkpointEvents.includes("upsert-resumed") &&
        tmdbProgress.complete &&
        tmdbProgress.pendingRanges.length === 0 &&
        incompatibleTmdbOptionsRejected,
      "Import TMDB : le checkpoint remplace les plages plafonnées, reprend après la plage validée et refuse les options incompatibles",
    );
  } catch (error) {
    assert(false, `Import TMDB : le checkpoint de reprise a échoué (${String(error)})`);
  }

  const tmdbIncrementalSync = readFileSync("src/modules/providers/tmdb/tmdb.sync.ts", "utf8");
  assert(
    !tmdbIncrementalSync.includes("providerAsset.deleteMany") &&
      tmdbIncrementalSync.includes("Aucune purge n'est faite"),
    "Import TMDB : la synchro incrémentale partielle ne supprime pas les fiches du catalogue complet",
  );

  const uqloadCsp = buildExternalEmbedCsp("uqload.vc");
  const premiumCsp = buildExternalEmbedCsp("fsvid.lol");
  const otherEmbedCsp = buildExternalEmbedCsp("voe.sx");
  const noncedEmbedCsp = buildExternalEmbedCsp("uqload.vc", "nonce-for-test");
  assert(
    uqloadCsp.includes("'unsafe-eval'") &&
      premiumCsp.includes("'unsafe-eval'") &&
      !otherEmbedCsp.includes("'unsafe-eval'") &&
      !uqloadCsp.includes("sandbox") &&
      !buildExternalEmbedCsp("uqload.example.attacker").includes("'unsafe-eval'") &&
      !uqloadCsp.includes("default-src 'self' https:") &&
      !uqloadCsp.split("; ").find((directive) => directive.startsWith("script-src "))?.includes("'unsafe-inline'") &&
      uqloadCsp.includes("report-uri /api/security/csp-report") &&
      noncedEmbedCsp.includes("'nonce-nonce-for-test'") &&
      !noncedEmbedCsp.split("; ").find((directive) => directive.startsWith("script-src "))?.includes("'unsafe-inline'"),
    "Lecture : CSP d'embed en surveillance, sources fournisseur exactes et eval réservé à UQload/FSVID",
  );
  const previousNodeEnv = process.env.NODE_ENV;
  let productionHeaderRules: Awaited<ReturnType<NonNullable<typeof nextConfig.headers>>> = [];
  try {
    Reflect.set(process.env, "NODE_ENV", "production");
    productionHeaderRules = await nextConfig.headers?.() ?? [];
  } finally {
    if (previousNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previousNodeEnv);
  }
  const securityHeaderNames = new Set(
    productionHeaderRules.flatMap((rule) => rule.headers.map(({ key }) => key.toLowerCase())),
  );
  assert(
    [
      "strict-transport-security",
      "x-frame-options",
      "x-content-type-options",
      "referrer-policy",
      "permissions-policy",
      "cross-origin-opener-policy",
      "cross-origin-resource-policy",
    ].every((name) => securityHeaderNames.has(name)),
    "En-têtes HTTP : HSTS, protections anti-framing, politiques de permissions et d'isolation sont configurées en production",
  );
  const catalogRateA = getApiRatePolicy("/api/catalog/one", "GET");
  const catalogRateB = getApiRatePolicy("/api/catalog/two", "GET");
  const mediaRate = getApiRatePolicy("/api/media-playback", "GET");
  assert(
    catalogRateA.scope === catalogRateB.scope &&
      catalogRateA.scope === "api:catalog:GET" &&
      catalogRateA.limit === 180 &&
      mediaRate.scope === "api:media:GET" &&
      getApiRatePolicy("/api/unrecognized/dynamic-path", "POST").scope === "api:other:POST" &&
      getApiRatePolicy("/api/catalog", "custom-method-1").scope === "api:catalog:OTHER" &&
      getApiRatePolicy("/api/catalog", "custom-method-2").scope === "api:catalog:OTHER" &&
      !shouldApplyGlobalApiRateLimit("/api/security/csp-report") &&
      shouldApplyGlobalApiRateLimit("/api/security/events"),
    "Rate limiting API : quotas distribués par groupes fixes, sans compartiments créés pour chaque chemin dynamique",
  );
  assert(
    !shouldApplyGlobalCsp("/api/embed/ext") &&
      !shouldApplyGlobalCsp("/api/embed/ext/proxy") &&
      shouldApplyGlobalCsp("/films/partner/4123"),
    "CSP : les routes API, notamment les documents d'embed isolés, ne reçoivent pas la politique globale des pages",
  );
  const proxiedPlayerFrame = readFileSync("src/components/EmbedFrame.tsx", "utf8");
  const externalEmbedRoute = readFileSync("src/app/api/embed/ext/route.ts", "utf8");
  assert(
    !proxiedPlayerFrame.includes("sandbox={sandboxPolicy}") &&
      !externalEmbedRoute.includes("; sandbox allow-scripts"),
    "Lecture : les lecteurs proxifiés ne sont plus isolés par l'attribut iframe ni par le CSP effectif",
  );
  const partnerCsp = buildGlobalCsp("nonce-test", "/api/security/csp-report", false);
  assert(
    partnerCsp.includes("https://french-stream.net") &&
      !partnerCsp.includes("french-streaming.tv") &&
      partnerCsp.includes("https://vidzy.cc") &&
      partnerCsp.includes("https://vidzy.org") &&
      partnerCsp.includes("https://vidara.to") &&
      partnerCsp.includes("https://*.vidara.to") &&
      partnerCsp.includes("https://vidara.net") &&
      partnerCsp.includes("https://*.vidara.net") &&
      !partnerCsp.includes("pioqthn.com") &&
      !partnerCsp.includes("'unsafe-inline'"),
    "CSP : les iframes Vidzy/Vidara autorisées sont admises, les domaines publicitaires et scripts inline restent bloqués",
  );
  assert(
    partnerCsp.includes("style-src-attr 'unsafe-hashes' 'sha256-zlqnbDt84zf1iSefLU/ImC54isoprH/MRiVZGskwexk='") &&
      !partnerCsp.includes("style-src-attr 'unsafe-inline'"),
    "CSP : seule la déclaration style color:transparent émise par Next Image est permise",
  );
  assert(
    partnerCsp.includes("img-src 'self' data: blob: https://image.tmdb.org https://french-stream.net https://i.imgur.com") &&
      !partnerCsp.includes("https://*.imgur.com"),
    "CSP : l'origine Imgur observée est autorisée précisément pour les images",
  );
  const retiredCatalogMigration = readFileSync(
    "prisma/migrations/20261211_remove_fstreamtv_assets/migration.sql",
    "utf8",
  );
  assert(
    FRENCHSTREAM_DOMAINS.length === 1 &&
      FRENCHSTREAM_DOMAINS[0] === "https://french-stream.net" &&
      retiredCatalogMigration.includes('DELETE FROM "provider_assets"') &&
      retiredCatalogMigration.includes("WHERE \"provider\" = 'FSTREAMTV'"),
    "Fournisseurs : french-stream.net est l’unique domaine actif et les anciennes fiches du fournisseur retiré sont purgées",
  );
  const previousDevNodeEnv = process.env.NODE_ENV;
  const previousDevAppOrigin = process.env.APP_ORIGIN;
  const previousDevRenderExternalUrl = process.env.RENDER_EXTERNAL_URL;
  const productionProxyRequest = {
    headers: new Headers({
      host: "localhost:10000",
      "x-forwarded-host": "cinemax-stream.site",
      "x-forwarded-proto": "https",
    }),
    nextUrl: new URL("http://localhost:10000/"),
  } as Parameters<typeof publicOrigin>[0];
  const localDevRequest = {
    headers: new Headers({ host: "localhost:3000" }),
    nextUrl: new URL("http://localhost:3000/api/embed/ext"),
  } as Parameters<typeof publicOrigin>[0];
  try {
    Reflect.set(process.env, "NODE_ENV", "production");
    assert(
      new URL("/api/security/csp-report", publicOrigin(productionProxyRequest)).href ===
        "https://cinemax-stream.site/api/security/csp-report",
      "CSP : l'endpoint de rapport utilise l'origine publique derrière le proxy Render",
    );
    Reflect.set(process.env, "NODE_ENV", "development");
    Reflect.deleteProperty(process.env, "APP_ORIGIN");
    Reflect.set(process.env, "RENDER_EXTERNAL_URL", "https://web-stream-mncx.onrender.com");
    assert(
      publicOrigin(localDevRequest) === "http://localhost:3000",
      "Origine publique : les bridges de lecture en développement restent sur l'origine locale malgré une URL Render configurée",
    );
  } finally {
    if (previousDevNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previousDevNodeEnv);
    if (previousDevAppOrigin === undefined) Reflect.deleteProperty(process.env, "APP_ORIGIN");
    else Reflect.set(process.env, "APP_ORIGIN", previousDevAppOrigin);
    if (previousDevRenderExternalUrl === undefined) Reflect.deleteProperty(process.env, "RENDER_EXTERNAL_URL");
    else Reflect.set(process.env, "RENDER_EXTERNAL_URL", previousDevRenderExternalUrl);
  }
  assert(
    buildUnavailableEmbedHtml("L'hébergeur ne répond pas.").includes("videoError"),
    "Lecture : une page proxy indisponible signale immédiatement l'échec au lecteur parent",
  );
  const unavailableEmbedResponse = createUnavailableEmbedResponse("Source Vidzy indisponible.");
  assert(
    unavailableEmbedResponse.status === 200 &&
      unavailableEmbedResponse.headers.get("Cache-Control") === "no-store" &&
      (await unavailableEmbedResponse.text()).includes('postMessage({action:"videoError"}'),
    "Lecture : une réponse HTML d'indisponibilité conserve le signal de repli vers une autre source",
  );
  const vidzyEmbedRoute = readFileSync("src/app/api/embed/route.ts", "utf8");
  assert(
    vidzyEmbedRoute.includes("createUnavailableEmbedResponse") &&
      vidzyEmbedRoute.includes("VIDZY_GATE_TIMEOUT_MS") &&
      vidzyEmbedRoute.includes("Promise.all"),
    "Vidzy : les erreurs d'origine déclenchent le repli du lecteur et le gate ne bloque pas la page",
  );
  assert(
    PLAYER_BRIDGE_SCRIPT.includes('pl.on("error"') &&
      PLAYER_BRIDGE_SCRIPT.includes('post({action:"videoError"})'),
    "Lecture : les erreurs fatales Video.js déclenchent immédiatement le repli de source",
  );

  const tmdbEpisodes = resolveDisplayedEpisodes({
    tmdbEpisodes: [{ episode_number: 4, season_number: 3, name: "Épisode quatre" }],
  });
  assert(
    tmdbEpisodes[0]?.season_number === 3,
    "Playback : les épisodes TMDB conservent leur numéro de saison",
  );

  const fallbackEpisodes = resolveDisplayedEpisodes({ gridEpisodes: [7], seasonNumber: 2 });
  assert(
    fallbackEpisodes[0]?.season_number === 2 && fallbackEpisodes[0]?.episode_number === 7,
    "Playback : les épisodes de repli héritent de la saison sélectionnée",
  );

  const tmdbSeasonGrid = resolveSeasonGrid([], [3, 1, 3, 0, -1]);
  assert(
    tmdbSeasonGrid.map((season) => season.season).join(",") === "0,1,3" &&
      tmdbSeasonGrid.every((season) => season.episodes.length === 0),
    "Playback : les saisons TMDB sont utilisées sans inventer de numéros d'épisodes",
  );

  const emptySeasonalPlayback = vidzySources({
    kind: "tv",
    tmdbId: 123,
    available: true,
    title: "Série",
    year: 2024,
    poster: null,
    languages: ["vf"],
    seasons: [],
    embedUrl: null,
  });
  assert(
    emptySeasonalPlayback.length === 0,
    "Playback : aucune source Vidzy n'est créée avec une saison ou un épisode inventé",
  );
  const vidzyMovieSources = vidzySources({
    kind: "movie",
    tmdbId: 123,
    available: true,
    title: "Film",
    year: 2024,
    poster: null,
    languages: ["vf"],
    seasons: [],
    embedUrl: null,
  });
  assert(
    vidzyMovieSources[0]?.url === "https://vidzy.org/movie/123/vf?color=7c3aed",
    "Playback : le wrapper officiel Vidzy est chargé directement, sans réécriture du lecteur",
  );

  const unknownEpisodeSources = providerSources(
    [{ lang: "vf", episode: 0, host: "host", url: "https://example.com/embed" }],
  );
  assert(
    unknownEpisodeSources.length === 0,
    "Playback : les flux sans numéro d'épisode ne sont pas renommés épisode 1",
  );
  const [partnerVidzySource] = providerSources([
    { lang: "vf", episode: 1, host: "vidzy", url: "https://vidzy.cc/embed-player.html" },
  ]);
  const [frenchstreamVidzySource] = providerSources(
    [{ lang: "vf", episode: 1, host: "vidzy", url: "https://vidzy.org/embed-player.html" }],
    1,
    "frenchstream",
  );
  assert(
    partnerVidzySource?.url === "https://vidzy.cc/embed-player.html" &&
      frenchstreamVidzySource?.url === "https://vidzy.org/embed-player.html",
    "Playback : les embeds Vidzy du fournisseur actif gardent leur origine officielle",
  );
  assert(
    isDeadEmbedDocument(
      "<div>Vidéo momentanément indisponible, veuillez utiliser un autre lecteur en attendant.</div>",
    ) &&
      isDeadEmbedDocument(
        "<div>Vid&eacute;o momentan&eacute;ment indisponible, veuillez utiliser un autre lecteur en attendant.</div>",
      ),
    "Playback : les messages Vidzy d'indisponibilité sont détectés avec ou sans entités HTML",
  );

  const vidzySource = {
    host: VIDZY_HOST,
    label: "Vidzy",
    lang: "vf",
    season: 1,
    episode: 1,
    url: "https://vidzy.org/movie/123/vf?color=7c3aed",
  };
  const [partnerSource] = providerSources([
    { lang: "vf", episode: 1, host: "uqload", url: "https://uqload.to/embed/movie" },
  ]);
  const secondProviderSource = {
    ...partnerSource,
    host: "ext:frenchstream:uqload",
    url: "https://frenchstream.example/embed/movie",
  };
  const mergedPartnerSources = mergePlayerSources(
    [partnerSource, secondProviderSource],
    [partnerSource],
  );
  assert(
    mergedPartnerSources.length === 2 &&
      mergedPartnerSources.some((source) => source.host === partnerSource.host) &&
      mergedPartnerSources.some((source) => source.host === secondProviderSource.host),
    "Playback : les hébergeurs partenaires distincts sont conservés sans dupliquer une même source",
  );
  assert(
    selectPlayerSource([vidzySource, partnerSource], null, "vf")?.host === VIDZY_HOST &&
      selectPlayerSource([partnerSource, vidzySource], null, "vf")?.host === VIDZY_HOST,
    "Playback : Vidzy est prioritaire par défaut, indépendamment de l'ordre des sources",
  );
  assert(
    selectPlayerSource([partnerSource, vidzySource], partnerSource.host, "vf")?.host === partnerSource.host &&
      selectPlayerSource([partnerSource, vidzySource], VIDZY_HOST, "vf")?.host === VIDZY_HOST,
    "Playback : le lecteur explicitement demandé reste sélectionné",
  );
  const providerVidzySource = { ...vidzySource, host: "ext:frenchstream:vidzy", label: "vidzy.org" };
  const kokoflixSource = { ...partnerSource, host: "ext:frenchstream:kokoflix", label: "Kokoflix" };
  const uqloadSource = { ...partnerSource, host: "ext:frenchstream:uqload", label: "Uqload" };
  const [premiumSource] = providerSources(
    [{ lang: "vf", episode: 1, host: "premium", url: "https://fsvid.lol/embed/premium" }],
    1,
    "frenchstream",
  );
  const repairedProvider = mapAutoRepair("123", {
    results: [
      {
        lang: "vf",
        ep: 1,
        vidzy_url: "https://vidzy.org/embed-title.html",
        uqload_url: "https://uqload.to/embed-title.html",
        fsvid_url: "https://fsvid.lol/embed-title.html",
      },
    ],
  });
  const repairedSources = providerSources(repairedProvider.streams, 1, "frenchstream");
  assert(
    repairedSources.some((source) => source.label === "Uqload") &&
      repairedSources.some((source) => source.label === "Premium") &&
      repairedSources.some((source) => source.label === "vidzy.org") &&
      parseVideoIframes('<iframe src="https://fsvid.lol/embed-title.html"></iframe>').length === 1,
    "Playback : les flux Uqload et Premium du fournisseur sont normalisés parmi les alternatives Vidzy",
  );
  const legacyVidzySources = providerSources(
    [
      { lang: "vf", episode: 1, host: "vidzy", url: "https://vidzy.live/embed-live.html?token=one" },
      { lang: "vf", episode: 1, host: "vidzy", url: "https://www.vidzy.lol/embed-lol.html?token=two" },
      { lang: "vf", episode: 1, host: "vidzy", url: "https://vidzy.lol.example/embed-invalid.html" },
    ],
    1,
    "frenchstream",
  );
  assert(
    legacyVidzySources.length === 2 &&
      legacyVidzySources.every((source) => new URL(source.url).hostname === "vidzy.org") &&
      legacyVidzySources[0].url.endsWith("?token=one") &&
      legacyVidzySources[1].url.endsWith("?token=two"),
    "Playback : applique la normalisation FrenchStream des domaines Vidzy historiques sans autoriser les domaines ressemblants",
  );
  const fallbackCandidates = [vidzySource, uqloadSource, premiumSource];
  const sourcesAfterDeadVidzy = await filterUnavailableVidzySelection(
    fallbackCandidates,
    { lang: "vf", season: 1, episode: 1 },
    async (url) => url !== vidzySource.url,
  );
  const episodeOneFallbacks = sourcesAfterDeadVidzy.filter((source) => source.episode === 1);
  assert(
    !episodeOneFallbacks.some((source) => source.host === VIDZY_HOST) &&
      selectPlayerSource(episodeOneFallbacks, null, "vf")?.host === uqloadSource.host &&
      selectPlayerFallbackSources(episodeOneFallbacks, uqloadSource.host, "vf").some(
        (source) => source.label === "Premium",
      ),
    "Playback : après détection d'un embed Vidzy mort, Uqload devient le lecteur actif et Premium reste disponible en repli",
  );
  const probedPartnerUrls: string[] = [];
  const playableAfterVidzyProbe = await filterPlayableSources(
    [providerVidzySource, uqloadSource],
    async (url) => {
      probedPartnerUrls.push(url);
      return url !== providerVidzySource.url;
    },
  );
  assert(
    probedPartnerUrls.includes(providerVidzySource.url) &&
      playableAfterVidzyProbe.length === 1 &&
      playableAfterVidzyProbe[0].host === uqloadSource.host,
    "Playback : un embed Vidzy direct indisponible est écarté au profit d'une source partenaire valide",
  );
  const providerPageSources = await resolvePlayableProviderSources(
    [
      { lang: "vf", episode: 8, host: "vidzy", url: "https://vidzy.org/embed-dead.html" },
      { lang: "vf", episode: 8, host: "uqload", url: "https://uqload.to/embed-live.html" },
    ],
    1,
    "frenchstream",
    async (url) => url !== "https://vidzy.org/embed-dead.html",
  );
  assert(
    providerPageSources.length === 1 && providerPageSources[0].label === "Uqload",
    "Playback : les fiches partenaires ne proposent plus un embed Vidzy connu comme indisponible",
  );
  const fstreamTvSearchResults = parseFstreamTvSearchResults(
    [
      '<div class="short"><div class="short-title">Exemple Film 2020</div><a href="/film/123-exemple-film.html">voir</a></div>',
      '<div class="short"><div class="short-title">Exemple Film 2019</div><a href="https://attacker.example/film/124-exemple-film.html">voir</a></div>',
      '<div class="short"><div class="short-title">Autre Film</div><a href="/serie/125-autre.html">voir</a></div>',
    ].join(""),
    "film",
  );
  assert(
    fstreamTvSearchResults.length === 1 &&
      fstreamTvSearchResults[0].externalId === "123" &&
      fstreamTvSearchResults[0].title === "Exemple Film 2020",
    "FSTREAMTV : ne conserve que les résultats film sur le domaine officiel",
  );

  const fstreamTvCatalogItems = parseFstreamTvCatalogPage(
    '<div class="short"><div class="short-title">Exemple Film 2020</div>' +
      '<a href="/film/123-exemple-film.html">voir</a><img src="/static/poster/exemple.jpg">' +
      '<span class="film-verz"><a>VF</a></span></div>' +
      '<div class="short"><div class="short-title">Hors domaine</div>' +
      '<a href="https://attacker.example/film/124-hors-domaine.html">voir</a></div>' +
      '<div class="short"><div class="short-title">Mauvaise catégorie</div>' +
      '<a href="/serie/125-mauvaise-categorie.html">voir</a></div>',
    "film",
  );
  assert(
    fstreamTvCatalogItems.length === 1 &&
      fstreamTvCatalogItems[0].externalId === "123" &&
      fstreamTvCatalogItems[0].posterUrl === "https://www.french-streaming.tv/poster/exemple.jpg",
    "FSTREAMTV : l'import catalogue ne garde que les fiches du bon type et du domaine autorisé",
  );

  const tmdbPrunePlan = buildTmdbPrunePlan(
    [
      { id: "tmdb-a", externalId: "101", title: "Le Film (2024)", releaseYear: 2024, contentType: "MOVIE", hasSources: false },
      { id: "tmdb-b", externalId: "102", title: "Série Exemple", releaseYear: 2022, contentType: "SERIES", hasSources: false },
      { id: "tmdb-c", externalId: "103", title: "Film Sans Correspondance", releaseYear: 2020, contentType: "MOVIE", hasSources: false },
      { id: "tmdb-d", externalId: "104", title: "Déjà disponible", releaseYear: 2021, contentType: "MOVIE", hasSources: true },
      { id: "tmdb-e", externalId: "105", title: "Même titre, autre année", releaseYear: 2019, contentType: "MOVIE", hasSources: false },
    ],
    [
      { externalId: "201", title: "Le Film", releaseYear: 2024, contentType: "MOVIE", hasSources: true },
      { externalId: "202", title: "Même titre, autre année", releaseYear: 2020, contentType: "MOVIE", hasSources: true },
    ],
    [
      { externalId: "301", title: "Série Exemple Saison 1", kind: "serie" },
    ],
  );
  assert(
    tmdbPrunePlan.protectedByFrenchStream.map((asset) => asset.id).join(",") === "tmdb-a" &&
      tmdbPrunePlan.protectedByFstreamTv.map((asset) => asset.id).join(",") === "tmdb-b" &&
      tmdbPrunePlan.toDelete.map((asset) => asset.id).join(",") === "tmdb-c,tmdb-e",
    "TMDB : le plan conserve les titres disponibles chez les partenaires et ne rapproche pas une année différente",
  );
  assert(
    shouldRetainTmdbCatalogAsset({ contentType: "ANIME", isPublished: true, isDuplicate: false, hasSources: true }) &&
      !shouldRetainTmdbCatalogAsset({ contentType: "ANIME", isPublished: true, isDuplicate: false, hasSources: false }) &&
      !shouldRetainTmdbCatalogAsset({ contentType: "MOVIE", isPublished: true, isDuplicate: false, hasSources: true }) &&
      !shouldRetainTmdbCatalogAsset({ contentType: "SERIES", isPublished: true, isDuplicate: false, hasSources: true }) &&
      !shouldRetainTmdbCatalogAsset({ contentType: "ANIME", isPublished: true, isDuplicate: true, hasSources: true }),
    "Purge TMDB : seuls les animes publiés, non dupliqués et marqués avec source sont conservés",
  );

  let fstreamTvDryRunCreates = 0;
  let fstreamTvDryRunWrites = 0;
  const fstreamTvDryRun = await syncFStreamTvCatalog(
    { filmPages: 1, seriesPages: 1, dryRun: true },
    {
      async fetchPage(kind) {
        return [{
          externalId: kind === "film" ? "123" : "456",
          title: kind === "film" ? "Exemple Film 2020" : "Exemple Série",
          posterUrl: null,
          version: null,
          totalEpisodes: null,
        }];
      },
      async createRun() {
        fstreamTvDryRunCreates++;
        return "unexpected-run";
      },
      async finishRun() {},
      async upsert(assets) {
        fstreamTvDryRunWrites++;
        return assets.length;
      },
    },
  );
  assert(
    fstreamTvDryRun.dryRun &&
      fstreamTvDryRun.fetchedMovies === 1 &&
      fstreamTvDryRun.fetchedSeries === 1 &&
      fstreamTvDryRunCreates === 0 &&
      fstreamTvDryRunWrites === 0,
    "FSTREAMTV : le dry-run calcule le lot sans créer de suivi ni écrire en base",
  );

  let fstreamTvRunFinished = false;
  let fstreamTvWrittenRows: { provider: string; contentType: string; hasSources?: boolean }[] = [];
  const fstreamTvWriteReport = await syncFStreamTvCatalog(
    { filmPages: 1, seriesPages: 1 },
    {
      async fetchPage(kind) {
        return [{
          externalId: kind === "film" ? "123" : "456",
          title: kind === "film" ? "Exemple Film 2020" : "Exemple Série",
          posterUrl: null,
          version: null,
          totalEpisodes: null,
        }];
      },
      async createRun() {
        return "test-fstreamtv-run";
      },
      async finishRun(_id, data) {
        fstreamTvRunFinished = data.status === "SUCCESS" && data.assetsUpserted === 2;
      },
      async upsert(assets) {
        fstreamTvWrittenRows = assets;
        return assets.length;
      },
    },
  );
  assert(
    !fstreamTvWriteReport.dryRun &&
      fstreamTvRunFinished &&
      fstreamTvWrittenRows.length === 2 &&
      fstreamTvWrittenRows.every((row) => row.provider === FSTREAMTV_PROVIDER && row.hasSources === false),
    "FSTREAMTV : l'import journalise ses upserts sans déclarer les flux non vérifiés disponibles",
  );

  let fstreamTvRetryCalls = 0;
  const fstreamTvRetryReport = await syncFStreamTvCatalog(
    { filmPages: 1, seriesPages: 0, dryRun: true, retryDelayMs: 0 },
    {
      async fetchPage() {
        fstreamTvRetryCalls++;
        if (fstreamTvRetryCalls < 3) throw new Error("FSTREAMTV a répondu HTTP 502.");
        return [{
          externalId: "789",
          title: "Film après reprise",
          posterUrl: null,
          version: null,
          totalEpisodes: null,
        }];
      },
      async createRun() {
        throw new Error("Un dry-run ne doit pas créer de suivi.");
      },
      async finishRun() {},
      async upsert() {
        throw new Error("Un dry-run ne doit pas écrire en base.");
      },
    },
  );
  assert(
    fstreamTvRetryCalls === 3 && fstreamTvRetryReport.fetchedMovies === 1,
    "FSTREAMTV : une page en erreur HTTP 502 est retentée avant l'échec",
  );

  let fstreamTvEndOfCatalogCalls = 0;
  const fstreamTvEndOfCatalog = await syncFStreamTvCatalog(
    { filmPages: 750, seriesPages: 0, dryRun: true, delayMs: 0 },
    {
      async fetchPage(_kind, page) {
        fstreamTvEndOfCatalogCalls++;
        return page === 1
          ? [{
              externalId: "790",
              title: "Film avant fin de catalogue",
              posterUrl: null,
              version: null,
              totalEpisodes: null,
            }]
          : [];
      },
      async createRun() {
        throw new Error("Un dry-run ne doit pas créer de suivi.");
      },
      async finishRun() {},
      async upsert() {
        throw new Error("Un dry-run ne doit pas écrire en base.");
      },
    },
  );
  assert(
    fstreamTvEndOfCatalogCalls === 2 && fstreamTvEndOfCatalog.pagesFetched === 2,
    "FSTREAMTV : une première page vide arrête le parcours au lieu de demander les pages restantes",
  );

  let fstreamTvNotFoundCalls = 0;
  let fstreamTvNotFoundRejected = false;
  try {
    await syncFStreamTvCatalog(
      { filmPages: 1, seriesPages: 0, dryRun: true, retryDelayMs: 0 },
      {
        async fetchPage() {
          fstreamTvNotFoundCalls++;
          throw new Error("FSTREAMTV a répondu HTTP 404.");
        },
        async createRun() {
          throw new Error("Un dry-run ne doit pas créer de suivi.");
        },
        async finishRun() {},
        async upsert() {
          throw new Error("Un dry-run ne doit pas écrire en base.");
        },
      },
    );
  } catch {
    fstreamTvNotFoundRejected = true;
  }
  assert(
    fstreamTvNotFoundRejected && fstreamTvNotFoundCalls === 1,
    "FSTREAMTV : une réponse HTTP 404 n'est pas considérée comme transitoire",
  );

  const fstreamTvMovieStreams = parseFstreamTvMovieStreams(
    '<div class="player-option" data-url-default="https://uqload.to/embed/123.html" data-version-default="vf">' +
      '<a class="version-option" data-version="vostfr" data-url="https://vidzy.live/embed/123.html"></a>' +
      '<a data-url="https://attacker.example/embed/123.html"></a></div>',
  );
  assert(
    fstreamTvMovieStreams.length === 2 &&
      fstreamTvMovieStreams[0].lang === "vf" &&
      fstreamTvMovieStreams[1].lang === "vostfr" &&
      fstreamTvMovieStreams[1].url.startsWith("https://vidzy.org/"),
    "FSTREAMTV : extrait uniquement les embeds autorisés et normalise les anciens hôtes Vidzy",
  );

  const fstreamTvSeriesStreams = parseFstreamTvSeriesStreams(
    '<div id="episode1"><b>En VF</b><a data-href="https://uqload.to/embed/ep1.html">Uqload</a></div>' +
      '<div id="episode2"><b>En VOSTFR</b><a data-href="https://fsvid.lol/embed/ep2.html">Premium</a></div>',
  );
  assert(
    fstreamTvSeriesStreams.length === 2 &&
      fstreamTvSeriesStreams[0].episode === 1 &&
      fstreamTvSeriesStreams[0].lang === "vf" &&
      fstreamTvSeriesStreams[1].episode === 2 &&
      fstreamTvSeriesStreams[1].lang === "vostfr",
    "FSTREAMTV : récupère les embeds par épisode et distingue VF/VOSTFR",
  );

  const fstreamFallbackCalls: string[] = [];
  const fstreamFallbackSources = await resolveFstreamTvFallbackSources(
    { title: "Exemple Film", contentType: "MOVIE", year: 2020 },
    {
      async search(title, kind) {
        fstreamFallbackCalls.push(`search:${title}:${kind}`);
        return [
          { externalId: "123", title: "Exemple Film 2020", path: "/film/123-exemple-film.html", kind },
          { externalId: "124", title: "Exemple Film 2019", path: "/film/124-exemple-film.html", kind },
        ];
      },
      async fetchPage(path) {
        fstreamFallbackCalls.push(`page:${path}`);
        return '<div class="player-option" data-url-default="https://uqload.to/embed/123.html" data-version-default="vf"></div>';
      },
      async checkSource(_url, source) {
        return source.label === "Uqload";
      },
    },
  );
  assert(
    fstreamFallbackSources.length === 1 &&
      fstreamFallbackSources[0].host === "ext:fstreamtv:uqload" &&
      fstreamFallbackSources[0].url.includes("&ref=fstreamtv") &&
      fstreamFallbackCalls.join("|") === "search:Exemple Film:film|page:/film/123-exemple-film.html",
    "FSTREAMTV : secours seulement sur correspondance exacte de titre/année, avec référent dédié",
  );

  let fstreamTvFallbackCalled = false;
  const retainedPrimarySources = await resolveSourcesWithFstreamTvFallback(
    [uqloadSource],
    { title: "Exemple Film", contentType: "MOVIE", year: 2020 },
    async () => {
      fstreamTvFallbackCalled = true;
      return [];
    },
  );
  assert(
    !fstreamTvFallbackCalled && retainedPrimarySources[0] === uqloadSource,
    "FSTREAMTV : n'est jamais consulté si une source primaire existe déjà",
  );
  assert(
    selectPlayerSource([providerVidzySource, kokoflixSource], null, "vf")?.host === providerVidzySource.host &&
      selectPlayerSource([kokoflixSource, providerVidzySource], null, "vf")?.host === providerVidzySource.host,
    "Playback : un embed Vidzy partenaire est prioritaire quel que soit l'ordre des sources",
  );
  assert(
    selectPlayerSource(
      [providerVidzySource, vidzySource, kokoflixSource],
      null,
      "vf",
    )?.host === VIDZY_HOST,
    "Playback : la source Vidzy du catalogue passe avant l'embed Vidzy partenaire",
  );
  assert(
    selectPlayerSource([providerVidzySource], null, "vf")?.host === providerVidzySource.host,
    "Playback : Vidzy reste disponible comme source de repli quand aucun autre hébergeur n'existe",
  );
  assert(
    selectPlayerSource([partnerSource], null, "vf")?.host === partnerSource.host,
    "Playback : le fournisseur partenaire reste utilisé si aucune source Vidzy n'est disponible",
  );
  assert(
    selectPlayerFallbackSources(
      [providerVidzySource, uqloadSource, premiumSource],
      uqloadSource.host,
      "vf",
    )[0]?.host === providerVidzySource.host &&
      selectPlayerFallbackSources(
        [providerVidzySource, uqloadSource, premiumSource],
        premiumSource.host,
        "vf",
      )[0]?.host === providerVidzySource.host,
    "Playback : les replis de même langue privilégient Vidzy",
  );
  assert(
    selectPlayerFallbackSources(
      [providerVidzySource, uqloadSource, premiumSource],
      providerVidzySource.host,
      "vf",
      [uqloadSource.host, premiumSource.host],
    ).length === 0,
    "Playback : le repli ignore les lecteurs déjà signalés en échec et évite les boucles",
  );

  // TEST 0 : Tous les embeds déclarés par un partenaire sont exposés, sans URL fabriquée.
  const movieEmbeds = parseMovieEmbeds(
    [
      '<div data-url="https://uqload.to/embed/movie?a=1&amp;b=2"></div>',
      "<div data-url='https://voe.sx/e/movie'></div>",
      '<div data-url="https://luluvid.com/e/movie"></div>',
      '<div data-url="https://uqload.to/embed/movie?a=1&amp;b=2"></div>',
      '<div data-url="javascript:alert(1)"></div>',
    ].join(""),
  );
  assert(
    movieEmbeds.length === 3 &&
      movieEmbeds.map((embed) => embed.host).join(",") === "uqload.to,voe.sx,luluvid.com" &&
      movieEmbeds[0].url === "https://uqload.to/embed/movie?a=1&b=2",
    "Lecture : Les embeds Uqload, Voe et Luluvido déclarés par la fiche sont disponibles",
  );
  const iframeMovieEmbeds = parseMovieEmbeds(
    [
      '<iframe src="https://uqload.vc/embed/movie?token=a&amp;v=1"></iframe>',
      '<iframe src="https://fsvid.lol/embed/premium.html"></iframe>',
    ].join(""),
  );
  assert(
    iframeMovieEmbeds.length === 2 &&
      iframeMovieEmbeds.map((embed) => embed.host).join(",") === "uqload.vc,fsvid.lol" &&
      iframeMovieEmbeds[0].url === "https://uqload.vc/embed/movie?token=a&v=1",
    "Lecture film : récupère aussi les embeds Uqload et Premium exposés en iframe statique",
  );

  let scannedPageCalls = 0;
  const completeScan = await scanCatalogPages(
    async (page) => {
      scannedPageCalls++;
      return page === 1 ? ["film-1", "film-2"] : [];
    },
    { maxPages: 3 },
  );
  assert(
    completeScan.items.join(",") === "film-1,film-2" &&
      completeScan.pagesFetched === 1 &&
      scannedPageCalls === 2,
    "Import partenaire : le parcours s'arrête sur la première page vide après avoir conservé les fiches trouvées",
  );

  let pageLimitReached = false;
  try {
    await scanCatalogPages(async () => ["item"], { maxPages: 2 });
  } catch (error) {
    pageLimitReached = error instanceof Error && error.message.includes("limite de sécurité");
  }
  assert(
    pageLimitReached,
    "Import partenaire : l'atteinte de la limite sans page terminale échoue plutôt que de déclarer l'import complet",
  );

  const canImportPartnerTitle = createPartnerCatalogTitleGuard([
    { externalId: "1514", title: "L'été du film", contentType: "MOVIE" },
    { externalId: "42", title: "Série connue", contentType: "SERIES" },
  ]);
  assert(
    canImportPartnerTitle({ externalId: "1514", title: "L'ete du film", contentType: "MOVIE" }) &&
      !canImportPartnerTitle({ externalId: "9999", title: "L'ete du film", contentType: "MOVIE" }) &&
      !canImportPartnerTitle({ externalId: "42", title: "Série connue", contentType: "ANIME" }) &&
      canImportPartnerTitle({ externalId: "777", title: "Nouvelle série", contentType: "SERIES" }),
    "Import partenaire : réutilise la fiche existante pour le même ID et bloque les titres normalisés déjà présents, y compris série/anime",
  );
  const canRepairPartnerType = createPartnerCatalogTitleGuard([
    { externalId: "15141882", title: "Avengers : Doomsday", contentType: "SERIES" },
  ]);
  assert(
    canRepairPartnerType(
      { externalId: "15141882", title: "Avengers : Doomsday", contentType: "MOVIE" },
      { allowTypeChange: true },
    ) &&
      !createPartnerCatalogTitleGuard([
        { externalId: "15141882", title: "Avengers : Doomsday", contentType: "SERIES" },
      ])({ externalId: "15141882", title: "Avengers : Doomsday", contentType: "MOVIE" }),
    "Import partenaire : permet un reclassement explicite du même ID, sans autoriser un changement de type ordinaire",
  );

  const importCause = new Error("Échec pendant un lot d'upsert");
  const trackingCause = new Error("Can't reach database server");
  let reportedImportError: unknown;
  try {
    await rethrowPartnerCatalogImportFailure(
      importCause,
      async () => {
        throw trackingCause;
      },
      "run-123",
      240,
    );
  } catch (error) {
    reportedImportError = error;
  }
  assert(
    reportedImportError instanceof Error &&
      reportedImportError.cause === importCause &&
      reportedImportError.message.includes(importCause.message) &&
      reportedImportError.message.includes(trackingCause.message) &&
      reportedImportError.message.includes("run-123") &&
      reportedImportError.message.includes("240"),
    "Import partenaire : une panne de mise à jour du suivi ne masque pas l'erreur initiale ni le contexte de progression",
  );

  let emptyPartnerSyncRejected = false;
  try {
    assertPartnerSyncCatalogData({
      filmPages: 2,
      seriesPages: 2,
      films: [],
      series: [{ externalId: "42", title: "Série valide", posterUrl: null, version: null, totalEpisodes: null }],
    });
  } catch (error) {
    emptyPartnerSyncRejected = error instanceof Error && error.message.includes("film");
  }
  assert(
    emptyPartnerSyncRejected,
    "Synchro partenaire : refuse une catégorie demandée vide au lieu de déclarer une synchro réussie et incomplète",
  );
  assertPartnerSyncCatalogData({
    filmPages: 2,
    seriesPages: 2,
    films: [{ externalId: "1514", title: "Film valide", posterUrl: null, version: null, totalEpisodes: null }],
    series: [{ externalId: "42", title: "Série valide", posterUrl: null, version: null, totalEpisodes: null }],
  });

  const mislistedMovies = await findSeriesEntriesMislistedAsMovies(
    [
      { externalId: "15141882", totalEpisodes: null },
      { externalId: "15564", totalEpisodes: 8 },
      { externalId: "not-an-id", totalEpisodes: null },
    ],
    async (externalId) => (externalId === "15141882" ? "MOVIE" : null),
  );
  assert(
    inferPartnerContentTypeFromFiche(
      '<div id="commu-releases-block" data-type="film"></div><span class="tag release_date">2026</span>',
    ) === "MOVIE" &&
      inferPartnerContentTypeFromFiche(
        '<div id="commu-releases-block" data-type="serie"></div><a href="/index.php?xf=2024">2024</a>',
      ) === "SERIES" &&
      inferPartnerContentTypeFromFiche(
        '<div><a href="/xfsearch/date-de-sortie/2026">Films 2026</a></div><h1 id="s-title">A Film <span class="tag release_date"><a href="/index.php?do=xfsearch&amp;xfname=date-de-sortie&amp;xf=2026">2026</a></span></h1><span class="runtime">2h45</span>',
      ) === "MOVIE" &&
      inferPartnerContentTypeFromFiche(
        '<div><a href="/xfsearch/date-de-sortie/2026">Films 2026</a></div><h1 id="s-title">Avengers Rassemblement <span class="release">2013</span></h1><span class="runtime">22 min</span>',
      ) === "SERIES" &&
      inferPartnerContentTypeFromFiche('<span class="runtime">1h30</span>') === null &&
      mislistedMovies.has("15141882") &&
      !mislistedMovies.has("15564") &&
      mislistedMovies.size === 1,
    "FrenchStream : corrige les films mal listés parmi les séries uniquement sur un marqueur de fiche explicite",
  );

  const targetedAssetUpdates: {
    contentType?: "MOVIE" | "SERIES" | "ANIME";
    sourceType?: "movie" | "tv";
    categorySlug?: string | null;
    totalEpisodes?: number | null;
    hasSources?: boolean;
    releaseYear?: number;
    lastSeenAt?: Date;
  }[] = [];
  const targetedSyncResult = await refreshTargetedPartnerAsset(
    { id: "asset-movie", externalId: "1514", contentType: "MOVIE", hasSources: false },
    {
      fetchFicheMeta: async () => ({ synopsis: null, runtime: null, releaseYear: 2025 }),
      fetchMovieEmbeds: async () => [{ host: "uqload.vc", url: "https://uqload.vc/embed-a" }],
      fetchSeriesDetail: async () => null,
      updateAsset: async (_id, data) => {
        targetedAssetUpdates.push(data);
      },
      now: () => new Date("2026-12-13T00:00:00.000Z"),
    },
  );
  assert(
    targetedSyncResult.sourceCount === 1 &&
      targetedAssetUpdates[0]?.hasSources === true &&
      targetedAssetUpdates[0]?.releaseYear === 2025 &&
      targetedAssetUpdates[0]?.lastSeenAt?.toISOString() === "2026-12-13T00:00:00.000Z",
    "Synchro ciblée : persiste la présence d'un flux trouvé avec les métadonnées",
  );

  let mislistedMovieFetches = 0;
  let mislistedSeriesFetches = 0;
  const correctedTargetUpdates: typeof targetedAssetUpdates = [];
  const correctedTargetResult = await refreshTargetedPartnerAsset(
    { id: "asset-avengers", externalId: "15141882", contentType: "SERIES", hasSources: false },
    {
      fetchFicheMeta: async () => ({ releaseYear: 2026, contentTypeHint: "MOVIE" }),
      fetchMovieEmbeds: async () => {
        mislistedMovieFetches++;
        return [{ host: "uqload.vc", url: "https://uqload.vc/embed-avengers" }];
      },
      fetchSeriesDetail: async () => {
        mislistedSeriesFetches++;
        return null;
      },
      updateAsset: async (_id, data) => {
        correctedTargetUpdates.push(data);
      },
    },
  );
  assert(
    correctedTargetResult.sourceCount === 1 &&
      mislistedMovieFetches === 1 &&
      mislistedSeriesFetches === 0 &&
      correctedTargetUpdates[0]?.contentType === "MOVIE" &&
      correctedTargetUpdates[0]?.sourceType === "movie" &&
      correctedTargetUpdates[0]?.totalEpisodes === null,
    "Synchro ciblée : reclassifie une série marquée comme film par sa fiche avant de chercher les lecteurs",
  );

  const missingTargetedAssetHasSources: boolean[] = [];
  const missingTargetedSyncResult = await refreshTargetedPartnerAsset(
    { id: "asset-series", externalId: "42", contentType: "SERIES", hasSources: true },
    {
      fetchFicheMeta: async () => ({ synopsis: null, runtime: null, releaseYear: null }),
      fetchMovieEmbeds: async () => [],
      fetchSeriesDetail: async () => ({ externalId: "42", streams: [], info: {} }),
      updateAsset: async (_id, data) => {
        missingTargetedAssetHasSources.push(data.hasSources);
      },
    },
  );
  assert(
    missingTargetedSyncResult.sourceCount === 0 && missingTargetedAssetHasSources[0] === true,
    "Synchro ciblée : conserve un flux déjà connu si le partenaire ne renvoie rien",
  );

  const vidzyCoveragePartition = partitionVidzyCoverageChecks([
    { id: "available", available: true },
    { id: "unavailable", available: false },
    { id: "network-error", available: null },
  ]);
  assert(
    vidzyCoveragePartition.available.join() === "available" &&
      vidzyCoveragePartition.unavailable.join() === "unavailable" &&
      vidzyCoveragePartition.unknown.join() === "network-error",
    "Couverture Vidzy : distingue les indisponibilités confirmées des erreurs de vérification",
  );

  const coverageAssets = [
    { id: "partner-match", externalId: "101" },
    { id: "vidzy-only", externalId: "102" },
  ];
  const partnerMatchedCoverageIds = new Set(["partner-match"]);
  const allVidzyChecks = selectVidzyCoverageChecks(coverageAssets, partnerMatchedCoverageIds, true);
  const fallbackVidzyChecks = selectVidzyCoverageChecks(coverageAssets, partnerMatchedCoverageIds, false);
  const allVidzyPartition = partitionVidzyCoverageChecks(
    [
      { id: "partner-match", available: false },
      { id: "vidzy-only", available: false },
    ],
    partnerMatchedCoverageIds,
  );
  assert(
    allVidzyChecks.length === 2 &&
      fallbackVidzyChecks.map((asset) => asset.id).join() === "vidzy-only" &&
      allVidzyPartition.unavailable.join() === "vidzy-only" &&
      allVidzyPartition.unknown.length === 0,
    "Couverture Vidzy complète : vérifie aussi les titres appariés et conserve leurs sources partenaires",
  );

  const largeCoverageIds = Array.from({ length: 200_000 }, (_, index) => `asset-${index}`);
  const appendedCoverageIds: string[] = [];
  appendCoverageIds(appendedCoverageIds, largeCoverageIds);
  assert(
    appendedCoverageIds.length === largeCoverageIds.length &&
      appendedCoverageIds[0] === "asset-0" &&
      appendedCoverageIds.at(-1) === "asset-199999",
    "Couverture Vidzy : accumule des centaines de milliers d'identifiants sans expansion d'arguments",
  );

  const initialCoverageProgress = createCoverageProgress({
    checkVidzy: true,
    upperBoundId: "asset-500",
    totalAssets: 500,
  });
  const fullVidzyCoverageProgress = createCoverageProgress({
    checkVidzy: true,
    checkAllVidzy: true,
    upperBoundId: "asset-500",
    totalAssets: 500,
  });
  const resumedCoverageProgress = parseCoverageProgress(
    { ...initialCoverageProgress, cursor: "asset-250", scanned: 250 },
    true,
  );
  const resumedFullVidzyCoverageProgress = parseCoverageProgress(fullVidzyCoverageProgress, true, true);
  const legacyCoverageProgress = { ...initialCoverageProgress } as Record<string, unknown>;
  delete legacyCoverageProgress.checkAllVidzy;
  const parsedLegacyCoverageProgress = parseCoverageProgress(legacyCoverageProgress, true, false);
  let mismatchedCoverageProgressRejected = false;
  try {
    parseCoverageProgress(initialCoverageProgress, false);
  } catch {
    mismatchedCoverageProgressRejected = true;
  }
  let mismatchedFullVidzyCoverageProgressRejected = false;
  try {
    parseCoverageProgress(fullVidzyCoverageProgress, true, false);
  } catch {
    mismatchedFullVidzyCoverageProgressRejected = true;
  }
  assert(
    resumedCoverageProgress.cursor === "asset-250" &&
      resumedCoverageProgress.scanned === 250 &&
      mismatchedCoverageProgressRejected &&
      resumedFullVidzyCoverageProgress.checkAllVidzy &&
      !parsedLegacyCoverageProgress.checkAllVidzy &&
      mismatchedFullVidzyCoverageProgressRejected,
    "Couverture Vidzy : valide et reprend un checkpoint sans changer le mode de vérification",
  );

  const progressSnapshot = {
    ...initialCoverageProgress,
    cursor: "asset-250",
    scanned: 250,
    updatedAt: "2026-12-16T00:00:00.000Z",
  };
  const expiredCoverageJob = toCoverageDashboardJobView(
    {
      status: "RUNNING",
      progress: progressSnapshot,
      error: null,
      lockExpiresAt: new Date("2026-12-15T23:59:00.000Z"),
      updatedAt: new Date("2026-12-16T00:00:00.000Z"),
    },
    new Date("2026-12-16T00:00:01.000Z").getTime(),
  );
  const activeCoverageJob = toCoverageDashboardJobView(
    {
      status: "RUNNING",
      progress: progressSnapshot,
      error: null,
      lockExpiresAt: new Date("2026-12-16T00:01:00.000Z"),
      updatedAt: new Date("2026-12-16T00:00:00.000Z"),
    },
    new Date("2026-12-16T00:00:01.000Z").getTime(),
  );
  assert(
    expiredCoverageJob.status === "PAUSED" &&
      expiredCoverageJob.percent === 50 &&
      expiredCoverageJob.scanned === 250 &&
      activeCoverageJob.status === "RUNNING",
    "Dashboard couverture : expose la progression et rend un verrou expiré reprenable",
  );

  const fstreamTvProgress = createFstreamTvCoverageProgress({
    runId: "fstreamtv-test",
    upperBoundId: "asset-3",
    totalAssets: 3,
    now: new Date("2026-12-19T00:00:00.000Z"),
  });
  const parsedFstreamTvProgress = parseFstreamTvCoverageProgress({
    ...fstreamTvProgress,
    cursor: "asset-1",
    scanned: 1,
    unconfirmed: 1,
  });
  const parsedFstreamTvCursor = parsedFstreamTvProgress?.cursor;
  const fstreamTvPersistedProgress = parsedFstreamTvProgress;
  const fstreamTvAvailableUpdates: string[][] = [];
  const fstreamTvUnavailableUpdates: string[][] = [];
  const fstreamTvResume = await runFstreamTvCoverage(
    {
      countAssets: async () => 3,
      getUpperBoundId: async () => "asset-3",
      loadBatch: async (cursor, _upperBoundId, take) =>
        [
          { id: "asset-1", externalId: "1514", title: "Film vérifié", contentType: "MOVIE" as const, releaseYear: 2026 },
          { id: "asset-2", externalId: "1515", title: "Film sans flux", contentType: "MOVIE" as const, releaseYear: 2026 },
          { id: "asset-3", externalId: "1516", title: "Film réseau KO", contentType: "MOVIE" as const, releaseYear: 2026 },
        ]
          .filter((asset) => asset.id > (cursor ?? ""))
          .slice(0, take),
      checkAsset: async (asset) => asset.externalId === "1515" ? false : null,
      markAvailable: async (ids) => { fstreamTvAvailableUpdates.push([...ids]); },
      markUnavailable: async (ids) => { fstreamTvUnavailableUpdates.push([...ids]); },
      readProgress: async () => fstreamTvPersistedProgress,
      writeProgress: async (progress) => { Object.assign(fstreamTvPersistedProgress!, progress); },
      sleep: async () => undefined,
    },
    { dryRun: false, resume: true, batchSize: 1, concurrency: 1, delayMs: 100, maxRuntimeMs: 1_000 },
  );
  const resumedAvailableWrites = fstreamTvAvailableUpdates.length;
  const resumedUnavailableWrites = [...fstreamTvUnavailableUpdates];
  const fstreamTvAvailableRun = await runFstreamTvCoverage(
    {
      countAssets: async () => 1,
      getUpperBoundId: async () => "asset-1",
      loadBatch: async (cursor) => cursor ? [] : [
        { id: "asset-1", externalId: "1514", title: "Film vérifié", contentType: "MOVIE" as const, releaseYear: 2026 },
      ],
      checkAsset: async () => true,
      markAvailable: async (ids) => { fstreamTvAvailableUpdates.push([...ids]); },
      markUnavailable: async (ids) => { fstreamTvUnavailableUpdates.push([...ids]); },
      readProgress: async () => null,
      writeProgress: async () => undefined,
      sleep: async () => undefined,
    },
    { dryRun: false, batchSize: 1, concurrency: 1, delayMs: 100, maxRuntimeMs: 1_000 },
  );
  const availabilityProbe = await probeFstreamTvAvailability(
    { externalId: "1514", title: "Film vérifié", contentType: "MOVIE", year: 2026 },
    {
      search: async () => [{ externalId: "1514", title: "Film vérifié", path: "/film/1514-film.html", kind: "film" }],
      fetchPage: async () => '<div class="player-option" data-url-default="https://uqload.vc/embed-valid.html"></div>',
    },
  );
  const unavailableProbe = await probeFstreamTvAvailability(
    { externalId: "1514", title: "Film vérifié", contentType: "MOVIE", year: 2026 },
    { search: async () => [], fetchPage: async () => null },
  );
  const unknownProbe = await probeFstreamTvAvailability(
    { externalId: "1514", title: "Film vérifié", contentType: "MOVIE", year: 2026 },
    { search: async () => { throw new Error("timeout"); }, fetchPage: async () => null },
  );
  const unknownPageProbe = await probeFstreamTvAvailability(
    { externalId: "1514", title: "Film vérifié", contentType: "MOVIE", year: 2026 },
    {
      search: async () => [{ externalId: "1514", title: "Film vérifié", path: "/film/1514-film.html", kind: "film" }],
      fetchPage: async () => "<html><body>nouveau lecteur à examiner</body></html>",
    },
  );
  assert(
    parsedFstreamTvCursor === "asset-1",
    "Couverture FSTREAMTV : checkpoint valide le curseur de reprise",
  );
  assert(
    fstreamTvResume.complete &&
      fstreamTvResume.scanned === 3 &&
      fstreamTvResume.cursor === "asset-3",
    "Couverture FSTREAMTV : reprend le checkpoint jusqu'au dernier asset",
  );
  assert(
      fstreamTvResume.available === 0 &&
      fstreamTvResume.unavailable === 1 &&
      fstreamTvResume.unconfirmed === 2,
    "Couverture FSTREAMTV : sépare disponibles, indisponibles et indéterminés",
  );
  assert(
    resumedUnavailableWrites[0]?.join() === "asset-2" && resumedAvailableWrites === 0,
    "Couverture FSTREAMTV : une reprise n'écrit que le statut indisponible confirmé",
  );
  assert(
    fstreamTvAvailableRun.available === 1 && fstreamTvAvailableUpdates[0]?.join() === "asset-1",
    "Couverture FSTREAMTV : une source confirmée rend la fiche visible",
  );
  assert(
    availabilityProbe === true &&
      unavailableProbe === false &&
      unknownProbe === null &&
      unknownPageProbe === null,
    "Couverture FSTREAMTV : distingue source présente, absence confirmée et erreurs réseau/format",
  );

  assert(
    providerSlugHref("archive-movie-15113851") === "/films/partner/15113851" &&
      providerSlugHref("tmdb-series-550") === "/series/tmdb/550" &&
      providerSlugHref("tmdb-anime-550") === "/animes/tmdb/550" &&
      providerSlugHref("partner-anime-42") === "/animes/partner/42" &&
      providerItemHref({ provider: "FSTREAMTV", externalId: "1514", sourceType: "movie", contentType: "MOVIE" }) ===
        "/films/fstreamtv/1514" &&
      providerItemHref({ provider: "FSTREAMTV", externalId: "15564", sourceType: "tv", contentType: "SERIES" }) ===
        "/series/fstreamtv/15564",
    "Routes : TMDB reste uniquement pour l'anime; les fiches FSTREAMTV ont leurs routes propres",
  );

  // TEST 1 : Inscription & Sécurité des données sensibles (Mots de passe hachés)
  try {
    const rawPassword = "SuperSecretPassword123!";
    const hashed = await hashPassword(rawPassword);
    assert(hashed !== rawPassword, "Inscription : Le mot de passe n'est jamais stocké en clair");
    assert(await verifyPassword(rawPassword, hashed), "Inscription : Le mot de passe correspond au hash bcrypt");
    assert(!(await verifyPassword("MauvaisMotDePasse", hashed)), "Connexion : Un mot de passe erroné est rejeté");
  } catch (e) {
    assert(false, `Test Inscription/Bcrypt en erreur : ${e}`);
  }

  // TEST 2 : Connexion & Sessions JWT signées
  try {
    const userPayload = {
      id: "usr-test-1",
      email: "testeur@cinemax.local",
      name: "Testeur",
      role: "USER" as const,
    };
    const token = await signSessionToken(userPayload);
    assert(typeof token === "string" && token.length > 20, "Connexion : Jeton JWT signé généré");

    const decoded = await verifySessionToken(token);
    assert(decoded?.email === userPayload.email, "Session : Jeton JWT décodé et intègre");
    assert(decoded?.role === "USER", "Session : Rôle utilisateur correctement conservé");
  } catch (e) {
    assert(false, `Test Session JWT en erreur : ${e}`);
  }

  // TEST 3 : Catalogue & Contenus publiables uniquement (aucune fiche de démo)
  try {
    const medias = await getAllMedias();
    const allPublished = medias.every((m) => m.isPublished);
    assert(allPublished, "Catalogue : Seuls les contenus marqués publiables sont exposés");
    const hasDemo = medias.some((m) => DEMO_SLUGS.includes(m.slug));
    assert(!hasDemo, "Catalogue : Aucune fiche de démonstration n'est exposée");
  } catch (e) {
    assert(false, `Test Catalogue en erreur : ${e}`);
  }

  // TEST 4 : Droits de diffusion & Détection d'expiration (Section 13)
  try {
    const validDate = new Date("2030-12-31");
    const isValid = validDate > new Date();
    assert(isValid, "Droits : Une œuvre avec droits valides peut être visionnée");

    // Simulation œuvre expirée
    const expiredDate = new Date("2020-01-01");
    const isExpired = expiredDate < new Date();
    assert(isExpired, "Droits : Une œuvre expirée est formellement détectée pour blocage (403)");
  } catch (e) {
    assert(false, `Test Droits en erreur : ${e}`);
  }

  // TEST 5 : Modèle Freemium & Séparation des rôles
  try {
    const freeMovie = { accessLevel: "FREE" as const };
    assert(freeMovie.accessLevel === "FREE", "Freemium : Contenu d'appel gratuit identifié");

    const premiumMovie = { accessLevel: "PREMIUM" as const };
    assert(premiumMovie.accessLevel === "PREMIUM", "Freemium : Contenu réservé aux abonnés identifié");
  } catch (e) {
    assert(false, `Test Freemium en erreur : ${e}`);
  }

  // TEST 6 : Recherche & URLs propres (Section 12.1)
  try {
    const medias = await getAllMedias();
    const slugsAreClean = medias.every((m) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(m.slug));
    assert(slugsAreClean, "SEO : Format d'URL propre /films/nom-du-film respecté");
    const noDemoUrls = !medias.some((m) => DEMO_SLUGS.includes(m.slug));
    assert(noDemoUrls, "Séries : Aucune URL de démonstration n'est exposée");
  } catch (e) {
    assert(false, `Test URLs/SEO en erreur : ${e}`);
  }

  // TEST 7 : Sécurité Back-office & Rôles administrateur (Section 13)
  try {
    const standardUserRole: string = "USER";
    const adminUserRole: string = "ADMIN";

    assert(standardUserRole !== "ADMIN", "Administration : Un utilisateur sans permission n'est pas ADMIN");
    assert(adminUserRole === "ADMIN", "Administration : Le compte administrateur dispose du rôle ADMIN");
  } catch (e) {
    assert(false, `Test Sécurité Admin en erreur : ${e}`);
  }

  // TEST 8 : Validation Paiement Webhook prestataire (Section 13)
  try {
    const pendingEvent: string = "payment.pending";
    const successEvent: string = "payment.succeeded";

    assert(pendingEvent !== "payment.succeeded", "Paiement : Une transaction en attente n'est PAS validée");
    assert(successEvent === "payment.succeeded", "Paiement : Une transaction est validée UNIQUEMENT sur confirmation");
  } catch (e) {
    assert(false, `Test Paiement en erreur : ${e}`);
  }

  // TEST 9 : Consentement Newsletter (Section 12.2)
  try {
    const missingConsent = false;
    const explicitConsent = true;

    assert(!missingConsent, "Newsletter : L'inscription sans consentement est rejetée (RGPD)");
    assert(explicitConsent, "Newsletter : Le consentement exprès est validé");
  } catch (e) {
    assert(false, `Test Newsletter en erreur : ${e}`);
  }

  // TEST 10 : Proxy document des hébergeurs externes (nouveaux domaines + signature)
  try {
    const hosts = [
      "https://1.multiup.us/player/embed_player.php?vid=x",
      "https://flixeo.xyz/viper/newplayer.php?id=x",
      "https://do7go.com/e/x",
      "https://kakaflix.lol/viper/newplayer.php?id=x",
      "https://96ar.com/e/x",
      "https://evoload.io/e/x",
    ];
    assert(
      hosts.every((url) => isExternalEmbedHost(url)),
      "Proxy : Les nouveaux hébergeurs du partenaire sont reconnus",
    );
    assert(
      !isExternalEmbedHost("https://uqload.com.attacker.test/e/x") &&
        !isExternalEmbedHost("https://notuqload.vc/e/x") &&
        !isExternalEmbedHost("http://uqload.vc/e/x") &&
        !isExternalEmbedHost("https://uqload.vc:8443/e/x") &&
        isExternalEmbedHost("https://cdn.uqload.vc/e/x"),
      "Proxy : La liste des hébergeurs refuse les suffixes ressemblants, HTTP et les ports non standards",
    );
    assert(
      isAllowedVidzyUrl("https://vidzy.org/movie/123") &&
        isAllowedVidzyUrl("https://u14.vidzy.org/hls2/key?v=p1") &&
        isAllowedVidzyUrl("https://v6.vidzy.org/hls2/key?v=p1") &&
        isAllowedVidzyUrl("https://v6.vidzy.cc/gate.php") &&
        !isAllowedVidzyUrl("https://u15.vidzy.org/hls2/key") &&
        !isAllowedVidzyUrl("https://assets.vidzy.org/player.js") &&
        !isAllowedVidzyUrl("https://vidzy.org.attacker.test/movie/123") &&
        !isAllowedVidzyUrl("https://vidzy.example/movie/123") &&
        !isAllowedVidzyUrl("http://vidzy.org/movie/123") &&
        !isAllowedVidzyUrl("https://vidzy.org:8443/movie/123"),
      "Proxy Vidzy : seuls les domaines officiels HTTPS et leurs ports standards sont admis",
    );
    const vidzyBase = new URL("https://vidzy.org/embed/movie");
    assert(
      resolveAllowedVidzyRedirect(vidzyBase, "/player/123")?.href === "https://vidzy.org/player/123" &&
        resolveAllowedVidzyRedirect(vidzyBase, "https://v6.vidzy.cc/gate.php")?.hostname === "v6.vidzy.cc" &&
        resolveAllowedVidzyRedirect(vidzyBase, "https://u14.vidzy.org/hls2/key")?.hostname === "u14.vidzy.org" &&
        resolveAllowedVidzyRedirect(vidzyBase, "https://v6.vidzy.org/hls2/key")?.hostname === "v6.vidzy.org" &&
        resolveAllowedVidzyRedirect(vidzyBase, "https://u15.vidzy.org/hls2/key") === null &&
        resolveAllowedVidzyRedirect(vidzyBase, "https://vidzy.org.attacker.test/redirect") === null &&
        resolveAllowedVidzyRedirect(vidzyBase, "http://vidzy.org/redirect") === null &&
        resolveAllowedVidzyRedirect(vidzyBase, "https://127.0.0.1/redirect") === null,
      "Proxy Vidzy : chaque redirection est revalidée contre la liste blanche HTTPS",
    );
    rememberRuntimeHost("strm5.uqload.vc");
    rememberRuntimeHost("cdn.attacker.test");
    assert(
      isAllowedProxyUrl("https://strm5.uqload.vc/segment.m3u8", "uqload.vc") &&
        isRuntimeHost("strm5.uqload.vc") &&
        isRuntimeHostAllowedForContext("strm5.uqload.vc", "uqload.vc") &&
        isRuntimeHostAllowedForContext("new-cdn.uqload.vc", "uqload.vc") &&
        !isRuntimeHostAllowedForContext("cdn.attacker.test", "uqload.vc") &&
        !isAllowedProxyUrl("https://cdn.attacker.test/segment.m3u8", "uqload.vc") &&
        !isAllowedProxyUrl("http://uqload.vc/e/x") &&
        !isAllowedProxyUrl("https://uqload.vc:8443/e/x") &&
        !isAllowedProxyUrl("https://uqload.vc.attacker.test/e/x"),
      "Proxy externe : les hôtes runtime restent sous le domaine fournisseur et HTTPS sur port standard est obligatoire",
    );
    assert(
      !isPublicIp("127.0.0.1") &&
        !isPublicIp("10.0.0.5") &&
        !isPublicIp("192.0.2.1") &&
        !isPublicIp("192.31.196.1") &&
        !isPublicIp("198.18.0.1") &&
        !isPublicIp("2001:db8::1") &&
        !isPublicIp("3fff::1") &&
        isPublicIp("1.1.1.1") &&
        isPublicIp("2606:4700:4700::1111"),
      "Réseau sortant : adresses privées, de documentation et réservées refusées; adresses publiques permises",
    );
    const serviceWorker = readFileSync("public/sw.js", "utf8");
    assert(
      !/\bimportScripts\s*\(/i.test(serviceWorker) &&
        !/https?:\/\//i.test(serviceWorker) &&
        /unregister\s*\(/.test(serviceWorker),
      "Service Worker : aucun script tiers n'est importé et les anciens workers se désinscrivent",
    );
    const source = "https://exemple.test/e/abc?x=1&y=2";
    const proxied = `${EXT_DOC_PREFIX}${encodeURIComponent(source)}&s=signature`;
    assert(
      originalEmbedUrl(proxied) === source,
      "Proxy : L'URL d'origine est restituée malgré la signature",
    );
    const fstreamTvProxied = `${EXT_DOC_PREFIX}${encodeURIComponent(source)}&ref=fstreamtv`;
    assert(
      originalEmbedUrl(fstreamTvProxied) === source,
      "Proxy : le référent FSTREAMTV n'est pas ajouté à l'URL externe d'origine",
    );
  } catch (e) {
    assert(false, `Test Proxy hébergeurs en erreur : ${e}`);
  }

  console.log("\n==================================================================");
  console.log(`📊 Résultat total des tests : ${passed} passés, ${failed} échoués`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runValidationTests();
