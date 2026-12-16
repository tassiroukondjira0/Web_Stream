export {};

async function main(): Promise<void> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  const cronSecret = process.env.CRON_SECRET;

  if (!appUrl || !cronSecret || Buffer.byteLength(cronSecret) < 32) {
    throw new Error("NEXT_PUBLIC_APP_URL et un CRON_SECRET de 32 octets minimum sont requis.");
  }

  const response = await fetch(`${appUrl}/api/cron/cleanup`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cronSecret}`, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`Le nettoyage planifié a échoué avec le statut HTTP ${response.status}.`);
  }

  const result = await response.json();
  console.log("Nettoyage planifié terminé.", result);
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Erreur inconnue.";
  console.error("Échec du nettoyage planifié :", message);
  process.exitCode = 1;
});