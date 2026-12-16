// Exécuté une fois au démarrage du serveur Next.js, avant la première requête.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { ensureSchema } = await import("./lib/server/ensure-schema");
  await ensureSchema();
}
