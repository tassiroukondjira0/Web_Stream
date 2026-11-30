import { prisma } from "../src/lib/prisma";
import { runWeeklyNewsletter } from "../src/lib/newsletter-campaign";

runWeeklyNewsletter()
  .then((result) => {
    console.log("Résultat newsletter hebdomadaire :", result);
    if (!result.success) process.exitCode = 1;
  })
  .catch((error: unknown) => {
    console.error("Échec de la newsletter hebdomadaire :", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });