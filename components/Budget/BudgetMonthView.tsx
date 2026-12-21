"use client";
import React, { use, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import type { AccountInterface } from "../Account/Account.interface";
import type { SubscriptionInterface } from "../Subscription/Subscription.interface";
import type { SavingsGoalInterface } from "../Savings/Savings.interface";
import FactumInvoiceModal from "../Factum/FactumInvoiceModal";

// ─── Constantes ───────────────────────────────────────────────────────────────
// Les noms de mois et libellés de fréquence viennent désormais de l'API
// (monthData.monthNames / monthData.frequencyLabels), source unique partagée
// avec le backend (App\Support\BudgetLabels) — plus de duplication entre
// BudgetYearView, BudgetMonthView et le PHP.

function fmt(num: number | string, decimals = 2) {
  return new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(parseFloat(String(num)) || 0);
}

// Apparence d'une ligne selon le type de sa catégorie.
const TYPE_STYLE: Record<string, { icon: string; color: string; label: string }> = {
  income: { icon: "bi-arrow-down-left", color: "success", label: "Recette" },
  expense: { icon: "bi-arrow-up-right", color: "danger", label: "Dépense" },
  transfer: { icon: "bi-arrow-left-right", color: "primary", label: "Virement" },
};

const iconBtnStyle: React.CSSProperties = {
  width: "30px",
  height: "30px",
  padding: 0,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
};

// ─── Composant vue mois ───────────────────────────────────────────────────────
// Utilisé par app/budget/[year]/[month]/page.tsx (liste budget prévisionnelle)

export default function BudgetMonthView({
  params,
}: {
  params: Promise<{ year: string; month: string }>;
}) {
  const resolved = use(params);
  const urlYear = parseInt(resolved.year);
  const urlMonth = parseInt(resolved.month);

  const [monthData, setMonthData] = useState<MonthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFactumModal, setShowFactumModal] = useState(false);

  // ── Fetch ─────────────────────────────────────────────────────────────────
  const fetchMonth = useCallback(async (y: number, m: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/budget/${y}/${m}`,
        {
          headers: { Accept: "application/json" },
        },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setMonthData(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMonth(urlYear, urlMonth);
  }, [urlYear, urlMonth, fetchMonth]);

  // ── Actions POST ──────────────────────────────────────────────────────────
  async function postAction(path: string) {
    const res = await fetch(
      `/api/budget${path}`,
      {
        method: "POST",
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) {
      // Les erreurs métier (ex: solde insuffisant pour approuver une ligne
      // d'épargne) sont renvoyées en JSON sous la forme { error: "..." } —
      // on les fait remonter telles quelles plutôt qu'un simple "HTTP 422".
      const body = await res.json().catch(() => null);
      throw new Error(body?.error ?? `HTTP ${res.status}`);
    }
  }

  const handleApprove = async (b: Budget) => {
    if (
      !window.confirm(
        `Approuver « ${b.category.name} » et créer la transaction de ${b.actualAmount} € ?`,
      )
    )
      return;
    try {
      await postAction(`/${b.id}/approve`);
      await fetchMonth(urlYear, urlMonth);
    } catch (e) {
      alert(`Erreur : ${e instanceof Error ? e.message : e}`);
    }
  };

  const handleUnapprove = async (b: Budget) => {
    if (!window.confirm("Annuler l'approbation et supprimer la transaction ?"))
      return;
    try {
      await postAction(`/${b.id}/unapprove`);
      await fetchMonth(urlYear, urlMonth);
    } catch (e) {
      alert(`Erreur : ${e instanceof Error ? e.message : e}`);
    }
  };

  const handleDelete = async (b: Budget) => {
    if (!window.confirm("Supprimer cette ligne ?")) return;
    try {
      await postAction(`/${b.id}/delete`);
      await fetchMonth(urlYear, urlMonth);
    } catch (e) {
      alert(`Erreur : ${e instanceof Error ? e.message : e}`);
    }
  };

  // Approuver directement une ligne abonnement : crée la ligne de budget du
  // mois (si besoin) puis l'approuve en une seule action.
  const handleApproveSubscription = async (sub: SubscriptionInterface) => {
    if (
      !window.confirm(
        `Approuver « ${sub.category.name} » et créer la transaction de ${fmt(sub.amount)} € ?`,
      )
    )
      return;
    try {
      const res = await fetch(`/api/budget/new`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          label: sub.name,
          categoryId: sub.category.id,
          accountId: sub.account.id,
          destinationAccountId: null,
          year: urlYear,
          month: urlMonth,
          day: (sub as any).dueDay ?? null,
          plannedAmount: sub.amount,
          actualAmount: sub.amount,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const created = await res.json();
      await postAction(`/${created.id}/approve`);
      await fetchMonth(urlYear, urlMonth);
    } catch (e) {
      alert(`Erreur : ${e instanceof Error ? e.message : e}`);
    }
  };

  // ── Duplication depuis un autre mois ────────────────────────────────────
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [dupYear, setDupYear] = useState(
    urlMonth === 1 ? urlYear - 1 : urlYear,
  );
  const [dupMonth, setDupMonth] = useState(urlMonth === 1 ? 12 : urlMonth - 1);
  const [dupBudgets, setDupBudgets] = useState<Budget[] | null>(null);
  const [dupLoading, setDupLoading] = useState(false);
  const [dupError, setDupError] = useState<string | null>(null);
  const [dupSelected, setDupSelected] = useState<number[]>([]);
  const [dupSaving, setDupSaving] = useState(false);

  // ── Filtres du tableau ──────────────────────────────────────────────────
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense" | "transfer">("all");
  const [search, setSearch] = useState("");

  const loadDuplicateSource = useCallback(async (y: number, m: number) => {
    setDupLoading(true);
    setDupError(null);
    setDupSelected([]);
    try {
      const res = await fetch(
        `/api/budget/${y}/${m}`,
        { headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: MonthData = await res.json();
      setDupBudgets(data.budgets ?? []);
    } catch (e) {
      setDupError(e instanceof Error ? e.message : "Erreur inconnue");
      setDupBudgets(null);
    } finally {
      setDupLoading(false);
    }
  }, []);

  const openDuplicateModal = () => {
    setShowDuplicateModal(true);
    loadDuplicateSource(dupYear, dupMonth);
  };

  const changeDupYear = (y: number) => {
    setDupYear(y);
    loadDuplicateSource(y, dupMonth);
  };

  const changeDupMonth = (m: number) => {
    setDupMonth(m);
    loadDuplicateSource(dupYear, m);
  };

  const toggleDupSelected = (id: number) => {
    setDupSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const dupAllSelected =
    dupBudgets !== null &&
    dupBudgets.length > 0 &&
    dupSelected.length === dupBudgets.length;

  const toggleDupSelectAll = () => {
    if (!dupBudgets) return;
    setDupSelected(dupAllSelected ? [] : dupBudgets.map((b) => b.id));
  };

  // Ajoute les lignes sélectionnées dans le mois affiché (urlYear/urlMonth) :
  // nouvelle ligne pour chacune, montant réalisé réinitialisé au montant
  // prévu (ligne non encore approuvée).
  const handleAddDuplicatedLines = async () => {
    if (!dupBudgets || dupSelected.length === 0) return;
    setDupSaving(true);
    try {
      for (const id of dupSelected) {
        const src = dupBudgets.find((b) => b.id === id);
        if (!src) continue;
        const res = await fetch(
          `/api/budget/new`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              label: src.label ?? null,
              categoryId: src.category.id,
              accountId: src.account?.id ?? null,
              destinationAccountId: src.destinationAccount?.id ?? null,
              year: urlYear,
              month: urlMonth,
              day: src.day ? Math.min(src.day, new Date(urlYear, urlMonth, 0).getDate()) : null,
              plannedAmount: src.plannedAmount,
              actualAmount: src.plannedAmount,
            }),
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }
      setShowDuplicateModal(false);
      await fetchMonth(urlYear, urlMonth);
    } catch (e) {
      alert(`Erreur : ${e instanceof Error ? e.message : e}`);
    } finally {
      setDupSaving(false);
    }
  };

  // ── États communs ─────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="d-flex flex-column justify-content-center align-items-center py-5 gap-3">
        <div
          className="spinner-border text-primary"
          style={{ width: "2rem", height: "2rem" }}
          role="status"
        ></div>
        <span className="text-muted small">Chargement des données…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert alert-danger border-0 shadow-sm d-flex align-items-center gap-3 rounded-3">
        <i className="bi bi-exclamation-triangle-fill fs-5 flex-shrink-0"></i>
        <div className="flex-grow-1">
          <div className="fw-semibold">Impossible de charger les données</div>
          <div className="small text-danger-emphasis">{error}</div>
        </div>
        <button
          className="btn btn-sm btn-danger ms-auto"
          onClick={() => fetchMonth(urlYear, urlMonth)}
        >
          <i className="bi bi-arrow-clockwise me-1"></i>Réessayer
        </button>
      </div>
    );
  }

  if (!monthData) return null;

  const {
    year,
    month,
    nowYear,
    nowMonth,
    periodLabel,
    accounts,
    txByAccount,
    subscriptions,
    savingsGoals,
    budgets,
    monthNames,
    frequencyLabels,
  } = monthData;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  // Un abonnement déjà représenté par une ligne de budget (même catégorie,
  // même compte, même montant) ne doit pas être affiché une seconde fois.
  const isDejaBudgete = (sub: (typeof subscriptions)[number]) =>
    budgets.some(
      (b) =>
        b.category.name === sub.category.name &&
        b.account.id === sub.account.id &&
        Math.abs(
          parseFloat(String(b.plannedAmount)) - parseFloat(String(sub.amount)),
        ) < 0.01,
    );
  const subscriptionsNonBudgetees = subscriptions.filter(
    (sub) => !isDejaBudgete(sub),
  );
  // Une ligne de budget qui correspond à un abonnement (même logique inverse)
  const isAbonnement = (b: (typeof budgets)[number]) =>
    subscriptions.some(
      (sub) =>
        sub.category.name === b.category.name &&
        sub.account.id === b.account.id &&
        Math.abs(
          parseFloat(String(b.plannedAmount)) - parseFloat(String(sub.amount)),
        ) < 0.01,
    );
  // Une ligne de budget qui correspond à un objectif d'épargne (même logique
  // que isAbonnement — on matche par catégorie+compte+montant plutôt que par
  // un champ sourceSavingsGoal direct, pour rester cohérent avec le pattern
  // déjà en place ici).
  const isEpargne = (b: (typeof budgets)[number]) =>
    savingsGoals.some(
      (g: SavingsGoalInterface) =>
        g.category?.name === b.category.name &&
        g.account?.id === b.account.id &&
        Math.abs(
          parseFloat(String(b.plannedAmount)) - parseFloat(String(g.contributionAmount)),
        ) < 0.01,
    );

  // ── Lignes du tableau : budgets + abonnements non budgétés, triés par date ──
  type Row =
    | { kind: "budget"; key: string; day: number | null; b: Budget }
    | { kind: "sub"; key: string; day: number | null; sub: (typeof subscriptions)[number] };

  const daysInThisMonth = new Date(year, month, 0).getDate();
  const validDay = (d: number | null | undefined) =>
    d && d >= 1 && d <= daysInThisMonth ? d : null;
  const rowCategoryName = (r: Row) =>
    r.kind === "budget" ? r.b.category.name : r.sub.category.name;
  const rowType = (r: Row): string =>
    r.kind === "budget"
      ? r.b.category.transactionType
      : ((r.sub.category as any).transactionType ?? "expense");
  const rowApproved = (r: Row) => r.kind === "budget" && r.b.isApproved;

  // Une ligne d'abonnement créée avant l'ajout du jour n'a pas de date : on
  // reprend celle de l'abonnement correspondant (même catégorie, compte, montant).
  const subscriptionDayFor = (b: Budget): number | null => {
    const sub = subscriptions.find(
      (x) =>
        x.category.name === b.category.name &&
        x.account.id === b.account?.id &&
        Math.abs(parseFloat(String(b.plannedAmount)) - parseFloat(String(x.amount))) < 0.01,
    );
    return sub ? validDay((sub as any).dueDay) : null;
  };

  const allRows: Row[] = [
    ...budgets.map((b) => ({
      kind: "budget" as const,
      key: `b-${b.id}`,
      day: validDay(b.day) ?? subscriptionDayFor(b),
      b,
    })),
    ...subscriptionsNonBudgetees.map((sub) => ({
      kind: "sub" as const,
      key: `sub-${sub.id}`,
      day: validDay((sub as any).dueDay ?? (sub as any).dayOfMonth),
      sub,
    })),
  ].sort(
    (x, y) =>
      (x.day ?? 99) - (y.day ?? 99) ||
      rowCategoryName(x).localeCompare(rowCategoryName(y), "fr"),
  );

  // ── Recherche : catégorie, libellé, compte, type, statut et montant ─────────
  // Chaque mot doit correspondre (ET). Montants : « 120 » (120,xx), « 120,50 »
  // (exact), « >100 », « <=50 », « 50-200 » (intervalle), sur le prévu ou le réalisé.
  const norm = (str: string) =>
    str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const toNum = (str: string) => parseFloat(str.replace(",", "."));
  const typeWords: Record<string, string> = {
    income: "recette revenu",
    expense: "depense",
    transfer: "virement",
  };

  // Montants testés : le prévu, et le réalisé seulement s'il existe (un réalisé
  // à 0 sur une ligne pas encore approuvée ne doit pas répondre à « <20 »).
  const rowAmounts = (r: Row): number[] => {
    if (r.kind !== "budget") return [parseFloat(String(r.sub.amount)) || 0];
    const planned = parseFloat(String(r.b.plannedAmount)) || 0;
    const actual = parseFloat(String(r.b.actualAmount)) || 0;
    return actual > 0 ? [planned, actual] : [planned];
  };

  const rowText = (r: Row): string => {
    const parts: string[] = [rowCategoryName(r), typeWords[rowType(r)] ?? ""];
    if (r.kind === "budget") {
      parts.push(
        r.b.label ?? "",
        r.b.account?.name ?? "",
        r.b.destinationAccount?.name ?? "",
        r.b.isApproved ? "approuve" : "en attente",
      );
      if (isAbonnement(r.b)) parts.push("abonnement");
      if (isEpargne(r.b)) parts.push("epargne objectif");
    } else {
      parts.push(
        r.sub.name,
        r.sub.account.name,
        "abonnement",
        "en attente",
        frequencyLabels[r.sub.frequency] ?? "",
      );
    }
    return norm(parts.join(" "));
  };

  const searchQuery = norm(search)
    .replace(/€/g, " ")
    .replace(/(>=|<=|>|<)\s+/g, "$1")
    .replace(/(\d)\s*-\s*(\d)/g, "$1-$2")
    .trim();
  const searchTokens = searchQuery ? searchQuery.split(/\s+/) : [];
  const NUM = "(\\d+(?:[.,]\\d+)?)";

  const tokenMatches = (tok: string, text: string, amounts: number[]) => {
    // Opérateur encore incomplet (« > » en cours de frappe) : on ne filtre pas.
    if (/^(>=|<=|>|<|-)$/.test(tok)) return true;

    const cmp = tok.match(new RegExp(`^(>=|<=|>|<)${NUM}$`));
    if (cmp) {
      const op = cmp[1];
      const n = toNum(cmp[2]);
      return amounts.some((a) =>
        op === ">" ? a > n : op === ">=" ? a >= n : op === "<" ? a < n : a <= n,
      );
    }
    const range = tok.match(new RegExp(`^${NUM}-${NUM}$`));
    if (range) {
      const lo = Math.min(toNum(range[1]), toNum(range[2])) - 0.005;
      const hi = Math.max(toNum(range[1]), toNum(range[2])) + 0.005;
      return amounts.some((a) => a >= lo && a <= hi);
    }
    if (new RegExp(`^${NUM}$`).test(tok)) {
      const n = toNum(tok);
      const decimal = /[.,]/.test(tok);
      if (
        amounts.some((a) =>
          decimal ? Math.abs(a - n) < 0.005 : Math.trunc(a) === n,
        )
      ) {
        return true;
      }
    }
    return text.includes(tok);
  };

  const rowMatchesSearch = (r: Row) => {
    if (searchTokens.length === 0) return true;
    const text = rowText(r);
    const amounts = rowAmounts(r);
    return searchTokens.every((tok) => tokenMatches(tok, text, amounts));
  };

  const pendingCount = allRows.filter((r) => !rowApproved(r)).length;
  const approvedCount = allRows.length - pendingCount;
  const visibleRows = allRows.filter(
    (r) =>
      (statusFilter === "all" ||
        (statusFilter === "approved" ? rowApproved(r) : !rowApproved(r))) &&
      (typeFilter === "all" || rowType(r) === typeFilter) &&
      rowMatchesSearch(r),
  );
  const filtersActive =
    statusFilter !== "all" || typeFilter !== "all" || searchTokens.length > 0;
  // Totaux de la sélection affichée (recettes − dépenses, virements exclus).
  const selection = visibleRows.reduce(
    (acc, r) => {
      const sign = rowType(r) === "income" ? 1 : rowType(r) === "expense" ? -1 : 0;
      const planned = r.kind === "budget" ? parseFloat(String(r.b.plannedAmount)) || 0 : parseFloat(String(r.sub.amount)) || 0;
      const actual = r.kind === "budget" ? parseFloat(String(r.b.actualAmount)) || 0 : planned;
      return {
        planned: acc.planned + sign * planned,
        actual: acc.actual + sign * actual,
      };
    },
    { planned: 0, actual: 0 },
  );

  const now = new Date();
  const todayY = now.getFullYear();
  const todayM = now.getMonth() + 1;
  const todayD = now.getDate();

  // Pastille de date : jour de la semaine + numéro ; rouge si la date est
  // passée et la ligne pas encore approuvée, bleue si c'est aujourd'hui.
  const renderDate = (day: number | null, approved: boolean) => {
    if (day === null) {
      return (
        <span className="text-muted" title="Jour non défini">
          —
        </span>
      );
    }
    const weekday = new Date(year, month - 1, day).toLocaleDateString("fr-FR", {
      weekday: "short",
    });
    const isToday = year === todayY && month === todayM && day === todayD;
    const isOverdue =
      !approved &&
      !isToday &&
      (year < todayY ||
        (year === todayY && (month < todayM || (month === todayM && day < todayD))));
    return (
      <div
        className={`text-center rounded-3 border px-2 py-1 d-inline-block ${
          isToday
            ? "border-primary bg-primary text-white"
            : isOverdue
              ? "border-danger text-danger bg-danger bg-opacity-10"
              : "bg-light text-body"
        }`}
        style={{ minWidth: "52px", lineHeight: 1.1 }}
        title={
          isToday
            ? "Aujourd'hui"
            : isOverdue
              ? "Date dépassée, ligne non approuvée"
              : undefined
        }
      >
        <div className="text-uppercase" style={{ fontSize: ".62rem", opacity: 0.8 }}>
          {weekday}
        </div>
        <div className="fw-bold">{day}</div>
      </div>
    );
  };

  const renderBudgetRow = (b: Budget, day: number | null) => {
    const planned = parseFloat(String(b.plannedAmount)) || 0;
    const actual = parseFloat(String(b.actualAmount)) || 0;
    const variance = planned - actual;
    const pct = planned > 0 ? Math.round((actual / planned) * 100) : 0;
    const type = b.category.transactionType;
    const ts = TYPE_STYLE[type] ?? TYPE_STYLE.expense;
    const abonnement = isAbonnement(b);
    const epargne = isEpargne(b);
    const accent = b.isApproved
      ? "var(--bs-success)"
      : abonnement
        ? "var(--bs-warning)"
        : epargne
          ? "var(--bs-info)"
          : "transparent";

    const accountLabel = b.account ? (
      type === "transfer" && b.destinationAccount ? (
        <span className="d-inline-flex align-items-center gap-1">
          {b.account.name}
          <i className="bi bi-arrow-right"></i>
          {b.destinationAccount.name}
        </span>
      ) : (
        b.account.name
      )
    ) : (
      <span className="text-warning">
        <i className="bi bi-exclamation-triangle me-1"></i>
        Non défini
      </span>
    );

    return (
      <tr
        key={`b-${b.id}`}
        style={
          {
            verticalAlign: "middle",
            ...(b.isApproved ? { "--bs-table-bg": "var(--bs-success-bg-subtle)" } : {}),
          } as React.CSSProperties
        }
      >
        <td style={{ borderLeft: `4px solid ${accent}`, width: "84px" }}>
          {renderDate(day, b.isApproved)}
        </td>
        <td>
          <div className="d-flex align-items-center gap-2">
            <span
              className={`d-inline-flex align-items-center justify-content-center rounded-circle flex-shrink-0 bg-${ts.color} bg-opacity-10 text-${ts.color}`}
              style={{ width: "32px", height: "32px" }}
              title={ts.label}
            >
              <i className={`bi ${ts.icon}`}></i>
            </span>
            <div className="min-w-0">
              <div className="fw-semibold">
                {b.category.name}
                {abonnement && (
                  <i
                    className="bi bi-arrow-repeat text-warning ms-2"
                    title="Abonnement"
                  ></i>
                )}
                {epargne && (
                  <i
                    className="bi bi-piggy-bank text-info ms-2"
                    title="Objectif d'épargne"
                  ></i>
                )}
              </div>
              {b.label && <div className="small text-muted">{b.label}</div>}
              <div className="small text-muted d-lg-none">{accountLabel}</div>
              {type === "transfer" && b.account && !b.destinationAccount && (
                <div className="text-warning" style={{ fontSize: ".72rem" }}>
                  <i className="bi bi-exclamation-triangle me-1"></i>
                  Compte destinataire manquant
                </div>
              )}
            </div>
          </div>
        </td>
        <td className="small text-muted d-none d-lg-table-cell">{accountLabel}</td>
        <td className="text-end" style={{ minWidth: "150px" }}>
          <div
            className={`fw-semibold ${type === "income" ? "text-success" : type === "expense" ? "text-danger" : "text-primary"}`}
          >
            {type === "income" ? "+" : type === "expense" ? "−" : ""}
            {fmt(actual)} €
          </div>
          <div className="small text-muted">Prévu {fmt(planned)} €</div>
          {planned > 0 && (
            <div
              className="progress rounded-pill mt-1 ms-auto"
              style={{ height: "4px", width: "110px" }}
              title={`${pct} % du prévu`}
            >
              <div
                className={`progress-bar ${pct > 100 ? "bg-danger" : pct > 80 ? "bg-warning" : "bg-success"}`}
                style={{ width: `${Math.min(pct, 100)}%` }}
              ></div>
            </div>
          )}
          {Math.abs(variance) >= 0.005 && (
            <div
              className={`mt-1 ${variance > 0 ? "text-success" : "text-danger"}`}
              style={{ fontSize: ".72rem" }}
            >
              Écart {variance > 0 ? "+" : ""}
              {fmt(variance)} €
            </div>
          )}
        </td>
        <td className="text-end" style={{ whiteSpace: "nowrap" }}>
          <div className="d-inline-flex align-items-center gap-1">
            {b.isApproved ? (
              <span
                className="badge rounded-pill bg-success me-1"
                style={{ fontSize: ".72rem" }}
                title={b.approvedAt ? `Approuvé le ${b.approvedAt}` : undefined}
              >
                <i className="bi bi-check-circle-fill me-1"></i>Approuvé
              </span>
            ) : (
              <span
                className="badge rounded-pill bg-secondary bg-opacity-10 text-secondary border border-secondary border-opacity-25 me-1"
                style={{ fontSize: ".72rem" }}
              >
                En attente
              </span>
            )}
            {!b.isApproved ? (
              <button
                className="btn btn-success btn-action rounded-circle"
                title="Approuver → créer transaction"
                onClick={() => handleApprove(b)}
                style={iconBtnStyle}
              >
                <i className="bi bi-check-lg"></i>
              </button>
            ) : (
              <button
                className="btn btn-outline-warning btn-action rounded-circle"
                title="Annuler l'approbation"
                onClick={() => handleUnapprove(b)}
                style={iconBtnStyle}
              >
                <i className="bi bi-x-lg"></i>
              </button>
            )}
            <Link
              href={`/budget/edit/${b.id}`}
              className="btn btn-outline-primary btn-action rounded-circle"
              title="Modifier"
              style={iconBtnStyle}
            >
              <i className="bi bi-pencil"></i>
            </Link>
            {!b.isApproved && !abonnement && (
              <button
                className="btn btn-outline-danger btn-action rounded-circle"
                title="Supprimer"
                onClick={() => handleDelete(b)}
                style={iconBtnStyle}
              >
                <i className="bi bi-trash"></i>
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  const renderSubRow = (sub: (typeof subscriptions)[number], day: number | null) => {
    const ts = TYPE_STYLE[rowType({ kind: "sub", key: "", day, sub })] ?? TYPE_STYLE.expense;
    return (
      <tr key={`sub-${sub.id}`} style={{ verticalAlign: "middle" }}>
        <td style={{ borderLeft: "4px solid var(--bs-warning)", width: "84px" }}>
          {renderDate(day, false)}
        </td>
        <td>
          <div className="d-flex align-items-center gap-2">
            <span
              className={`d-inline-flex align-items-center justify-content-center rounded-circle flex-shrink-0 bg-${ts.color} bg-opacity-10 text-${ts.color}`}
              style={{ width: "32px", height: "32px" }}
              title={ts.label}
            >
              <i className={`bi ${ts.icon}`}></i>
            </span>
            <div>
              <div className="fw-semibold">
                {sub.category.name}
                <i className="bi bi-arrow-repeat text-warning ms-2" title="Abonnement"></i>
              </div>
              <div className="small text-muted">{sub.name}</div>
              <div className="small text-muted d-lg-none">{sub.account.name}</div>
            </div>
          </div>
        </td>
        <td className="small text-muted d-none d-lg-table-cell">{sub.account.name}</td>
        <td className="text-end" style={{ minWidth: "150px" }}>
          <div className="fw-semibold text-danger">−{fmt(sub.amount)} €</div>
          <div className="small text-muted">Prévu {fmt(sub.amount)} €</div>
        </td>
        <td className="text-end" style={{ whiteSpace: "nowrap" }}>
          <div className="d-inline-flex align-items-center gap-1">
            <span
              className="badge rounded-pill bg-warning bg-opacity-10 text-warning border border-warning border-opacity-25 me-1"
              style={{ fontSize: ".72rem" }}
            >
              <i className="bi bi-arrow-repeat me-1"></i>
              {frequencyLabels[sub.frequency] ?? sub.frequency}
            </span>
            <button
              className="btn btn-success btn-action rounded-circle"
              title="Approuver → créer la ligne de budget et la transaction"
              onClick={() => handleApproveSubscription(sub)}
              style={iconBtnStyle}
            >
              <i className="bi bi-check-lg"></i>
            </button>
            <Link
              href={`/budget/new?year=${year}&month=${month}${day ? `&day=${day}` : ""}&categoryId=${(sub.category as any).id}&accountId=${(sub.account as any).id}&amount=${sub.amount}&label=${encodeURIComponent(sub.name)}`}
              className="btn btn-outline-primary btn-action rounded-circle"
              title={`Créer/ajuster le budget « ${sub.category.name} » pour ce mois`}
              style={iconBtnStyle}
            >
              <i className="bi bi-pencil"></i>
            </Link>
          </div>
        </td>
      </tr>
    );
  };

  // Totaux du pied de tableau (toujours sur l'ensemble des lignes, pas sur le filtre)
  const subsTotal = subscriptionsNonBudgetees.reduce(
    (t, sub) => t + parseFloat(String(sub.amount)),
    0,
  );
  const sumBy = (type: string, field: "plannedAmount" | "actualAmount") =>
    budgets
      .filter((b) => b.category.transactionType === type)
      .reduce((t, b) => t + parseFloat(String(b[field])), 0);
  const netPlanned = sumBy("income", "plannedAmount") - sumBy("expense", "plannedAmount") - subsTotal;
  const netActual = sumBy("income", "actualAmount") - sumBy("expense", "actualAmount") - subsTotal;
  const totalVariance = budgets.reduce(
    (t, b) => t + (parseFloat(String(b.plannedAmount)) - parseFloat(String(b.actualAmount))),
    0,
  );

  return (
    <>
      {/* En-tête */}
      <div className="d-flex align-items-center justify-content-between mb-4">
        <div>
          <Link
            href="/budget"
            className="text-muted text-decoration-none small d-inline-flex align-items-center gap-1 mb-1"
          >
            <i className="bi bi-chevron-left"></i> Retour Budget {year}
          </Link>
          <h1 className="h3 mb-0 fw-bold">
            Budget —{" "}
            <span className="text-primary">
              {periodLabel.charAt(0).toUpperCase() + periodLabel.slice(1)}
            </span>
          </h1>
        </div>
        <div className="d-flex gap-2">
          <Link
            href={`/budget/new?year=${year}&month=${month}`}
            className="btn btn-primary btn-sm rounded-pill px-3"
          >
            <i className="bi bi-plus-lg me-1"></i>Nouvelle ligne
          </Link>
          <button
            className="btn btn-outline-secondary btn-sm rounded-pill px-3"
            onClick={openDuplicateModal}
          >
            <i className="bi bi-copy me-1"></i>Dupliquer depuis…
          </button>
          <button
            className="btn btn-outline-success btn-sm rounded-pill px-3"
            onClick={() => setShowFactumModal(true)}
          >
            <i className="bi bi-receipt me-1"></i>Ajouter facture de Factum
          </button>
        </div>
      </div>

      {/* Navigation */}
      <div className="card mb-4 border-0 shadow-sm rounded-3 p-3">
        <div className="d-flex align-items-center gap-3 flex-wrap">
          <div className="d-flex align-items-center gap-2">
            <label
              className="text-uppercase text-muted mb-0"
              style={{
                fontSize: ".7rem",
                letterSpacing: ".08em",
                fontWeight: 600,
              }}
            >
              Mois
            </label>
            <select
              className="form-select form-select-sm rounded-pill border-0 bg-light"
              style={{ width: "auto" }}
              value={month}
              onChange={(e) =>
                (window.location.href = `/budget/${year}/${e.target.value}`)
              }
            >
              {Object.entries(monthNames).map(([n, name]) => (
                <option key={n} value={n}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className="d-flex align-items-center gap-2">
            <label
              className="text-uppercase text-muted mb-0"
              style={{
                fontSize: ".7rem",
                letterSpacing: ".08em",
                fontWeight: 600,
              }}
            >
              Année
            </label>
            <select
              className="form-select form-select-sm rounded-pill border-0 bg-light"
              style={{ width: "auto" }}
              value={year}
              onChange={(e) =>
                (window.location.href = `/budget/${e.target.value}/${month}`)
              }
            >
              {Array.from({ length: 4 }, (_, i) => nowYear - 2 + i).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div className="ms-auto d-flex gap-2">
            <Link
              href={`/budget/${prevYear}/${prevMonth}`}
              className="btn btn-outline-secondary btn-sm rounded-circle"
              style={{
                width: "32px",
                height: "32px",
                padding: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <i className="bi bi-chevron-left"></i>
            </Link>
            <Link
              href={`/budget/${nowYear}/${nowMonth}`}
              className="btn btn-outline-primary btn-sm rounded-pill px-3"
            >
              Aujourd'hui
            </Link>
            <Link
              href={`/budget/${nextYear}/${nextMonth}`}
              className="btn btn-outline-secondary btn-sm rounded-circle"
              style={{
                width: "32px",
                height: "32px",
                padding: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <i className="bi bi-chevron-right"></i>
            </Link>
          </div>
        </div>
      </div>

      {/* Cartes comptes */}
      <div className="row g-3 mb-4">
        {accounts.map((account) => {
          const tx = txByAccount[account.id] ?? {
            credit: 0,
            debit: 0,
            subs: 0,
          };
          const net = tx.credit - tx.debit;

          const accountBudgets = budgets.filter(
            (b) => b.account?.id === account.id,
          );
          const hasAccountBudgets = accountBudgets.length > 0;
          const accountAllApproved =
            hasAccountBudgets && accountBudgets.every((b) => b.isApproved);

          const budgetPlanned =
            accountBudgets
              .filter((b) => b.category.transactionType === "income")
              .reduce((s, b) => s + parseFloat(String(b.plannedAmount)), 0) -
            accountBudgets
              .filter((b) => b.category.transactionType === "expense")
              .reduce((s, b) => s + parseFloat(String(b.plannedAmount)), 0);

          const budgetActual =
            accountBudgets
              .filter((b) => b.category.transactionType === "income")
              .reduce((s, b) => s + parseFloat(String(b.actualAmount)), 0) -
            accountBudgets
              .filter((b) => b.category.transactionType === "expense")
              .reduce((s, b) => s + parseFloat(String(b.actualAmount)), 0);

          const estimationValue = accountAllApproved
            ? budgetActual
            : budgetPlanned;
          const estimationLabel = accountAllApproved
            ? "Budget réalisé"
            : "Estimation prévue fin de mois";

          return (
            <div className="col-md-4 col-sm-6" key={account.id}>
              <div
                className="card h-100 border-0 shadow-sm rounded-3"
                style={{ overflow: "hidden" }}
              >
                <div
                  style={{ height: "4px", background: "var(--bs-primary)" }}
                ></div>
                <div className="card-body pt-3">
                  <div className="d-flex align-items-center gap-3 mb-3">
                    <div
                      className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                      style={{
                        width: "42px",
                        height: "42px",
                        background: "#e7f3ff",
                      }}
                    >
                      <i className="bi bi-piggy-bank text-primary fs-5"></i>
                    </div>
                    <div className="min-w-0 flex-grow-1">
                      <div className="d-flex align-items-center justify-content-between gap-2">
                        <div className="fw-semibold text-truncate">
                          {account.name}
                        </div>
                        {hasAccountBudgets && (
                          <div className="text-end flex-shrink-0">
                            <div
                              style={{
                                fontSize: ".62rem",
                                color: "#adb5bd",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {estimationLabel}
                            </div>
                            <span
                              className={`badge rounded-pill ${estimationValue >= 0 ? "bg-success" : "bg-danger"}`}
                              style={{ fontSize: ".72rem", fontWeight: 600 }}
                            >
                              {estimationValue > 0 ? "+" : ""}
                              {fmt(estimationValue)} €
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="small text-muted">
                        Solde :{" "}
                        <span
                          className={`fw-semibold ${account.balance < 0 ? "text-danger" : "text-dark"}`}
                        >
                          {fmt(account.balance)} {account.currency ?? "€"}
                        </span>
                      </div>
                    </div>
                  </div>
                  {tx.credit > 0 || tx.debit > 0 ? (
                    <>
                      <div className="d-flex justify-content-between small mb-1">
                        <span className="text-success d-flex align-items-center gap-1">
                          <i className="bi bi-arrow-down-circle-fill"></i>
                          Entrées
                        </span>
                        <span className="fw-semibold text-success">
                          +{fmt(tx.credit)} €
                        </span>
                      </div>
                      <div className="d-flex justify-content-between small mb-1">
                        <span className="text-danger d-flex align-items-center gap-1">
                          <i className="bi bi-arrow-up-circle-fill"></i>Sorties
                        </span>
                        <span className="fw-semibold text-danger">
                          −{fmt(tx.debit - tx.subs)} €
                        </span>
                      </div>
                      {tx.subs > 0 && (
                        <div className="d-flex justify-content-between small mb-1">
                          <span className="text-warning d-flex align-items-center gap-1">
                            <i className="bi bi-arrow-repeat"></i>Abonnements
                          </span>
                          <span className="fw-semibold text-warning">
                            −{fmt(tx.subs)} €
                          </span>
                        </div>
                      )}
                      <div className="border-top pt-2 mt-2 d-flex justify-content-between small">
                        <span className="text-muted fw-medium">
                          Net du mois
                        </span>
                        <span
                          className={`fw-bold ${net >= 0 ? "text-success" : "text-danger"}`}
                        >
                          {net > 0 ? "+" : ""}
                          {fmt(net)} €
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="text-muted small text-center py-2 bg-light rounded-2">
                      <i className="bi bi-dash-circle me-1"></i>Aucun mouvement
                      ce mois
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tableau budget (inclut les abonnements actifs, toujours visibles) */}
      {allRows.length > 0 && (
        <div className="card border-0 shadow-sm rounded-3">
          <div
            className="card-header bg-white border-bottom py-3 rounded-top-3"
            style={{ borderLeft: "4px solid var(--bs-primary)" }}
          >
            <div className="d-flex align-items-center flex-wrap gap-2">
              <div className="d-flex align-items-center me-auto">
                <i className="bi bi-clipboard-check me-2 text-primary"></i>
                <span className="fw-semibold">Budget prévisionnel</span>
                <span className="text-muted small ms-2">
                  {filtersActive
                    ? `${visibleRows.length} / ${allRows.length}`
                    : allRows.length}{" "}
                  ligne{allRows.length > 1 ? "s" : ""} · par date
                </span>
              </div>
              <div className="btn-group btn-group-sm" role="group" aria-label="Filtrer par statut">
                {(
                  [
                    ["all", "Toutes", allRows.length],
                    ["pending", "À approuver", pendingCount],
                    ["approved", "Approuvées", approvedCount],
                  ] as const
                ).map(([value, label, count]) => (
                  <button
                    key={value}
                    type="button"
                    className={`btn ${statusFilter === value ? "btn-primary" : "btn-outline-secondary"}`}
                    onClick={() => setStatusFilter(value)}
                  >
                    {label} <span className="opacity-75">{count}</span>
                  </button>
                ))}
              </div>
              <div className="btn-group btn-group-sm" role="group" aria-label="Filtrer par type">
                {(
                  [
                    ["all", "Tous types"],
                    ["income", "Recettes"],
                    ["expense", "Dépenses"],
                    ["transfer", "Virements"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`btn ${typeFilter === value ? "btn-primary" : "btn-outline-secondary"}`}
                    onClick={() => setTypeFilter(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="input-group input-group-sm mt-3">
              <span className="input-group-text bg-white">
                <i className="bi bi-search"></i>
              </span>
              <input
                type="text"
                className="form-control"
                placeholder="Rechercher : catégorie, libellé, compte, montant (120 · >100 · 50-200)…"
                aria-label="Rechercher dans les lignes du mois"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSearch("");
                }}
              />
              {search && (
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setSearch("")}
                  aria-label="Effacer la recherche"
                  title="Effacer la recherche"
                >
                  <i className="bi bi-x-lg"></i>
                </button>
              )}
            </div>
          </div>
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light">
                <tr
                  className="text-uppercase text-muted"
                  style={{ fontSize: ".7rem", letterSpacing: ".06em" }}
                >
                  <th style={{ paddingLeft: "1rem" }}>Date</th>
                  <th>Ligne</th>
                  <th className="d-none d-lg-table-cell">Compte</th>
                  <th className="text-end">Réalisé / prévu</th>
                  <th className="text-end">Statut</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center text-muted py-4">
                      <i className="bi bi-funnel me-2"></i>
                      Aucune ligne ne correspond à la recherche ou aux filtres.
                      <div className="mt-2">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary rounded-pill"
                          onClick={() => {
                            setSearch("");
                            setStatusFilter("all");
                            setTypeFilter("all");
                          }}
                        >
                          Réinitialiser
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((r) =>
                    r.kind === "budget"
                      ? renderBudgetRow(r.b, r.day)
                      : renderSubRow(r.sub, r.day),
                  )
                )}
              </tbody>
              <tfoot className="table-light">
                <tr>
                  <td colSpan={2} className="fw-semibold d-lg-none">
                    Solde net
                  </td>
                  <td colSpan={3} className="fw-semibold d-none d-lg-table-cell">
                    Solde net (recettes − dépenses)
                  </td>
                  <td className="text-end">
                    <div
                      className={`fw-bold ${netActual >= 0 ? "text-success" : "text-danger"}`}
                    >
                      {netActual > 0 ? "+" : ""}
                      {fmt(netActual)} €
                    </div>
                    <div className="small text-muted fw-normal">
                      Prévu {netPlanned > 0 ? "+" : ""}
                      {fmt(netPlanned)} € · écart {totalVariance > 0 ? "+" : ""}
                      {fmt(totalVariance)} €
                    </div>
                  </td>
                </tr>
                {filtersActive && visibleRows.length > 0 && (
                  <tr>
                    <td colSpan={2} className="small text-muted d-lg-none">
                      Sélection · {visibleRows.length}
                    </td>
                    <td colSpan={3} className="small text-muted d-none d-lg-table-cell">
                      Sélection · {visibleRows.length} ligne
                      {visibleRows.length > 1 ? "s" : ""} (recettes − dépenses)
                    </td>
                    <td className="text-end">
                      <div
                        className={`fw-semibold ${selection.actual >= 0 ? "text-success" : "text-danger"}`}
                      >
                        {selection.actual > 0 ? "+" : ""}
                        {fmt(selection.actual)} €
                      </div>
                      <div className="small text-muted fw-normal">
                        Prévu {selection.planned > 0 ? "+" : ""}
                        {fmt(selection.planned)} €
                      </div>
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {showDuplicateModal && (
        <>
          <div className="modal-backdrop fade show"></div>
          <div className="modal fade show d-block" tabIndex={-1} role="dialog">
            <div
              className="modal-dialog modal-lg modal-dialog-scrollable"
              role="document"
            >
              <div className="modal-content">
                <div className="modal-header">
                  <h5 className="modal-title">
                    <i className="bi bi-copy me-2"></i>
                    Dupliquer vers {monthNames[urlMonth]} {urlYear}
                  </h5>
                  <button
                    type="button"
                    className="btn-close"
                    onClick={() => setShowDuplicateModal(false)}
                  ></button>
                </div>
                <div className="modal-body">
                  <p className="text-muted small">
                    Choisissez le mois source, sélectionnez les lignes à
                    copier, puis cliquez sur « Ajouter ».
                  </p>
                  <div className="row g-2 mb-3">
                    <div className="col-6">
                      <label className="form-label small text-muted">
                        Année
                      </label>
                      <input
                        type="number"
                        className="form-control"
                        value={dupYear}
                        onChange={(e) =>
                          changeDupYear(parseInt(e.target.value) || dupYear)
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small text-muted">
                        Mois
                      </label>
                      <select
                        className="form-select"
                        value={dupMonth}
                        onChange={(e) => changeDupMonth(parseInt(e.target.value))}
                      >
                        {Object.entries(monthNames)
                          .map(
                            ([key, label]) =>
                              [Number(key), label] as [number, string],
                          )
                          .sort((a, b) => a[0] - b[0])
                          .map(([num, label]) => (
                            <option key={num} value={num}>
                              {label}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  {dupLoading && (
                    <div className="text-center text-muted py-4">
                      <span className="spinner-border spinner-border-sm me-2"></span>
                      Chargement…
                    </div>
                  )}

                  {dupError && (
                    <div className="alert alert-danger">
                      <i className="bi bi-exclamation-triangle-fill me-2"></i>
                      {dupError}
                    </div>
                  )}

                  {!dupLoading &&
                    !dupError &&
                    dupBudgets !== null &&
                    (dupBudgets.length === 0 ? (
                      <p className="text-muted mb-0">
                        Aucune ligne de budget pour {monthNames[dupMonth]}{" "}
                        {dupYear}.
                      </p>
                    ) : (
                      <>
                        <div className="form-check mb-2 border-bottom pb-2">
                          <input
                            type="checkbox"
                            className="form-check-input"
                            id="dup-select-all"
                            checked={dupAllSelected}
                            onChange={toggleDupSelectAll}
                          />
                          <label
                            className="form-check-label fw-semibold"
                            htmlFor="dup-select-all"
                          >
                            Tout sélectionner ({dupBudgets.length})
                          </label>
                        </div>
                        <div className="list-group">
                          {dupBudgets.map((b) => (
                            <label
                              key={b.id}
                              className="list-group-item d-flex align-items-center gap-2"
                            >
                              <input
                                type="checkbox"
                                className="form-check-input mt-0"
                                checked={dupSelected.includes(b.id)}
                                onChange={() => toggleDupSelected(b.id)}
                              />
                              <span className="flex-grow-1">
                                <span className="fw-medium">
                                  {b.category.name}
                                </span>
                                {b.label && (
                                  <span className="text-muted small">
                                    {" "}
                                    — {b.label}
                                  </span>
                                )}
                                <br />
                                <span className="text-muted small">
                                  {b.account?.name ?? "Compte non défini"}
                                </span>
                              </span>
                              <span className="fw-semibold">
                                {fmt(b.plannedAmount)} €
                              </span>
                            </label>
                          ))}
                        </div>
                      </>
                    ))}
                </div>
                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setShowDuplicateModal(false)}
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={dupSelected.length === 0 || dupSaving}
                    onClick={handleAddDuplicatedLines}
                  >
                    {dupSaving ? (
                      <>
                        <span className="spinner-border spinner-border-sm me-1"></span>
                        Ajout…
                      </>
                    ) : (
                      <>
                        <i className="bi bi-plus-lg me-1"></i>
                        Ajouter ({dupSelected.length})
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {showFactumModal && (
        <FactumInvoiceModal
          year={urlYear}
          month={urlMonth}
          monthLabel={monthNames[urlMonth] ?? ""}
          onClose={() => setShowFactumModal(false)}
          onAdded={() => {
            setShowFactumModal(false);
            fetchMonth(urlYear, urlMonth);
          }}
        />
      )}
    </>
  );
}
