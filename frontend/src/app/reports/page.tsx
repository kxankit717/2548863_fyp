"use client";

import { useEffect, useState } from "react";
import { CategoryBreakdown, CategoryTotal, MonthlyActivity, MonthlyActivityChart } from "@/components/FinanceCharts";
import WorkspaceShell from "@/components/WorkspaceShell";
import { api, downloadFile } from "@/lib/api";
import { formatNpr } from "@/lib/currency";

type DashboardSummary = {
  balance: number;
  income: number;
  expenses: number;
};

type MonthlyReport = {
  months: MonthlyActivity[];
  categories: CategoryTotal[];
};

export default function ReportsPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      api<DashboardSummary>("/api/dashboard"),
      api<MonthlyReport>("/api/reports/monthly"),
    ])
      .then(([dashboard, monthly]) => {
        if (active) {
          setSummary(dashboard);
          setReport(monthly);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load your reports.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function exportCsv() {
    setExporting(true);
    setError("");
    try {
      await downloadFile("/api/reports/export", "artha-pragya-transactions.csv");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not download the report.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <WorkspaceShell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR FINANCIAL SNAPSHOT</p>
          <h1>Reports</h1>
          <p className="muted">Review your income, expenses, and spending categories.</p>
        </div>
        <button className="button button-dark" onClick={exportCsv} disabled={exporting}>
          {exporting ? "Preparing…" : "Download CSV"} <span>↓</span>
        </button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {loading ? <p className="muted">Loading your reports…</p> : summary && report && (
        <>
          <div className="report-stat-grid">
            <article className="panel report-stat-card">
              <span>NET BALANCE</span>
              <strong>{formatNpr(summary.balance)}</strong>
              <small>Total deposits minus expenses</small>
            </article>
            <article className="panel report-stat-card">
              <span>TOTAL INCOME</span>
              <strong>{formatNpr(summary.income)}</strong>
              <small>All recorded deposits</small>
            </article>
            <article className="panel report-stat-card">
              <span>TOTAL EXPENSES</span>
              <strong>{formatNpr(summary.expenses)}</strong>
              <small>All recorded expenses</small>
            </article>
          </div>
          <article className="panel report-panel">
            <div className="panel-heading">
              <div><h2>Monthly activity</h2><p>Income and expenses for the last six months</p></div>
            </div>
            <MonthlyActivityChart months={report.months} />
          </article>
          <article className="panel report-panel category-report">
            <div className="panel-heading">
              <div><h2>Spending by category</h2><p>All recorded expenses, grouped by category</p></div>
            </div>
            <CategoryBreakdown categories={report.categories} />
          </article>
        </>
      )}
    </WorkspaceShell>
  );
}
