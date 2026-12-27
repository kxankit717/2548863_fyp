"use client";

import { useEffect, useState } from "react";
import WorkspaceShell from "@/components/WorkspaceShell";
import { ExpenseHistoryChart, ExpenseMonth } from "@/components/FinanceCharts";
import { api } from "@/lib/api";
import { formatNpr } from "@/lib/currency";

type Forecast = {
  predicted_expense: number;
  method: "not_enough_data" | "average" | "linear_regression";
  months_used: number;
  history: ExpenseMonth[];
};

export default function ForecastPage() {
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api<Forecast>("/api/forecast")
      .then((result) => {
        if (active) setForecast(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load your forecast.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const methodLabel = forecast?.method === "linear_regression"
    ? "Linear regression"
    : forecast?.method === "average"
      ? "Historical average"
      : "Not enough data";

  return (
    <WorkspaceShell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">A LOOK AHEAD</p>
          <h1>Spending forecast</h1>
          <p className="muted">A simple estimate based on your recorded monthly expenses.</p>
        </div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {loading ? <p className="muted">Loading your forecast…</p> : forecast && (
        <>
          <article className="forecast-summary panel">
            <div>
              <p className="eyebrow">ESTIMATED EXPENSES NEXT MONTH</p>
              <strong>{formatNpr(forecast.predicted_expense)}</strong>
            </div>
            <div className="forecast-meta">
              <span className="soft-tag">{methodLabel}</span>
              <small>Based on {forecast.months_used} month{forecast.months_used === 1 ? "" : "s"} of recorded expense data</small>
            </div>
          </article>
          <article className="panel forecast-chart-panel">
            <div className="panel-heading">
              <div><h2>Expense history and estimate</h2><p>Monthly expense totals, followed by the forecast</p></div>
            </div>
            <ExpenseHistoryChart history={forecast.history} predictedExpense={forecast.predicted_expense} />
          </article>
          <article className="panel forecast-explanation">
            <h2>How this estimate works</h2>
            <p>
              {forecast.method === "linear_regression"
                ? "There are at least three months of expense history, so the app fits a linear regression trend to monthly expense totals and estimates the next month."
                : forecast.method === "average"
                  ? "With fewer than three months of expense history, the estimate is the average of the recorded monthly expense totals."
                  : "There are no recorded expenses to estimate from yet. Add expenses across months to build a forecast."}
            </p>
            <p className="muted">This is a basic historical estimate, not financial advice. It may be unreliable when there is little or irregular data.</p>
          </article>
        </>
      )}
    </WorkspaceShell>
  );
}
