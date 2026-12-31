import BudgetMonthView from "@/components/budget/BudgetMonthView";

export default function BudgetMonthPage({
  params,
}: {
  params: Promise<{ year: string; month: string }>;
}) {
  return <BudgetMonthView params={params} />;
}
