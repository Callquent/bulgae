"use client";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AccountInterface } from "../Account/Account.interface";
import type { CategoryInterface } from "../Category/Category.interface";
import type { SubscriptionFormProps } from "./Subscription.interface";
import CategoryPicker from "../Category/CategoryPicker";
import AccountPicker from "../Account/AccountPicker";

const API = "/api";

const FREQUENCIES = [
  { value: "monthly", label: "Mensuel", icon: "bi-calendar-month" },
  { value: "quarterly", label: "Trimestriel", icon: "bi-calendar3" },
  { value: "yearly", label: "Annuel", icon: "bi-calendar-heart" },
  { value: "occasional", label: "Occasionnel", icon: "bi-1-circle" },
] as const;

const QUICK_DAYS = [1, 5, 10, 15, 20, 25, 28];

const fmtEuro = (n: number) =>
  new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);

const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();
const todayIso = () => {
  const t = new Date();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
};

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

const longDate = (d: Date) =>
  d.toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/**
 * Prochaines échéances (même logique que le serveur : mensuel = tous les mois,
 * trimestriel = tous les 3 mois, annuel = tous les 12 mois, occasionnel = une
 * seule fois, le mois de la date de début). Le jour est le « jour du mois »
 * saisi, sinon celui de la date de début, ramené à la fin du mois si besoin.
 */
function nextDueDates(
  startIso: string,
  frequency: string,
  endIso: string,
  dayOfMonth: number | null,
  count = 3,
): Date[] {
  const s = parseIso(startIso);
  if (!s) return [];
  const e = endIso ? parseIso(endIso) : null;
  const wanted = dayOfMonth ?? s.day;
  const step = frequency === "quarterly" ? 3 : frequency === "yearly" ? 12 : 1;
  const t = new Date();
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  const out: Date[] = [];

  for (let i = 0; i < 600 && out.length < count; i += 1) {
    if (frequency === "occasional" && i > 0) break;
    if (i % step !== 0) continue;
    const idx = s.month - 1 + i;
    const y = s.year + Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    if (e && new Date(e.year, e.month - 1, e.day) < new Date(y, m - 1, 1)) break;
    const date = new Date(y, m - 1, Math.min(wanted, daysIn(y, m)));
    if (date >= today) out.push(date);
  }
  return out;
}

function SectionTitle({
  icon,
  children,
}: {
  icon: string;
  children: React.ReactNode;
}) {
  return (
    <div className="d-flex align-items-center gap-2 mb-3">
      <i className={`bi ${icon} text-primary`}></i>
      <span className="fw-semibold">{children}</span>
    </div>
  );
}

export default function SubscriptionForm({
  initialData,
  title,
}: SubscriptionFormProps) {
  const router = useRouter();
  const isEdit = !!initialData?.id;
  const [accounts, setAccounts] = useState<AccountInterface[]>([]);
  const [grouped, setGrouped] = useState<Record<string, CategoryInterface[]>>({});

  const [name, setName] = useState<string>(initialData?.name ?? "");
  const [accountId, setAccountId] = useState<string>(
    initialData?.accountId != null ? String(initialData.accountId) : "",
  );
  const [categoryId, setCategoryId] = useState<string>(
    initialData?.categoryId != null ? String(initialData.categoryId) : "",
  );
  const [amount, setAmount] = useState<string>(
    initialData?.amount != null ? String(initialData.amount) : "",
  );
  const [status, setStatus] = useState<string>(initialData?.status ?? "active");
  const [frequency, setFrequency] = useState<string>(
    initialData?.frequency ?? "monthly",
  );
  const [startDate, setStartDate] = useState<string>(
    initialData?.startDate ?? todayIso(),
  );
  const [hasEnd, setHasEnd] = useState<boolean>(!!initialData?.endDate);
  const [endDate, setEndDate] = useState<string>(initialData?.endDate ?? "");
  const [dayOfMonth, setDayOfMonth] = useState<string>(
    initialData?.dayOfMonth != null ? String(initialData.dayOfMonth) : "",
  );
  const [notes, setNotes] = useState<string>(initialData?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setAccountId(
      initialData?.accountId != null ? String(initialData.accountId) : "",
    );
    setCategoryId(
      initialData?.categoryId != null ? String(initialData.categoryId) : "",
    );
    setStatus(initialData?.status ?? "active");
    setFrequency(initialData?.frequency ?? "monthly");
  }, [initialData?.accountId, initialData?.categoryId, initialData?.status, initialData?.frequency]);

  useEffect(() => {
    Promise.all([
      fetch(`${API}/accounts`).then((r) => r.json()),
      fetch(`${API}/categories`).then((r) => r.json()),
    ]).then(([accountsData, categoriesData]) => {
      setAccounts(accountsData.accounts ?? []);
      setGrouped(categoriesData.grouped ?? {});
    });
  }, []);

  const handleCategoryCreated = (type: string, category: CategoryInterface) => {
    setGrouped((prev) => ({
      ...prev,
      [type]: [...(prev[type] ?? []), category],
    }));
  };

  // ─── Valeurs dérivées ────────────────────────────────────────────────────
  const start = parseIso(startDate);
  const dayNumber = dayOfMonth ? parseInt(dayOfMonth) : null;
  const effectiveDay = dayNumber ?? start?.day ?? null;
  const amountNumber = parseFloat(amount);
  const hasAmount = !Number.isNaN(amountNumber);
  const upcoming = nextDueDates(startDate, frequency, hasEnd ? endDate : "", dayNumber);

  // Équivalence mensuelle / annuelle pour comparer les abonnements entre eux.
  let equivalent: string | null = null;
  if (hasAmount) {
    if (frequency === "monthly") equivalent = `Soit ${fmtEuro(amountNumber * 12)} € par an`;
    if (frequency === "quarterly") equivalent = `Soit ${fmtEuro(amountNumber / 3)} € par mois (${fmtEuro(amountNumber * 4)} € par an)`;
    if (frequency === "yearly") equivalent = `Soit ${fmtEuro(amountNumber / 12)} € par mois`;
  }

  const monthName = start
    ? new Date(start.year, start.month - 1, 1).toLocaleDateString("fr-FR", { month: "long" })
    : "";
  let summary: string | null = null;
  if (effectiveDay) {
    if (frequency === "monthly") summary = `Prélevé le ${effectiveDay} de chaque mois.`;
    if (frequency === "quarterly") summary = `Prélevé le ${effectiveDay}, tous les 3 mois.`;
    if (frequency === "yearly" && start) summary = `Prélevé chaque année le ${effectiveDay} ${monthName}.`;
    if (frequency === "occasional" && start) summary = `Prélevé une seule fois, le ${effectiveDay} ${monthName} ${start.year}.`;
  }

  const fail = (message: string) => {
    setError(message);
    setSaving(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    if (!name.trim()) return fail("Veuillez saisir un nom.");
    if (!categoryId) return fail("Veuillez choisir une catégorie.");
    if (!accountId) return fail("Veuillez sélectionner un compte.");
    if (!start) return fail("Veuillez saisir une date de début valide.");
    if (hasEnd && endDate && endDate < startDate) {
      return fail("La date de fin doit être postérieure à la date de début.");
    }
    if (dayNumber !== null && (dayNumber < 1 || dayNumber > 31)) {
      return fail("Le jour du mois doit être compris entre 1 et 31.");
    }

    const body = {
      name: name.trim(),
      accountId: parseInt(accountId),
      categoryId: parseInt(categoryId),
      amount,
      frequency,
      startDate,
      endDate: hasEnd && endDate ? endDate : null,
      dayOfMonth: dayNumber,
      status,
      notes: notes.trim() || null,
    };

    const url = isEdit
      ? `${API}/subscriptions/${initialData!.id}/edit`
      : `${API}/subscriptions/new`;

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
      router.push("/subscriptions");
    } catch (e: any) {
      fail(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="row justify-content-center">
      <div className="col-lg-7 col-xl-6">
        <div className="d-flex align-items-center mb-4">
          <Link
            href="/subscriptions"
            className="text-muted text-decoration-none me-3"
            aria-label="Retour aux abonnements"
          >
            <i className="bi bi-chevron-left"></i>
          </Link>
          <h1 className="h4 mb-0 flex-grow-1">{title}</h1>
          <div className="form-check form-switch mb-0">
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              id="statusSwitch"
              checked={status === "active"}
              onChange={(e) => setStatus(e.target.checked ? "active" : "inactive")}
              style={{ width: "2.5em", height: "1.25em", cursor: "pointer" }}
            />
            <label
              className={`form-check-label fw-semibold ms-1 ${status === "active" ? "text-success" : "text-secondary"}`}
              htmlFor="statusSwitch"
            >
              {status === "active" ? "Actif" : "Inactif"}
            </label>
          </div>
        </div>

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
              <label className="form-label small text-muted mb-1" htmlFor="sub-name">
                Nom de l'abonnement
              </label>
              <input
                id="sub-name"
                type="text"
                className="form-control"
                placeholder="Ex. Netflix, loyer, assurance auto…"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus={!isEdit}
                required
              />
            </div>
            <div>
              <label className="form-label small text-muted mb-1">Catégorie</label>
              <CategoryPicker
                grouped={grouped}
                value={categoryId}
                onChange={setCategoryId}
                onCategoryCreated={handleCategoryCreated}
              />
            </div>
          </div>

          {/* ── 2. Combien ? ──────────────────────────────────────────── */}
          <div className="card p-4 mb-3">
            <SectionTitle icon="bi-cash-coin">Combien et à quelle fréquence ?</SectionTitle>
            <div className="input-group input-group-lg">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                className="form-control"
                placeholder="0,00"
                aria-label="Montant"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
              <span className="input-group-text">€</span>
            </div>

            <div className="btn-group w-100 mt-3 flex-wrap" role="group" aria-label="Fréquence">
              {FREQUENCIES.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  className={`btn btn-sm ${frequency === f.value ? "btn-primary" : "btn-outline-secondary"}`}
                  onClick={() => setFrequency(f.value)}
                >
                  <i className={`bi ${f.icon} me-1`}></i>
                  {f.label}
                </button>
              ))}
            </div>
            {equivalent && (
              <div className="form-text mt-2">
                <i className="bi bi-calculator me-1"></i>
                {equivalent}
              </div>
            )}
          </div>

          {/* ── 3. Quand ? ────────────────────────────────────────────── */}
          <div className="card p-4 mb-3">
            <SectionTitle icon="bi-calendar-event">Quand ?</SectionTitle>

            <div className="mb-3">
              <label className="form-label small text-muted mb-1" htmlFor="sub-start">
                {frequency === "occasional" ? "Date du prélèvement" : "Date de début"}
              </label>
              <input
                id="sub-start"
                type="date"
                className="form-control"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label small text-muted mb-1" htmlFor="sub-day">
                Jour de prélèvement dans le mois{" "}
                <span className="fw-normal">
                  (par défaut : le jour de la date de début
                  {start ? `, le ${start.day}` : ""})
                </span>
              </label>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <input
                  id="sub-day"
                  type="number"
                  inputMode="numeric"
                  className="form-control"
                  style={{ width: "5.5rem" }}
                  min={1}
                  max={31}
                  placeholder={start ? String(start.day) : "—"}
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(e.target.value)}
                />
                {QUICK_DAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`btn btn-sm rounded-pill ${dayNumber === d ? "btn-primary" : "btn-outline-secondary"}`}
                    onClick={() => setDayOfMonth(dayNumber === d ? "" : String(d))}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <div className="form-text">
                Si le mois est plus court (ex. 31 en avril), le dernier jour du mois est utilisé.
              </div>
            </div>

            {frequency !== "occasional" && (
              <div className="mb-1">
                <div className="form-check form-switch">
                  <input
                    type="checkbox"
                    role="switch"
                    className="form-check-input"
                    id="hasEnd"
                    checked={hasEnd}
                    onChange={(e) => {
                      setHasEnd(e.target.checked);
                      if (!e.target.checked) setEndDate("");
                    }}
                  />
                  <label className="form-check-label" htmlFor="hasEnd">
                    L'abonnement a une date de fin
                  </label>
                </div>
                {hasEnd && (
                  <input
                    type="date"
                    className="form-control mt-2"
                    aria-label="Date de fin"
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                )}
              </div>
            )}

            {(summary || upcoming.length > 0) && (
              <div className="rounded-3 bg-light p-3 mt-3 small">
                {summary && (
                  <div className="fw-medium">
                    <i className="bi bi-calendar-check text-primary me-2"></i>
                    {summary}
                  </div>
                )}
                {upcoming.length > 0 && (
                  <div className="mt-2 text-muted">
                    Prochaines échéances :
                    <div className="d-flex flex-wrap gap-2 mt-1">
                      {upcoming.map((d) => (
                        <span
                          key={d.toISOString()}
                          className="badge rounded-pill bg-white text-body border fw-normal"
                        >
                          {longDate(d)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── 4. Compte ─────────────────────────────────────────────── */}
          <div className="card p-4 mb-3">
            <SectionTitle icon="bi-wallet2">Sur quel compte ?</SectionTitle>
            <AccountPicker
              accounts={accounts}
              value={accountId}
              onChange={setAccountId}
              required
            />
          </div>

          {/* ── 5. Notes ──────────────────────────────────────────────── */}
          <div className="card p-4 mb-3">
            <SectionTitle icon="bi-sticky">Notes (facultatif)</SectionTitle>
            <textarea
              className="form-control"
              rows={2}
              placeholder="Numéro de contrat, date de résiliation possible…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="d-flex gap-2 mt-4 mb-5">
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
                  {isEdit ? "Enregistrer" : "Ajouter l'abonnement"}
                </>
              )}
            </button>
            <Link href="/subscriptions" className="btn btn-lg btn-outline-secondary">
              Annuler
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
