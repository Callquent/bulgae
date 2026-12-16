"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import type { SubscriptionInterface } from "./Subscription.interface";

const freqLabels: Record<string, string> = {
  monthly: "Mensuel",
  yearly: "Annuel",
  quarterly: "Trimestriel",
  occasional: "Occasionnel",
};

const iconBtnStyle: React.CSSProperties = {
  width: "30px",
  height: "30px",
  padding: 0,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
};

function formatNumber(num: number) {
  return new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function formatDate(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("fr-FR");
}

/** Équivalent mensuel d'un abonnement (l'occasionnel n'est pas récurrent). */
function monthlyCost(s: SubscriptionInterface) {
  const amount = parseFloat(s.amount);
  if (s.frequency === "monthly") return amount;
  if (s.frequency === "yearly") return amount / 12;
  if (s.frequency === "quarterly") return amount / 3;
  return 0;
}

/** Jour de prélèvement : « jour du mois » saisi, sinon jour de la date de début. */
function dueDay(s: SubscriptionInterface): number | null {
  if (s.dayOfMonth) return s.dayOfMonth;
  if (!s.startDate) return null;
  const d = parseInt(s.startDate.slice(8, 10));
  return Number.isNaN(d) ? null : d;
}

/** Pastille « jour de prélèvement » : numéro du jour + rappel de la périodicité. */
function DueChip({ sub }: { sub: SubscriptionInterface }) {
  const day = dueDay(sub);
  if (day === null) return <span className="text-muted">—</span>;

  const start = sub.startDate ? new Date(sub.startDate) : null;
  const startMonth = start
    ? start.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" })
    : "";
  let caption = "chaque mois";
  if (sub.frequency === "quarterly") caption = "trimestre";
  if (sub.frequency === "yearly") caption = startMonth;
  if (sub.frequency === "occasional" && start) {
    caption = `${startMonth} ${start.getUTCFullYear()}`;
  }

  return (
    <div
      className="text-center rounded-3 border bg-light px-2 py-1 d-inline-block"
      style={{ minWidth: "64px", lineHeight: 1.1 }}
      title={`Prélevé le ${day}${sub.frequency === "monthly" ? " de chaque mois" : ""}`}
    >
      <div className="text-uppercase text-muted" style={{ fontSize: ".6rem" }}>
        {caption}
      </div>
      <div className="fw-bold">{day}</div>
    </div>
  );
}

const API = "/api";

type SortKey = "day" | "name" | "amount";

export default function SubscriptionList() {
  const [subscriptions, setSubscriptions] = useState<SubscriptionInterface[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("day");
  const [showInactive, setShowInactive] = useState(false);

  const fetchSubscriptions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API}/subscriptions`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Erreur ${res.status}`);
      const data = await res.json();
      setSubscriptions(data.subscriptions);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSubscriptions();
  }, [fetchSubscriptions]);

  const handleToggle = async (sub: SubscriptionInterface) => {
    // Désactiver supprime les lignes de budget non approuvées générées par
    // l'abonnement : on demande confirmation avant.
    if (
      sub.status === "active" &&
      !window.confirm(
        `Désactiver « ${sub.name} » ? Ses lignes de budget non approuvées seront retirées.`,
      )
    )
      return;
    await fetch(`${API}/subscriptions/${sub.id}/toggle`, { method: "POST" });
    fetchSubscriptions();
  };

  const handleDelete = async (sub: SubscriptionInterface) => {
    if (!window.confirm(`Supprimer « ${sub.name} » ?`)) return;
    await fetch(`${API}/subscriptions/${sub.id}/delete`, { method: "POST" });
    fetchSubscriptions();
  };

  if (loading)
    return (
      <div className="d-flex justify-content-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Chargement…</span>
        </div>
      </div>
    );

  if (error)
    return (
      <div className="alert alert-danger d-flex align-items-center gap-2">
        <i className="bi bi-exclamation-triangle-fill"></i>
        Impossible de charger les abonnements : {error}
        <button
          className="btn btn-sm btn-outline-danger ms-auto"
          onClick={fetchSubscriptions}
        >
          Réessayer
        </button>
      </div>
    );

  if (subscriptions.length === 0)
    return (
      <div className="card p-5 text-center">
        <i className="bi bi-arrow-repeat fs-1 text-muted mb-2"></i>
        <p className="text-muted mb-3">Aucun abonnement pour le moment.</p>
        <div>
          <Link href="/subscriptions/new" className="btn btn-primary rounded-pill px-4">
            <i className="bi bi-plus-lg me-1"></i>Ajouter un abonnement
          </Link>
        </div>
      </div>
    );

  const allActive = subscriptions.filter((s) => s.status === "active");
  const allInactive = subscriptions.filter((s) => s.status === "inactive");
  const monthlyTotal = allActive.reduce((sum, s) => sum + monthlyCost(s), 0);

  const q = search.trim().toLowerCase();
  const matches = (s: SubscriptionInterface) =>
    !q ||
    s.name.toLowerCase().includes(q) ||
    s.category.name.toLowerCase().includes(q) ||
    s.account.name.toLowerCase().includes(q);
  const sorter = (a: SubscriptionInterface, b: SubscriptionInterface) => {
    if (sort === "name") return a.name.localeCompare(b.name, "fr");
    if (sort === "amount") return parseFloat(b.amount) - parseFloat(a.amount);
    return (
      (dueDay(a) ?? 99) - (dueDay(b) ?? 99) || a.name.localeCompare(b.name, "fr")
    );
  };
  const active = allActive.filter(matches).sort(sorter);
  const inactive = allInactive.filter(matches).sort(sorter);

  const stats = [
    {
      icon: "bi-calendar-month",
      color: "primary",
      label: "Coût mensuel estimé",
      value: `${formatNumber(monthlyTotal)} €`,
    },
    {
      icon: "bi-calendar3",
      color: "info",
      label: "Coût annuel estimé",
      value: `${formatNumber(monthlyTotal * 12)} €`,
    },
    {
      icon: "bi-check-circle",
      color: "success",
      label: "Abonnements actifs",
      value: String(allActive.length),
      hint: allInactive.length > 0 ? `${allInactive.length} inactif${allInactive.length > 1 ? "s" : ""}` : undefined,
    },
  ];

  return (
    <>
      <div className="row g-3 mb-4">
        {stats.map((st) => (
          <div className="col-sm-4" key={st.label}>
            <div className="card border-0 shadow-sm rounded-3 p-3 h-100">
              <div className="d-flex align-items-center gap-3">
                <span
                  className={`d-inline-flex align-items-center justify-content-center rounded-circle bg-${st.color} bg-opacity-10 text-${st.color}`}
                  style={{ width: "42px", height: "42px" }}
                >
                  <i className={`bi ${st.icon} fs-5`}></i>
                </span>
                <div>
                  <div
                    className="text-uppercase text-muted"
                    style={{ fontSize: ".68rem", letterSpacing: ".06em" }}
                  >
                    {st.label}
                  </div>
                  <div className="fs-5 fw-bold">
                    {st.value}
                    {st.hint && (
                      <span className="text-muted fw-normal small ms-2">{st.hint}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Recherche + tri */}
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="input-group input-group-sm" style={{ maxWidth: "320px" }}>
          <span className="input-group-text bg-white">
            <i className="bi bi-search"></i>
          </span>
          <input
            type="search"
            className="form-control"
            placeholder="Rechercher (nom, catégorie, compte)…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="btn-group btn-group-sm ms-auto" role="group" aria-label="Trier">
          {(
            [
              ["day", "Par jour"],
              ["name", "Par nom"],
              ["amount", "Par montant"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`btn ${sort === value ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => setSort(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Actifs */}
      <div className="card border-0 shadow-sm rounded-3 mb-4">
        <div
          className="card-header bg-white py-3 rounded-top-3"
          style={{ borderLeft: "4px solid var(--bs-success)" }}
        >
          <span className="fw-semibold">Actifs</span>
          <span className="badge bg-success ms-2">{active.length}</span>
        </div>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th style={{ paddingLeft: "1rem" }}>Jour</th>
                <th>Abonnement</th>
                <th>Fréquence</th>
                <th className="text-end">Montant</th>
                <th className="d-none d-lg-table-cell">Période</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {active.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-muted text-center py-4">
                    {q ? "Aucun abonnement ne correspond à la recherche." : "Aucun abonnement actif."}
                  </td>
                </tr>
              ) : (
                active.map((sub) => (
                  <tr key={sub.id}>
                    <td style={{ paddingLeft: "1rem", width: "90px" }}>
                      <DueChip sub={sub} />
                    </td>
                    <td>
                      <div className="fw-semibold">{sub.name}</div>
                      <div className="small text-muted">
                        {sub.category.name} · {sub.account.name}
                      </div>
                      <div className="small text-muted d-lg-none">
                        {formatDate(sub.startDate)} → {formatDate(sub.endDate) ?? "∞"}
                      </div>
                    </td>
                    <td>
                      <span className="badge rounded-pill bg-light text-dark border fw-normal">
                        {freqLabels[sub.frequency] ?? sub.frequency}
                      </span>
                    </td>
                    <td className="text-end">
                      <div className="fw-semibold">
                        {formatNumber(parseFloat(sub.amount))} €
                      </div>
                      {(sub.frequency === "yearly" || sub.frequency === "quarterly") && (
                        <div className="small text-muted">
                          ≈ {formatNumber(monthlyCost(sub))} € / mois
                        </div>
                      )}
                    </td>
                    <td className="text-muted small d-none d-lg-table-cell">
                      {formatDate(sub.startDate)} → {formatDate(sub.endDate) ?? "∞"}
                    </td>
                    <td className="text-end" style={{ whiteSpace: "nowrap" }}>
                      <Link
                        href={`/subscriptions/edit/${sub.id}`}
                        className="btn btn-outline-primary btn-action rounded-circle me-1"
                        style={iconBtnStyle}
                        title="Modifier"
                      >
                        <i className="bi bi-pencil"></i>
                      </Link>
                      <button
                        onClick={() => handleToggle(sub)}
                        className="btn btn-outline-warning btn-action rounded-circle me-1"
                        style={iconBtnStyle}
                        title="Désactiver"
                      >
                        <i className="bi bi-pause"></i>
                      </button>
                      <button
                        onClick={() => handleDelete(sub)}
                        className="btn btn-outline-danger btn-action rounded-circle"
                        style={iconBtnStyle}
                        title="Supprimer"
                      >
                        <i className="bi bi-trash"></i>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {active.length > 0 && (
              <tfoot className="table-light">
                <tr>
                  <td colSpan={3} className="fw-semibold">
                    Total mensuel estimé{q ? " (sélection)" : ""}
                  </td>
                  <td className="text-end fw-bold">
                    {formatNumber(active.reduce((t, s) => t + monthlyCost(s), 0))} €
                  </td>
                  <td colSpan={2} className="d-none d-lg-table-cell"></td>
                  <td className="d-lg-none"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Inactifs (repliés par défaut) */}
      {allInactive.length > 0 && (
        <div className="card border-0 shadow-sm rounded-3">
          <button
            type="button"
            className="card-header bg-white py-3 rounded-3 border-0 d-flex align-items-center text-start w-100"
            style={{ borderLeft: "4px solid var(--bs-secondary)" }}
            onClick={() => setShowInactive((v) => !v)}
            aria-expanded={showInactive}
          >
            <span className="fw-semibold text-muted">Inactifs</span>
            <span className="badge bg-secondary ms-2">{allInactive.length}</span>
            <i
              className={`bi ${showInactive ? "bi-chevron-up" : "bi-chevron-down"} ms-auto text-muted`}
            ></i>
          </button>
          {showInactive && (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th style={{ paddingLeft: "1rem" }}>Abonnement</th>
                    <th>Fréquence</th>
                    <th className="text-end">Montant</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody className="text-muted">
                  {inactive.map((sub) => (
                    <tr key={sub.id}>
                      <td style={{ paddingLeft: "1rem" }}>
                        <div>{sub.name}</div>
                        <div className="small">
                          {sub.category.name} · {sub.account.name}
                        </div>
                      </td>
                      <td>{freqLabels[sub.frequency] ?? sub.frequency}</td>
                      <td className="text-end">
                        {formatNumber(parseFloat(sub.amount))} €
                      </td>
                      <td className="text-end" style={{ whiteSpace: "nowrap" }}>
                        <Link
                          href={`/subscriptions/edit/${sub.id}`}
                          className="btn btn-outline-secondary btn-action rounded-circle me-1"
                          style={iconBtnStyle}
                          title="Modifier"
                        >
                          <i className="bi bi-pencil"></i>
                        </Link>
                        <button
                          onClick={() => handleToggle(sub)}
                          className="btn btn-outline-success btn-action rounded-circle me-1"
                          style={iconBtnStyle}
                          title="Réactiver"
                        >
                          <i className="bi bi-play"></i>
                        </button>
                        <button
                          onClick={() => handleDelete(sub)}
                          className="btn btn-outline-danger btn-action rounded-circle"
                          style={iconBtnStyle}
                          title="Supprimer"
                        >
                          <i className="bi bi-trash"></i>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
