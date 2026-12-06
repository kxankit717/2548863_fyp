export const CURRENCY_CODE = "NPR" as const;

const amountFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatNpr(amount: number): string {
  return `रु ${amountFormatter.format(amount)}`;
}
