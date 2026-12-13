interface SubscriptionBase {
  name: string;
  amount: string;
  frequency: "monthly" | "yearly" | "quarterly" | "occasional";
  status: "active" | "inactive";
  startDate: string;
  endDate: string | null;
}

export interface SubscriptionInterface extends SubscriptionBase {
  id: number;
  account: { id: number; name: string };
  category: { id: number; name: string; transactionType?: string };
  dayOfMonth?: number | null;
  // Jour de prélèvement sur le mois affiché (vue mensuelle du budget uniquement)
  dueDay?: number;
  notes?: string | null;
}

export interface SubscriptionFormProps {
  initialData?: Partial<SubscriptionBase> & {
    id?: number;
    accountId?: number;
    categoryId?: number;
    dayOfMonth?: number | null;
    notes?: string;
  };
  title: string;
}
