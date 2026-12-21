"use client";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AccountInterface } from "../Account/Account.interface";
import type { CategoryInterface } from "../Category/Category.interface";
import type { BudgetFormProps } from "./Budget.interface";
import CategoryPicker from "../Category/CategoryPicker";
import AccountPicker from "../Account/AccountPicker";

const API = "/api";

const FREQUENCIES = [
  { value: "monthly", label: "Mensuel" },
  { value: "yearly", label: "Annuel" },
  { value: "quarterly", label: "Trimestriel" },
  { value: "occasional", label: "Occasionnel" },
] as const;

const MONTH_NAMES = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];

// Apparence selon le type de la catégorie choisie.
const TYPE_META: Record<
  string,
  { label: string; color: string; sign: string; icon: string }
> = {
  income: { label: "Recette", color: "success", sign: "+", icon: "bi-arrow-down-circle-fill" },
  expense: { label: "Dépense", color: "danger", sign: "−", icon: "bi-arrow-up-circle-fill" },
  transfer: { label: "Virement", color: "primary", sign: "⇄", icon: "bi-arrow-left-right" },
};

// ─── Helpers de date (YYYY-MM-DD, sans fuseau horaire) ──────────────────────
const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();
const toIso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

function parseIso(v: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const year = +m[1];
  const month = +m[2];
  const day = +m[3];
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > daysIn(year, month)) {
    return null;
  }
  return { year, month, day };
}

function todayIso() {
  const t = new Date();
  return toIso(t.getFullYear(), t.getMonth() + 1, t.getDate());
}

function SectionTitle({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <div className="d-flex align-items-center gap-2 mb-2">
      <i className={`bi ${icon} text-primary`}></i>
      <span className="fw-semibold">{children}</span>
    </div>
  );
}

export default function BudgetForm({
  initialData,
  title,
  currentYear = new Date().getFullYear(),
  currentMonth = new Date().getMonth() + 1,
}: BudgetFormProps) {
  const router = useRouter();
  const [grouped, setGrouped] = useState<Record<string, CategoryInterface[]>>(
    {},
  );
  const [accounts, setAccounts] = useState<AccountInterface[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [label, setLabel] = useState<string>(initialData?.label ?? "");
  const [categoryId, setCategoryId] = useState<string>("");
  const [accountId, setAccountId] = useState<string>("");
  const [destinationAccountId, setDestinationAccountId] = useState<string>("");
  const [plannedAmount, setPlannedAmount] = useState<string>(
    initialData?.plannedAmount != null ? String(initialData.plannedAmount) : "",
  );
  const [actualAmount, setActualAmount] = useState<string>(
    initialData?.actualAmount != null ? String(initialData.actualAmount) : "",
  );
  // Par défaut le réalisé = le prévu : le champ « réalisé » n'apparaît que si
  // l'utilisateur dit qu'il est différent (ou si la ligne existante l'est déjà).
  const [sameAmount, setSameAmount] = useState(
    initialData?.plannedAmount == null ||
      initialData?.actualAmount == null ||
      parseFloat(String(initialData.plannedAmount)) ===
        parseFloat(String(initialData.actualAmount)),
  );

  // ─── Date : année + mois + jour dans un seul champ ───────────────────────
  const [date, setDate] = useState<string>(() => {
    const y = initialData?.year ?? currentYear;
    const m = initialData?.month ?? currentMonth;
    const t = new Date();
    const isThisMonth = y === t.getFullYear() && m === t.getMonth() + 1;
    const d =
      initialData?.day ??
      (!initialData?.id && isThisMonth ? t.getDate() : 1);
    return toIso(y, m, Math.min(d, daysIn(y, m)));
  });
  const parsedDate = parseIso(date);
  const year = parsedDate?.year;
  const month = parsedDate?.month;

  // Flèches ‹ › : jour précédent / suivant (le passage de mois et d'année
  // se fait tout seul : 31 janvier + 1 jour = 1er février).
  const shiftDay = (delta: number) => {
    const base = parsedDate ?? parseIso(todayIso())!;
    const d = new Date(base.year, base.month - 1, base.day + delta);
    setDate(toIso(d.getFullYear(), d.getMonth() + 1, d.getDate()));
  };

  const setDayOfCurrentMonth = (which: "start" | "end") => {
    const base = parsedDate ?? parseIso(todayIso())!;
    setDate(
      toIso(base.year, base.month, which === "start" ? 1 : daysIn(base.year, base.month)),
    );
  };

  const dateSummary = parsedDate
    ? (() => {
        const txt = new Date(
          parsedDate.year,
          parsedDate.month - 1,
          parsedDate.day,
        ).toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        });
        return txt.charAt(0).toUpperCase() + txt.slice(1);
      })()
    : null;

  const isApproved = initialData?.isApproved ?? false;
  const alreadyLinkedToSubscription =
    initialData?.sourceSubscriptionId != null ||
    initialData?.sourceSubscription?.id != null;

  // ─── Conversion en abonnement ────────────────────────────────────────────
  const [showConvertForm, setShowConvertForm] = useState(false);
  const [convertFrequency, setConvertFrequency] = useState<string>("monthly");
  const [convertDayOfMonth, setConvertDayOfMonth] = useState<string>("");
  const [convertEndDate, setConvertEndDate] = useState<string>("");
  const [converting, setConverting] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);

  const handleConvertToSubscription = async () => {
    setConverting(true);
    setConvertError(null);

    try {
      const res = await fetch(
        `${API}/budget/${initialData!.id}/convert-to-subscription`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            frequency: convertFrequency,
            dayOfMonth: convertDayOfMonth ? parseInt(convertDayOfMonth) : null,
            endDate: convertEndDate || null,
          }),
        },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Erreur ${res.status}`);
      router.push("/subscriptions");
    } catch (e: any) {
      setConvertError(e.message);
    } finally {
      setConverting(false);
    }
  };

  // Pour une catégorie Virement, une seule ligne Budget porte les deux
  // comptes : "Compte" (accountId) = expéditeur (débit), "Compte
  // destinataire" (destinationAccountId) = destinataire (crédit). Le backend
  // en déduit le sens tout seul, plus besoin de le choisir manuellement.
  const selectedCategoryType = React.useMemo(() => {
    for (const [txType, cats] of Object.entries(grouped)) {
      if (cats.some((c) => String(c.id) === categoryId)) return txType;
    }
    return null;
  }, [grouped, categoryId]);
  const isTransferCategory = selectedCategoryType === "transfer";
  const typeMeta = selectedCategoryType ? TYPE_META[selectedCategoryType] : null;
  const canConvertToSubscription =
    !!initialData?.id && !isTransferCategory && !alreadyLinkedToSubscription;

  useEffect(() => {
    if (!isTransferCategory) {
      setDestinationAccountId("");
    } else if (destinationAccountId && destinationAccountId === accountId) {
      setDestinationAccountId("");
    }
  }, [isTransferCategory, accountId, destinationAccountId]);

  // Comptes avec le solde du mois sélectionné (recharge à chaque changement
  // de date vers un autre mois).
  useEffect(() => {
    if (!year || !month) return;
    let cancelled = false;
    fetch(`${API}/accounts?year=${year}&month=${month}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setAccounts(data.accounts ?? []);
      })
      .catch((e) => console.error("BudgetForm: échec du chargement des comptes", e));
    return () => {
      cancelled = true;
    };
  }, [year, month]);

  useEffect(() => {
    fetch(`${API}/categories`)
      .then((r) => r.json())
      .then((categoriesData) => {
        setGrouped(categoriesData.grouped ?? {});
        setCategoryId(
          initialData?.category?.id != null ? String(initialData.category.id)
          : initialData?.categoryId != null ? String(initialData.categoryId)
          : "",
        );
        setAccountId(
          initialData?.account?.id != null ? String(initialData.account.id)
          : initialData?.accountId != null ? String(initialData.accountId)
          : "",
        );
        setDestinationAccountId(
          initialData?.destinationAccount?.id != null ? String(initialData.destinationAccount.id)
          : initialData?.destinationAccountId != null ? String(initialData.destinationAccountId)
          : "",
        );
      });
  }, [initialData?.category?.id, initialData?.account?.id, initialData?.destinationAccount?.id, initialData?.categoryId, initialData?.accountId, initialData?.destinationAccountId]);

  // Appelé par CategoryPicker après une création rapide de catégorie : on
  // l'ajoute directement au state local pour l'afficher sans recharger la
  // liste complète depuis l'API.
  const handleCategoryCreated = (type: string, category: CategoryInterface) => {
    setGrouped((prev) => ({
      ...prev,
      [type]: [...(prev[type] ?? []), category],
    }));
  };

  const fail = (message: string) => {
    setError(message);
    setSaving(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    if (!categoryId) return fail("Veuillez choisir une catégorie.");
    if (!parsedDate) return fail("Veuillez saisir une date valide.");
    if (!accountId) return fail("Veuillez sélectionner un compte.");
    if (isTransferCategory && !destinationAccountId) {
      return fail("Veuillez sélectionner le compte destinataire pour une ligne de virement.");
    }

    const body = {
      label: label.trim() || null,
      categoryId: parseInt(categoryId),
      accountId: parseInt(accountId),
      destinationAccountId:
        isTransferCategory && destinationAccountId
          ? parseInt(destinationAccountId)
          : null,
      year: parsedDate.year,
      month: parsedDate.month,
      day: parsedDate.day,
      plannedAmount: plannedAmount,
      actualAmount: sameAmount ? plannedAmount : (actualAmount || plannedAmount),
    };

    const url = initialData?.id
      ? `${API}/budget/${initialData.id}/edit`
      : `${API}/budget/new`;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || `Erreur ${res.status}`);
      }
      const saved = await res.json();
      router.push(`/budget/${saved.year}/${saved.month}`);
    } catch (e: any) {
      fail(e.message);
    } finally {
      setSaving(false);
    }
  };

  const backHref = `/budget/${initialData?.year ?? currentYear}/${initialData?.month ?? currentMonth}`;

  return (
    <div className="row justify-content-center">
      <div className="col-lg-7 col-xl-6">
        <div className="d-flex align-items-center mb-4">
          <Link href={backHref} className="text-muted text-decoration-none me-3">
            <i className="bi bi-chevron-left"></i>
          </Link>
          <h1 className="h4 mb-0 flex-grow-1">{title}</h1>
          {canConvertToSubscription && (
            <div className="dropdown">
              <button
                type="button"
                className="btn btn-link text-muted p-1"
                data-bs-toggle="dropdown"
                aria-expanded="false"
                aria-label="Actions"
              >
                <i className="bi bi-three-dots-vertical fs-5"></i>
              </button>
              <ul className="dropdown-menu dropdown-menu-end">
                <li>
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => setShowConvertForm(true)}
                  >
                    <i className="bi bi-arrow-repeat me-2"></i>
                    Convertir en abonnement
                  </button>
                </li>
              </ul>
            </div>
          )}
        </div>

        {isApproved && (
          <div className="alert alert-warning d-flex align-items-center gap-2 mb-3">
            <i className="bi bi-lock-fill"></i>
            <span>
              Cette ligne est <strong>verrouillée</strong> car elle a été
              approuvée. Annulez d'abord l'approbation pour la modifier.
            </span>
          </div>
        )}

        {error && (
          <div className="alert alert-danger mb-3">
            <i className="bi bi-exclamation-triangle-fill me-2"></i>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* ── 1. Quoi ? ─────────────────────────────────────────────── */}
          <div className="card p-4 mb-3">
            <SectionTitle icon="bi-tag">Quoi ?</SectionTitle>
            <div className="mb-3">
              <CategoryPicker
                grouped={grouped}
                value={categoryId}
                onChange={setCategoryId}
                onCategoryCreated={handleCategoryCreated}
                disabled={isApproved}
              />
              {typeMeta && (
                <span
                  className={`badge rounded-pill mt-2 bg-${typeMeta.color} bg-opacity-10 text-${typeMeta.color}`}
                >
                  <i className={`bi ${typeMeta.icon} me-1`}></i>
                  {typeMeta.label}
                </span>
              )}
            </div>
            <div>
              <label className="form-label small text-muted mb-1" htmlFor="budget-label">
                Libellé <span className="fw-normal">(facultatif)</span>
              </label>
              <input
                id="budget-label"
                type="text"
                className="form-control"
                placeholder="Ex. Loyer, courses du week-end…"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                disabled={isApproved}
              />
            </div>
          </div>

          {/* ── 2. Combien ? ──────────────────────────────────────────── */}
          <div className="card p-4 mb-3">
            <SectionTitle icon="bi-cash-coin">Combien ?</SectionTitle>
            <div className="input-group input-group-lg">
              {typeMeta && (
                <span
                  className={`input-group-text fw-bold text-${typeMeta.color}`}
                  style={{ minWidth: "3rem", justifyContent: "center" }}
                >
                  {typeMeta.sign}
                </span>
              )}
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                className="form-control"
                placeholder="0,00"
                aria-label="Montant prévu"
                value={plannedAmount}
                onChange={(e) => setPlannedAmount(e.target.value)}
                disabled={isApproved}
                required
              />
              <span className="input-group-text">€</span>
            </div>
            <div className="form-text">Montant prévu</div>

            <div className="form-check form-switch mt-3">
              <input
                type="checkbox"
                role="switch"
                id="differentActual"
                className="form-check-input"
                checked={!sameAmount}
                onChange={(e) => setSameAmount(!e.target.checked)}
                disabled={isApproved}
              />
              <label className="form-check-label" htmlFor="differentActual">
                Le montant réalisé est différent du prévu
              </label>
            </div>

            {!sameAmount && (
              <div className="mt-3">
                <label className="form-label small text-muted mb-1">
                  Montant réalisé
                </label>
                <div className="input-group">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    className="form-control"
                    placeholder={plannedAmount || "0,00"}
                    value={actualAmount}
                    onChange={(e) => setActualAmount(e.target.value)}
                    disabled={isApproved}
                  />
                  <span className="input-group-text">€</span>
                </div>
              </div>
            )}
          </div>

          {/* ── 3. Quand ? ────────────────────────────────────────────── */}
          <div className="card p-4 mb-3">
            <SectionTitle icon="bi-calendar-event">Quand ?</SectionTitle>
            <div className="input-group">
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => shiftDay(-1)}
                disabled={isApproved}
                title="Jour précédent"
                aria-label="Jour précédent"
              >
                <i className="bi bi-chevron-left"></i>
              </button>
              <input
                type="date"
                className={`form-control text-center ${date && !parsedDate ? "is-invalid" : ""}`}
                aria-label="Date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={isApproved}
                required
              />
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => shiftDay(1)}
                disabled={isApproved}
                title="Jour suivant"
                aria-label="Jour suivant"
              >
                <i className="bi bi-chevron-right"></i>
              </button>
            </div>
            <div className="d-flex flex-wrap gap-2 mt-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-primary rounded-pill"
                onClick={() => setDate(todayIso())}
                disabled={isApproved}
              >
                Aujourd'hui
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill"
                onClick={() => setDayOfCurrentMonth("start")}
                disabled={isApproved}
              >
                Début de mois
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill"
                onClick={() => setDayOfCurrentMonth("end")}
                disabled={isApproved}
              >
                Fin de mois
              </button>
            </div>
            <div className="form-text mt-2">
              {dateSummary ? (
                <>
                  <i className="bi bi-calendar-check me-1"></i>
                  {dateSummary}
                </>
              ) : (
                <span className="text-danger">Date invalide.</span>
              )}
            </div>
          </div>

          {/* ── 4. Sur quel compte ? ──────────────────────────────────── */}
          <div className="card p-4 mb-3">
            <SectionTitle icon="bi-wallet2">
              {isTransferCategory ? "Compte expéditeur" : "Sur quel compte ?"}
            </SectionTitle>
            <AccountPicker
              accounts={accounts}
              value={accountId}
              onChange={setAccountId}
              disabled={isApproved}
              required
            />
            {year && month && (
              <div className="form-text mt-2">
                Soldes à la fin de {MONTH_NAMES[month - 1].toLowerCase()} {year}.
              </div>
            )}

            {isTransferCategory && (
              <div className="mt-4">
                <SectionTitle icon="bi-box-arrow-in-down-right">
                  Compte destinataire
                </SectionTitle>
                <AccountPicker
                  accounts={accounts.filter((a) => String(a.id) !== accountId)}
                  value={destinationAccountId}
                  onChange={setDestinationAccountId}
                  disabled={isApproved || !accountId}
                />
                <div
                  className={`form-text ${accountId && !destinationAccountId ? "text-warning mt-1" : ""}`}
                >
                  {accountId ? (
                    <>
                      {!destinationAccountId && (
                        <i className="bi bi-exclamation-triangle me-1"></i>
                      )}
                      {destinationAccountId
                        ? "Ce compte recevra le crédit lors de l'approbation."
                        : "Requis pour pouvoir approuver ce virement."}
                    </>
                  ) : (
                    "Sélectionnez d'abord le compte expéditeur ci-dessus."
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="d-flex gap-2 mt-4 mb-5">
            {!isApproved && (
              <button
                type="submit"
                className="btn btn-primary btn-lg flex-grow-1 flex-sm-grow-0 px-4"
                disabled={saving}
              >
                {saving ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2"></span>
                    Enregistrement…
                  </>
                ) : (
                  <>
                    <i className="bi bi-check-lg me-2"></i>
                    {initialData?.id ? "Enregistrer" : "Ajouter la ligne"}
                  </>
                )}
              </button>
            )}
            <Link href={backHref} className="btn btn-lg btn-outline-secondary">
              {isApproved ? "Retour" : "Annuler"}
            </Link>
          </div>
        </form>

        {canConvertToSubscription && showConvertForm && (
          <div className="card p-4 mt-3">
            <h2 className="h6 mb-3">Convertir cette ligne en abonnement</h2>
            <p className="text-muted small">
              Un nouvel abonnement sera créé avec la même catégorie, le même
              compte et le même montant prévu. Cette ligne restera liée à
              l'abonnement pour ne pas être dupliquée lors des prochaines
              synchronisations.
            </p>

            {convertError && (
              <div className="alert alert-danger mb-3">
                <i className="bi bi-exclamation-triangle-fill me-2"></i>
                {convertError}
              </div>
            )}

            <div className="mb-3">
              <label className="form-label d-block">Fréquence</label>
              <div className="d-flex flex-wrap gap-2">
                {FREQUENCIES.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    className={`btn btn-sm ${convertFrequency === f.value ? "btn-primary" : "btn-outline-secondary"}`}
                    onClick={() => setConvertFrequency(f.value)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="row g-3 mb-3">
              <div className="col-6">
                <label className="form-label">Jour du mois</label>
                <input
                  type="number"
                  className="form-control"
                  min="1"
                  max="28"
                  value={convertDayOfMonth}
                  onChange={(e) => setConvertDayOfMonth(e.target.value)}
                />
              </div>
              <div className="col-6">
                <label className="form-label">Date de fin</label>
                <input
                  type="date"
                  className="form-control"
                  value={convertEndDate}
                  onChange={(e) => setConvertEndDate(e.target.value)}
                />
              </div>
            </div>

            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-primary"
                disabled={converting}
                onClick={handleConvertToSubscription}
              >
                {converting ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-1"></span>
                    Conversion…
                  </>
                ) : (
                  <>
                    <i className="bi bi-check-lg me-1"></i>Créer l'abonnement
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary"
                disabled={converting}
                onClick={() => setShowConvertForm(false)}
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
