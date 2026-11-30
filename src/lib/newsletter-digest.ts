export interface NewsletterDigestItem {
  title: string;
  contentType: "MOVIE" | "SERIES" | "ANIME";
  releaseYear: number | null;
}

function labelFor(contentType: NewsletterDigestItem["contentType"]): string {
  if (contentType === "SERIES") return "Série";
  if (contentType === "ANIME") return "Animé";
  return "Film";
}

function formatItems(items: NewsletterDigestItem[]): string[] {
  return items.map((item) =>
    `• ${item.title} (${labelFor(item.contentType)}${item.releaseYear ? `, ${item.releaseYear}` : ""})`,
  );
}

export function getNewsletterPeriodKey(date: Date): string {
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = monday.getUTCDay() || 7;
  monday.setUTCDate(monday.getUTCDate() - day + 1);
  return `weekly:${monday.toISOString().slice(0, 10)}`;
}

export function buildNewsletterDigest(
  trending: NewsletterDigestItem[],
  latest: NewsletterDigestItem[],
): { title: string; message: string; link: string } {
  const trendingLines = formatItems(trending);
  const latestLines = formatItems(latest);
  const message = [
    "Votre rendez-vous hebdomadaire Web_Stream : retrouvez les actualités du site et de l’application, les tendances et les dernières sorties.",
    "",
    "TENDANCES",
    ...(trendingLines.length > 0 ? trendingLines : ["Aucune tendance à afficher cette semaine."]),
    "",
    "DERNIERS AJOUTS",
    ...(latestLines.length > 0 ? latestLines : ["Aucun nouvel ajout au catalogue cette semaine."]),
    "",
    "Découvrez toute la sélection sur le site et dans l’application Web_Stream.",
  ].join("\n");

  return {
    title: "L’actualité Web_Stream de la semaine",
    message,
    link: "/nouveautes",
  };
}