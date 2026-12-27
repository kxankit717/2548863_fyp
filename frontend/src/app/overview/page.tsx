"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CategoryBreakdown,
  CategoryTotal,
  MonthlyActivity,
  MonthlyActivityChart,
} from "@/components/FinanceCharts";
import WorkspaceShell from "@/components/WorkspaceShell";
import { api, Transaction, User } from "@/lib/api";
import { formatNpr } from "@/lib/currency";

type DashboardData = {
  balance: number;
  income: number;
  expenses: number;
  recent: Transaction[];
};

type ForecastData = {
  predicted_expense: number;
  method: "not_enough_data" | "average" | "linear_regression";
  months_used: number;
};

type ReportData = {
  months: MonthlyActivity[];
  categories: CategoryTotal[];
};

type OverviewData = {
  user: User;
  dashboard: DashboardData;
  forecast: ForecastData;
  report: ReportData;
};

function localDateLabel(): string {
  return new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
}

function transactionDate(value: string): string {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

export default function OverviewPage() {
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      api<User>("/api/auth/me"),
      api<DashboardData>("/api/dashboard"),
      api<ForecastData>("/api/forecast"),
      api<ReportData>("/api/reports/monthly"),
    ])
      .then(([user, dashboard, forecast, report]) => {
        if (active) setOverview({ user, dashboard, forecast, report });
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load your overview.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell>
      <div className="page-heading overview-heading">
        <div>
          <p className="eyebrow">YOUR FINANCES AT A GLANCE</p>
          <h1>{overview ? `Good to see you, ${overview.user.name.split(" ")[0]}.` : "Your financial overview"}</h1>
          <p className="muted">Here’s a clear view of what’s happening with your money.</p>
        </div>
        <span className="overview-date">{localDateLabel()}</span>
      </div>

      {error && <div className="alert" role="alert">{error}</div>}
      {loading ? <p className="muted">Loading your financial overview…</p> : overview && (
        <>
          <section className="overview-stat-grid" aria-label="Financial totals">
            <article className="panel overview-stat-card balance-overview-card">
              <div className="overview-stat-label"><span>AVAILABLE BALANCE</span><i>◈</i></div>
              <strong>{formatNpr(overview.dashboard.balance)}</strong>
              <small>Deposits minus expenses</small>
            </article>
            <article className="panel overview-stat-card">
              <div className="overview-stat-label"><span>TOTAL INCOME</span><i className="income-icon">↗</i></div>
              <strong>{formatNpr(overview.dashboard.income)}</strong>
              <small>All recorded deposits</small>
            </article>
            <article className="panel overview-stat-card">
              <div className="overview-stat-label"><span>TOTAL SPENDING</span><i className="spending-icon">↘</i></div>
              <strong>{formatNpr(overview.dashboard.expenses)}</strong>
              <small>All recorded expenses</small>
            </article>
          </section>

          <section className="overview-chart-grid" aria-label="Spending summaries">
            <article className="panel overview-panel">
              <div className="panel-heading">
                <div><h2>Money movement</h2><p>Income and expenses over the last six months</p></div>
                <span className="soft-tag">6 MONTHS</span>
              </div>
              <MonthlyActivityChart months={overview.report.months} />
            </article>
            <article className="panel overview-panel">
              <div className="panel-heading">
                <div><h2>Spending by category</h2><p>Your all-time expense mix</p></div>
                <Link className="overview-text-link" href="/reports">View report →</Link>
              </div>
              <CategoryBreakdown categories={overview.report.categories.slice(0, 5)} />
            </article>
          </section>

          <article className="panel overview-transactions-panel">
            <div className="panel-heading">
              <div><h2>Recent transactions</h2><p>Your latest recorded activity</p></div>
              <Link className="overview-text-link" href="/transactions">All transactions →</Link>
            </div>
            {overview.dashboard.recent.length ? (
              <div className="table-scroll">
                <table className="data-table overview-transactions-table">
                  <thead><tr><th>TRANSACTION</th><th>DATE</th><th>CATEGORY</th><th className="amount-column">AMOUNT</th></tr></thead>
                  <tbody>{overview.dashboard.recent.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="transaction-description">
                          <span className={`transaction-kind ${item.kind}`}>{item.kind === "expense" ? "↘" : "↗"}</span>
                          <span><strong>{item.note || item.category}</strong><small>{item.kind === "expense" ? "Expense" : "Deposit"}</small></span>
                        </div>
                      </td>
                      <td>{transactionDate(item.occurred_on)}</td>
                      <td><span className="category-chip">{item.category}</span></td>
                      <td className={`amount-column ${item.kind === "expense" ? "negative" : "positive"}`}>
                        {item.kind === "expense" ? "−" : "+"}{formatNpr(item.amount)}
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : (
              <div className="empty-table"><span>↕</span><strong>No transactions yet</strong><p>Add a transaction to see your activity here.</p></div>
            )}
          </article>

          <article className="overview-forecast-callout">
            <span className="overview-forecast-mark">✳</span>
            <div className="overview-forecast-copy">
              <strong>Next month’s spending estimate</strong>
              <p>
                {overview.forecast.months_used
                  ? `Based on ${overview.forecast.months_used} month${overview.forecast.months_used === 1 ? "" : "s"} of your expense history.`
                  : "Add expenses to build your forecast."}
              </p>
            </div>
            <strong className="overview-forecast-value">{formatNpr(overview.forecast.predicted_expense)}</strong>
            <Link className="overview-text-link" href="/forecast">Forecast details →</Link>
          </article>
        </>
      )}
    </WorkspaceShell>
  );
}
