"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import "../styles/sidebar.css";

interface SidebarProps {
  onSearch?: (query: string) => void;
}

interface NavItem {
  name: string;
  href: string;
  icon: string;
  exact?: boolean;
}

// Toutes les entrées sont visibles en permanence (8 entrées seulement : les
// sections repliables ajoutaient des clics sans gain de place).
// Logique des sections : ce que je consulte (vue d'ensemble), ce que j'anticipe
// (planification), ce que j'analyse, et le paramétrage.
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Vue d'ensemble",
    items: [
      { name: "Tableau de bord", href: "/",             icon: "bi-house", exact: true },
      { name: "Budget",          href: "/budget",       icon: "bi-calendar3" },
      { name: "Transactions",    href: "/transactions", icon: "bi-list-ul" },
    ],
  },
  {
    label: "Planification",
    items: [
      { name: "Abonnements", href: "/subscriptions", icon: "bi-arrow-repeat" },
      { name: "Épargne",     href: "/savings",       icon: "bi-piggy-bank" },
    ],
  },
  {
    label: "Analyse",
    items: [
      { name: "Statistiques", href: "/statistics", icon: "bi-graph-up-arrow" },
    ],
  },
  {
    label: "Réglages",
    items: [
      { name: "Comptes",    href: "/accounts",   icon: "bi-bank" },
      { name: "Catégories", href: "/categories", icon: "bi-tags" },
    ],
  },
];

// Barre mobile : 4 entrées principales + « Plus », qui ouvre un panneau avec
// toutes les autres pages (avant, Statistiques, Épargne et Catégories n'étaient
// pas accessibles sur mobile).
const MOBILE_HREFS = ["/", "/budget", "/transactions", "/subscriptions"];
const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);
const MOBILE_ITEMS = ALL_ITEMS.filter((i) => MOBILE_HREFS.includes(i.href));
const MORE_ITEMS = ALL_ITEMS.filter((i) => !MOBILE_HREFS.includes(i.href));
const HIDDEN_KEY = "sidebar-hidden";

export default function Sidebar({ onSearch }: SidebarProps) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  // Sidebar masquée (desktop) : choix mémorisé dans le navigateur.
  const [hidden, setHidden] = useState(false);
  // Date lue côté client uniquement (évite un décalage serveur/client).
  const [today, setToday] = useState<{ y: number; m: number } | null>(null);

  useEffect(() => {
    const d = new Date();
    setToday({ y: d.getFullYear(), m: d.getMonth() + 1 });
    try {
      setHidden(window.localStorage.getItem(HIDDEN_KEY) === "1");
    } catch {
      /* stockage indisponible : la sidebar reste visible */
    }
  }, []);

  // Classe sur <body> : le contenu laisse la place au bouton « afficher ».
  useEffect(() => {
    document.body.classList.toggle("sb-collapsed", hidden);
    return () => document.body.classList.remove("sb-collapsed");
  }, [hidden]);

  const toggleSidebar = (next: boolean) => {
    setHidden(next);
    try {
      window.localStorage.setItem(HIDDEN_KEY, next ? "1" : "0");
    } catch {
      /* ignoré */
    }
  };

  // Le panneau « Plus » se ferme à chaque navigation et avec Échap.
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  const monthHref = today ? `/budget/${today.y}/${today.m}` : "/budget";
  const monthLabel = today
    ? new Date(today.y, today.m - 1, 1).toLocaleDateString("fr-FR", {
        month: "long",
        year: "numeric",
      })
    : "";
  const moreActive = MORE_ITEMS.some((i) => isActive(i));

  return (
    <>
      {/* ── Sidebar (desktop) ─────────────────────────────────── */}
      {hidden && (
        <button
          type="button"
          className="sb-reopen d-none d-md-flex"
          onClick={() => toggleSidebar(false)}
          aria-label="Afficher le menu"
          aria-controls="app-sidebar"
          aria-expanded={false}
          title="Afficher le menu"
        >
          <i className="bi bi-layout-sidebar"></i>
        </button>
      )}
      {!hidden && (
      <aside
        id="app-sidebar"
        className="sb d-none d-md-flex flex-column"
        aria-label="Navigation principale"
      >
        <div className="sb-logo">
          <Link href="/" className="sb-brand">
            <span className="sb-logo-mark">
              <i className="bi bi-wallet2"></i>
            </span>
            <span>Budget</span>
          </Link>
          <button
            type="button"
            className="sb-hide"
            onClick={() => toggleSidebar(true)}
            aria-label="Masquer le menu"
            aria-controls="app-sidebar"
            aria-expanded={true}
            title="Masquer le menu"
          >
            <i className="bi bi-chevron-double-left"></i>
          </button>
        </div>

        <div className="sb-top">
          <button type="button" className="sb-ai" onClick={() => onSearch?.("")}>
            <i className="bi bi-stars"></i>
            <span>Assistant IA</span>
          </button>

          <div className="sb-shortcuts">
            <Link
              href={monthHref}
              className={`sb-shortcut ${today && pathname === monthHref ? "active" : ""}`}
              title={monthLabel ? `Budget de ${monthLabel}` : "Mois en cours"}
            >
              <i className="bi bi-calendar-check"></i>
              <span>Ce mois-ci</span>
            </Link>
            <Link href="/budget/new" className="sb-shortcut" title="Nouvelle ligne de budget">
              <i className="bi bi-plus-circle"></i>
              <span>Nouvelle ligne</span>
            </Link>
          </div>
        </div>

        <nav className="sb-nav" aria-label="Menu">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="sb-label">{group.label}</div>
              <ul className="sb-list">
                {group.items.map((item) => {
                  const active = isActive(item);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={`sb-item ${active ? "active" : ""}`}
                        aria-current={active ? "page" : undefined}
                      >
                        <i className={`bi ${item.icon}`}></i>
                        <span>{item.name}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
      )}

      {/* ── Mobile : panneau « Plus » ─────────────────────────── */}
      {moreOpen && (
        <>
          <div
            className="tab-backdrop d-md-none"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          ></div>
          <div className="tab-sheet d-md-none" role="dialog" aria-label="Plus de pages">
            <div className="tab-sheet-grip"></div>
            <button
              type="button"
              className="tab-sheet-item"
              onClick={() => {
                setMoreOpen(false);
                onSearch?.("");
              }}
            >
              <i className="bi bi-stars"></i>
              <span>Assistant IA</span>
            </button>
            <Link href={monthHref} className="tab-sheet-item">
              <i className="bi bi-calendar-check"></i>
              <span>Ce mois-ci{monthLabel ? ` · ${monthLabel}` : ""}</span>
            </Link>
            <Link href="/budget/new" className="tab-sheet-item">
              <i className="bi bi-plus-circle"></i>
              <span>Nouvelle ligne de budget</span>
            </Link>
            <div className="tab-sheet-sep"></div>
            {NAV_GROUPS.map((group) => {
              const items = group.items.filter(
                (i) => !MOBILE_HREFS.includes(i.href),
              );
              if (items.length === 0) return null;
              return (
                <div key={group.label}>
                  <div className="tab-sheet-label">{group.label}</div>
                  {items.map((item) => {
                    const active = isActive(item);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`tab-sheet-item ${active ? "active" : ""}`}
                        aria-current={active ? "page" : undefined}
                      >
                        <i className={`bi ${item.icon}`}></i>
                        <span>{item.name}</span>
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ── Bottom tab bar (mobile) ────────────────────────────── */}
      <nav className="tab-bar d-flex d-md-none" aria-label="Navigation mobile">
        {MOBILE_ITEMS.map((item) => {
          const active = isActive(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`tab-item ${active ? "active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <i className={`bi ${item.icon}`}></i>
              <span>{item.name}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`tab-item ${moreActive || moreOpen ? "active" : ""}`}
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          aria-label="Plus de pages"
        >
          <i className={`bi ${moreOpen ? "bi-x-lg" : "bi-three-dots"}`}></i>
          <span>Plus</span>
        </button>
      </nav>
    </>
  );
}
