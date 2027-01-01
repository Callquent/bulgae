<p align="center"><img src="public/logo.svg" width="96" alt="Logo Bulgae (Budget)"></p>

# Bulgae (Budget)

**La gestion du budget personnel : comptes, dépenses et épargne.**

## Fonctionnalités

- Comptes, transactions et catégories.
- Budget prévisionnel par mois et alertes de découvert.
- Abonnements, objectifs d’épargne et statistiques.

## Aperçu

*Captures réalisées avec des données de démonstration.*

### Tableau de bord

![Tableau de bord](docs/captures/accueil.png)

### Transactions

![Transactions](docs/captures/transactions.png)

### Budget annuel

![Budget annuel](docs/captures/budget.png)

### Statistiques

![Statistiques](docs/captures/statistiques.png)

### Épargne

![Épargne](docs/captures/epargne.png)

### Sur téléphone

<p align="center"><img src="docs/captures/mobile.png" width="300" alt="Bulgae (Budget) sur téléphone"></p>

> L’interface charge Bootstrap depuis un CDN : sans connexion Internet, elle s’affiche sans ses styles.

## Démarrage

```bash
npm install
npm run db:push
npm run dev
```

| Commande | Action |
| --- | --- |
| `npm run dev` | `next dev` |
| `npm run build` | `next build` |
| `npm run start` | `next start` |
| `npm run lint` | `eslint` |
| `npm run postinstall` | `prisma generate` |
| `npm run db:push` | `prisma db push` |
| `npm run db:seed` | `tsx prisma/seed.ts` |
| `npm run db:import-mysql` | `tsx scripts/import-mysql.ts` |
| `npm run db:studio` | `prisma studio` |

## Documentation technique

Application unique : plus de backend Symfony. L'API est dans `app/api/**`
(route handlers Next.js), la logique métier dans `lib/server/**`, et les
données dans une base SQLite gérée par Prisma.

### Démarrage

```bash
npm install                # génère aussi le client Prisma
npm run db:push            # crée prisma/dev.db à partir de prisma/schema.prisma
npm run db:seed            # (optionnel) données de démonstration
npm run dev
```

### Reprendre les données de l'ancienne base MySQL

```bash
MYSQL_URL="mysql://user:motdepasse@127.0.0.1:3306/nom_base" npm run db:import-mysql
```

À lancer sur une base SQLite vide (après `db:push`). Les identifiants sont conservés.

### Notes

- Les montants sont stockés en centimes (entiers) ; l'API les expose en chaînes « 12.50 ».
- Après une modification de `prisma/schema.prisma` : `npm run db:push`.
- `npm run db:studio` ouvre une interface pour consulter la base.

### Lien avec Factum (factures)

Le lien se crée dans **Triviae > Liens > « Lier des applications »** (« Budget reçoit des factures de Factum ») : il n'y a plus d'écran de liaison dans le budget.
Ensuite, dans la vue d'un mois du budget, le bouton **Ajouter facture de Factum** liste les factures de Factum
(plage : janvier de l'an dernier à décembre de l'année affichée) ; on coche celles à ajouter et on choisit le compte et la catégorie.
Chaque facture devient une ligne de budget du mois affiché (prévu = réalisé = montant de la facture). Une facture déjà ajoutée est signalée.

- Factum fournit `GET /api/budget?from=YYYY-MM-DD&to=YYYY-MM-DD` -> `{ "invoices": [{ id, company, amount, date, reference?, path? }] }` (800 jours max).
- Rien n'est copié automatiquement ; les montants sont relus dans Factum au moment de l'ajout.
- Retirer le lien dans Triviae ne supprime aucune ligne du budget.
- La page « Liens » de Triviae lit `GET /api/liens` : seule l'ancienne liaison (avant Triviae) y est déclarée, pour être reprise via « Les reprendre dans Triviae ».
- Si le port de Triviae est inhabituel, définir `HUB_URL`.
- Après mise à jour : `npm install` puis `npm run db:push` (table `factum_connection`, colonne `factumInvoiceId`).
