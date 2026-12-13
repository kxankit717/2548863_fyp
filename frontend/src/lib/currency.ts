export const CURRENCY_CODE = "NPR" as const;

const amountFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatNpr(amount: number): string {
  return `रु ${amountFormatter.format(amount)}`;
}

export function formatCurrency(amount: number, currency: string): string {
  if (currency === CURRENCY_CODE) return formatNpr(amount);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
