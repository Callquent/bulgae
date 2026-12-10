import { prisma } from "@/lib/server/prisma";
import { json } from "@/lib/server/http";
import { serializeAccount } from "@/lib/server/serialize";
import { byName, now } from "@/lib/server/dates";
import {
  buildAccountBalances, buildPlannedTotals, buildStartingBalances,
  buildSubscriptionMovements, buildTransactionMovements,
} from "@/lib/server/budget";
import { loadActiveSubscriptions } from "@/lib/server/subscriptions";

// GET /api/accounts                      → comptes avec leur solde de base
// GET /api/accounts?year=2026&month=12   → idem + `monthBalance` : solde réel
//                                          cumulé du compte à la fin de ce mois
//                                          (même calcul que la vue annuelle).
export async function GET(req: Request) {
  const accounts = (await prisma.account.findMany()).sort(byName);

  const params = new URL(req.url).searchParams;
  const year = parseInt(params.get("year") ?? "", 10);
  const month = parseInt(params.get("month") ?? "", 10);

  if (!year || !month || month < 1 || month > 12) {
    return json({ accounts: accounts.map(serializeAccount) });
  }

  const { year: currentYear, month: currentMonth } = now();
  const [totals, txMovements, subs, starting] = await Promise.all([
    buildPlannedTotals(year),
    buildTransactionMovements(year),
    loadActiveSubscriptions(),
    buildStartingBalances(year, currentYear),
  ]);
  const balances = buildAccountBalances(
    accounts, year, currentYear, currentMonth, txMovements,
    buildSubscriptionMovements(subs, year), totals, starting,
  );

  return json({
    accounts: accounts.map((a) => ({
      ...serializeAccount(a),
      monthBalance: balances[a.id]?.[month]?.balance,
    })),
  });
}
