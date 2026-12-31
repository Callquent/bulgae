import { prisma } from "@/lib/db";

/**
 * Met à niveau une base SQLite créée avec une ancienne version du schéma.
 * Évite de devoir lancer `prisma db push` après chaque évolution : sans la
 * colonne `day`, toute requête sur les lignes de budget échoue.
 */
export async function ensureSchema() {
  try {
    const cols = (await prisma.$queryRawUnsafe(
      `PRAGMA table_info("monthly_budget")`,
    )) as { name: string }[];

    // cols vide = table pas encore créée (base neuve) : `db push` s'en charge.
    if (cols.length > 0 && !cols.some((c) => c.name === "day")) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "monthly_budget" ADD COLUMN "day" INTEGER`,
      );
      console.log('[schema] colonne "day" ajoutée à monthly_budget');
    }
  } catch (e) {
    console.error("[schema] vérification du schéma impossible :", e);
  }
}
