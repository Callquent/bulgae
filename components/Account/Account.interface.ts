export interface AccountInterface {
  id: number;
  name: string;
  balance: string;
  currency: string;
  // Solde réel cumulé à la fin du mois demandé (renvoyé par GET /api/accounts?year=&month=)
  monthBalance?: number;
}

export interface AccountFormProps {
  initialData?: Partial<AccountInterface>;
  title: string;
}
