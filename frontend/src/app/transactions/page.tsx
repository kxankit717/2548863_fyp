"use client";

import { FormEvent, useEffect, useState } from "react";
import WorkspaceShell from "@/components/WorkspaceShell";
import { api, Transaction } from "@/lib/api";

const expenseCategories = ["Food", "Transport", "Shopping", "Housing", "Health", "Entertainment", "Other"];

function localDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function money(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
}

export default function TransactionsPage() {
  const [rows, setRows] = useState<Transaction[]>([]);
  const [kind, setKind] = useState<"expense" | "deposit">("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [note, setNote] = useState("");
  const [occurredOn, setOccurredOn] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  useEffect(() => {
    api<Transaction[]>("/api/transactions")
      .then((items) => {
        setRows(items);
        setOccurredOn(localDate());
      })
      .catch((reason: Error) => setError(reason.message));
  }, []);

  function changeKind(nextKind: "expense" | "deposit") {
    setKind(nextKind);
    setCategory(nextKind === "deposit" ? "Income" : "Food");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    try {
      const saved = await api<Transaction>("/api/transactions", {
        method: "POST",
        body: JSON.stringify({
          kind,
          amount: Number(amount),
          category,
          note,
          occurred_on: occurredOn,
        }),
      });
      setRows((current) => [saved, ...current].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.id - a.id));
      setAmount("");
      setNote("");
      setOccurredOn(localDate());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this transaction.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <WorkspaceShell>
      <div className="page-heading">
        <div><p className="eyebrow">YOUR MONEY IN, YOUR MONEY OUT</p><h1>Transactions</h1><p className="muted">Record and review your financial activity.</p></div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="transaction-layout">
        <article className="panel transaction-form-panel">
          <div className="panel-heading"><div><h2>Add a transaction</h2><p>Keep your records up to date.</p></div></div>
          <form className="stack-form transaction-form" onSubmit={submit}>
            <label>Type
              <select value={kind} onChange={(event) => changeKind(event.target.value as "expense" | "deposit")}>
                <option value="expense">Expense</option><option value="deposit">Deposit</option>
              </select>
            </label>
            <label>Amount (USD)<input required type="number" min="0.01" max="9999999999.99" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label>
            <label>Category
              {kind === "expense"
                ? <select required value={category} onChange={(event) => setCategory(event.target.value)}>{expenseCategories.map((entry) => <option key={entry}>{entry}</option>)}</select>
                : <input required maxLength={80} value={category} onChange={(event) => setCategory(event.target.value)} />}
            </label>
            <label>Date<input required type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} /></label>
            <label>Description<input maxLength={255} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What was it for?" /></label>
            <button className="button button-dark full-width" disabled={working}>{working ? "Saving…" : `Add ${kind}`}</button>
          </form>
        </article>
        <article className="panel transactions-panel all-transactions">
          <div className="panel-heading"><div><h2>Recent activity</h2><p>{rows.length} transaction{rows.length === 1 ? "" : "s"} recorded</p></div></div>
          {rows.length ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>TRANSACTION</th><th>DATE</th><th>CATEGORY</th><th className="amount-column">AMOUNT</th></tr></thead>
                <tbody>{rows.map((row) => (
                  <tr key={row.id}>
                    <td><div className="transaction-description"><span className={`transaction-kind ${row.kind}`}>{row.kind === "expense" ? "↘" : "↗"}</span><span><strong>{row.note || row.category}</strong><small>{row.kind === "expense" ? "Expense" : "Deposit"}</small></span></div></td>
                    <td>{new Date(`${row.occurred_on}T00:00:00`).toLocaleDateString()}</td>
                    <td><span className="category-chip">{row.category}</span></td>
                    <td className={`amount-column ${row.kind === "expense" ? "negative" : "positive"}`}>{row.kind === "expense" ? "−" : "+"}{money(row.amount)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <div className="empty-table"><span>↕</span><strong>No transactions yet</strong><p>Your saved expenses and deposits will appear here.</p></div>}
        </article>
      </div>
    </WorkspaceShell>
  );
}
