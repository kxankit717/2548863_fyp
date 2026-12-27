import { formatNpr } from "@/lib/currency";

export type MonthlyActivity = {
  month: string;
  key: string;
  income: number;
  expenses: number;
};

export type CategoryTotal = { name: string; value: number };

export type ExpenseMonth = { month: string; amount: number };

export function MonthlyActivityChart({ months }: { months: MonthlyActivity[] }) {
  const maximum = Math.max(1, ...months.flatMap((month) => [month.income, month.expenses]));

  return (
    <div className="chart-wrap">
      <div className="chart-legend">
        <span><i className="chart-key income-key" />Income</span>
        <span><i className="chart-key expense-key" />Expenses</span>
      </div>
      {months.length ? (
        <div className="monthly-chart" role="img" aria-label="Monthly income and expenses for the last six months">
          {months.map((month) => (
            <div className="monthly-chart-column" key={month.key}>
              <div className="monthly-chart-bars">
                <span
                  className="monthly-bar income-bar"
                  style={{ height: `${Math.max(2, (month.income / maximum) * 100)}%` }}
                  title={`Income: ${formatNpr(month.income)}`}
                />
                <span
                  className="monthly-bar expense-bar"
                  style={{ height: `${Math.max(2, (month.expenses / maximum) * 100)}%` }}
                  title={`Expenses: ${formatNpr(month.expenses)}`}
                />
              </div>
              <span className="monthly-chart-label">{month.month}</span>
            </div>
          ))}
        </div>
      ) : <p className="muted">No monthly activity yet.</p>}
    </div>
  );
}

export function CategoryBreakdown({ categories }: { categories: CategoryTotal[] }) {
  const maximum = Math.max(0, ...categories.map((category) => category.value));
  if (!categories.length) return <p className="muted">Add expenses to see spending by category.</p>;

  return (
    <div className="category-breakdown">
      {categories.map((category) => (
        <div className="category-breakdown-row" key={category.name}>
          <div className="category-breakdown-label">
            <span>{category.name}</span>
            <strong>{formatNpr(category.value)}</strong>
          </div>
          <div className="category-progress" aria-label={`${category.name}: ${formatNpr(category.value)}`}>
            <span style={{ width: `${maximum ? (category.value / maximum) * 100 : 0}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleString("en", { month: "short" });
}

export function ExpenseHistoryChart({
  history,
  predictedExpense,
}: {
  history: ExpenseMonth[];
  predictedExpense: number;
}) {
  const lastMonth = history.length ? history[history.length - 1].month : undefined;
  const nextMonth = lastMonth
    ? (() => {
      const [year, month] = lastMonth.split("-").map(Number);
      const next = new Date(year, month, 1);
      return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
    })()
    : null;
  const values = history.map((item) => ({ ...item, predicted: false }));
  if (nextMonth && history.length) {
    values.push({ month: nextMonth, amount: predictedExpense, predicted: true });
  }
  const maximum = Math.max(1, ...values.map((item) => item.amount));

  return values.length ? (
    <div className="expense-history-chart" role="img" aria-label="Recorded monthly expenses and next-month estimate">
      {values.map((item) => (
        <div className="expense-history-column" key={item.month}>
          <strong>{formatNpr(item.amount)}</strong>
          <div className="expense-history-track">
            <span
              className={item.predicted ? "expense-history-bar forecast-bar" : "expense-history-bar"}
              style={{ height: `${Math.max(2, (item.amount / maximum) * 100)}%` }}
              title={`${item.predicted ? "Estimated" : "Recorded"} expenses: ${formatNpr(item.amount)}`}
            />
          </div>
          <span>{monthLabel(item.month)}</span>
          {item.predicted && <small>Estimate</small>}
        </div>
      ))}
    </div>
  ) : <p className="muted">Add expenses to build your forecast.</p>;
}
