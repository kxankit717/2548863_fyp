"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import WorkspaceShell from "@/components/WorkspaceShell";
import { api, Transaction } from "@/lib/api";
import { formatCurrency, formatNpr } from "@/lib/currency";

const expenseCategories = ["Food", "Transport", "Shopping", "Housing", "Health", "Entertainment", "Other"];
const displayCurrencies = ["NPR", "USD", "EUR", "GBP", "INR"];
type ExchangeRate = { base: string; target: string; rate: number; updated_at: string };

function localDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function TransactionsPage() {
  const formRef = useRef<HTMLFormElement>(null);
  const [rows, setRows] = useState<Transaction[]>([]);
  const [kind, setKind] = useState<"expense" | "deposit">("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [note, setNote] = useState("");
  const [occurredOn, setOccurredOn] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState("NPR");
  const [exchangeRate, setExchangeRate] = useState<ExchangeRate | null>(null);
  const [rateError, setRateError] = useState("");

  useEffect(() => {
    api<Transaction[]>("/api/transactions")
      .then((items) => {
        setRows(items);
        setOccurredOn(localDate());
      })
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(() => {
    let active = true;
    api<ExchangeRate>(`/api/currency/rate?target=${displayCurrency}`)
      .then((rate) => {
        if (active) {
          setExchangeRate(rate);
          setRateError("");
        }
      })
      .catch((reason: Error) => {
        if (active) {
          setExchangeRate(null);
          setRateError(reason.message);
        }
      });
    return () => {
      active = false;
    };
  }, [displayCurrency]);

  function changeKind(nextKind: "expense" | "deposit") {
    setKind(nextKind);
    setCategory(nextKind === "deposit" ? "Income" : "Food");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    try {
      const saved = await api<Transaction>(
        editingId === null ? "/api/transactions" : `/api/transactions/${editingId}`,
        {
          method: editingId === null ? "POST" : "PUT",
          body: JSON.stringify({
            kind,
            amount: Number(amount),
            category,
            note,
            occurred_on: occurredOn,
          }),
        },
      );
      setRows((current) => [
        ...current.filter((row) => row.id !== saved.id),
        saved,
      ].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.id - a.id));
      setAmount("");
      setNote("");
      setOccurredOn(localDate());
      setEditingId(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this transaction.");
    } finally {
      setWorking(false);
    }
  }

  function editTransaction(item: Transaction) {
    setEditingId(item.id);
    setKind(item.kind);
    setAmount(String(item.amount));
    setCategory(item.category);
    setNote(item.note);
    setOccurredOn(item.occurred_on);
    setError("");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function deleteTransaction(id: number) {
    if (!window.confirm("Delete this transaction? This cannot be undone.")) return;
    setError("");
    try {
      await api<void>(`/api/transactions/${id}`, { method: "DELETE" });
      setRows((current) => current.filter((row) => row.id !== id));
      if (editingId === id) {
        setEditingId(null);
        setAmount("");
        setNote("");
        setOccurredOn(localDate());
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete this transaction.");
    }
  }

  function cancelEdit() {
    setEditingId(null);
    setAmount("");
    setNote("");
    setOccurredOn(localDate());
  }

  async function payWithStripe() {
    if (!formRef.current?.reportValidity()) return;
    setWorking(true);
    setError("");
    try {
      const checkout = await api<{ checkout_url: string }>("/api/payments/checkout", {
        method: "POST",
        body: JSON.stringify({
          kind,
          amount: Number(amount),
          category,
          note,
          occurred_on: occurredOn,
        }),
      });
      window.location.assign(checkout.checkout_url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start Stripe Checkout.");
      setWorking(false);
    }
  }

  const balanceNpr = rows.reduce(
    (balance, row) => balance + (row.kind === "deposit" ? row.amount : -row.amount),
    0,
  );

  return (
    <WorkspaceShell>
      <div className="page-heading">
        <div><p className="eyebrow">YOUR MONEY IN, YOUR MONEY OUT</p><h1>Transactions</h1><p className="muted">Record and review your financial activity.</p></div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      <article className="panel currency-balance">
        <div>
          <p className="eyebrow">AVAILABLE BALANCE</p>
          <strong>{formatNpr(balanceNpr)}</strong>
          <small>Ledger balance · NPR</small>
        </div>
        <label>Display currency
          <select value={displayCurrency} onChange={(event) => setDisplayCurrency(event.target.value)}>
            {displayCurrencies.map((currency) => <option key={currency}>{currency}</option>)}
          </select>
        </label>
        <div className="converted-balance" aria-live="polite">
          {displayCurrency === "NPR"
            ? <><strong>{formatNpr(balanceNpr)}</strong><small>Original ledger amount</small></>
            : exchangeRate
              ? <><strong>{formatCurrency(balanceNpr * exchangeRate.rate, displayCurrency)}</strong><small>Estimate · 1 NPR = {exchangeRate.rate} {displayCurrency} · {exchangeRate.updated_at}</small></>
              : <small>{rateError || "Loading exchange rate…"}</small>}
        </div>
      </article>
      <div className="transaction-layout">
        <article className="panel transaction-form-panel">
          <div className="panel-heading"><div><h2>{editingId === null ? "Add a transaction" : "Edit transaction"}</h2><p>Keep your records up to date.</p></div></div>
          <form ref={formRef} className="stack-form transaction-form" onSubmit={submit}>
            <label>Type
              <select value={kind} onChange={(event) => changeKind(event.target.value as "expense" | "deposit")}>
                <option value="expense">Expense</option><option value="deposit">Deposit</option>
              </select>
            </label>
            <label>Amount (NPR / रु)<input required type="number" min="0.01" max="9999999999.99" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label>
            <label>Category
              {kind === "expense"
                ? <select required value={category} onChange={(event) => setCategory(event.target.value)}>{expenseCategories.map((entry) => <option key={entry}>{entry}</option>)}</select>
                : <input required maxLength={80} value={category} onChange={(event) => setCategory(event.target.value)} />}
            </label>
            <label>Date<input required type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} /></label>
            <label>Description<input maxLength={255} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What was it for?" /></label>
            <button className="button button-dark full-width" disabled={working}>{working ? "Saving…" : editingId === null ? `Add ${kind}` : "Save changes"}</button>
            {editingId === null
              ? <>
                <button type="button" className="button button-outline full-width stripe-button" onClick={payWithStripe} disabled={working}>
                  {working ? "Opening Stripe…" : kind === "deposit" ? "Top up via Stripe (USD)" : "Pay expense via Stripe (USD)"}
                </button>
                <p className="payment-note">Stripe charges the NPR amount converted to USD. A successful payment is recorded in the NPR ledger after Stripe confirms it.</p>
              </>
              : <button type="button" className="text-button cancel-edit" onClick={cancelEdit}>Cancel editing</button>}
          </form>
        </article>
        <article className="panel transactions-panel all-transactions">
          <div className="panel-heading"><div><h2>Recent activity</h2><p>{rows.length} transaction{rows.length === 1 ? "" : "s"} recorded</p></div></div>
          {rows.length ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>TRANSACTION</th><th>DATE</th><th>CATEGORY</th><th className="amount-column">AMOUNT</th><th>ACTIONS</th></tr></thead>
                <tbody>{rows.map((row) => (
                  <tr key={row.id}>
                    <td><div className="transaction-description"><span className={`transaction-kind ${row.kind}`}>{row.kind === "expense" ? "↘" : "↗"}</span><span><strong>{row.note || row.category}</strong><small>{row.kind === "expense" ? "Expense" : "Deposit"}</small></span></div></td>
                    <td>{new Date(`${row.occurred_on}T00:00:00`).toLocaleDateString()}</td>
                    <td><span className="category-chip">{row.category}</span></td>
                    <td className={`amount-column ${row.kind === "expense" ? "negative" : "positive"}`}>{row.kind === "expense" ? "−" : "+"}{formatNpr(row.amount)}</td>
                    <td><div className="row-actions"><button type="button" onClick={() => editTransaction(row)}>Edit</button><button type="button" className="delete-action" onClick={() => deleteTransaction(row.id)}>Delete</button></div></td>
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
