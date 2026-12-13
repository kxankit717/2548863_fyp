"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatCurrency, formatNpr } from "@/lib/currency";

type PaymentStatus = {
  id: string;
  status: "pending" | "succeeded" | "failed" | "expired";
  kind: "expense" | "deposit";
  amount_npr: number;
  amount_usd: number;
  currency: string;
};

export default function PaymentSuccessPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const [payment, setPayment] = useState<PaymentStatus | null>(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    api<PaymentStatus>(`/api/payments/${attemptId}`)
      .then((result) => {
        if (active) setPayment(result);
      })
      .catch((reason: Error) => {
        if (active) setError(reason.message);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [attemptId]);

  async function checkStatus() {
    setChecking(true);
    setError("");
    try {
      setPayment(await api<PaymentStatus>(`/api/payments/${attemptId}`));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not check payment status.");
    } finally {
      setChecking(false);
    }
  }

  const paid = payment?.status === "succeeded";
  return (
    <main className="payment-result">
      <article className="panel">
        <p className="eyebrow">STRIPE CHECKOUT</p>
        <h1>{paid ? "Payment confirmed" : "Confirming your payment"}</h1>
        {payment && (
          <p>
            {payment.kind === "deposit" ? "Wallet top-up" : "Expense payment"}: {formatNpr(payment.amount_npr)}
            {" "}({formatCurrency(payment.amount_usd, "USD")} charged)
          </p>
        )}
        {paid
          ? <p>Stripe confirmed the payment and the transaction was added to your NPR ledger.</p>
          : <p>
            {payment?.status === "failed" || payment?.status === "expired"
              ? "This payment was not completed, so no transaction was added."
              : "The app records payments only after Stripe confirms them. If this message remains, make sure the Stripe webhook listener is running and check again."}
          </p>}
        {error && <div className="alert" role="alert">{error}</div>}
        {!paid && (
          <button className="button button-outline" onClick={checkStatus} disabled={checking}>
            {checking ? "Checking…" : "Check payment status"}
          </button>
        )}
        <Link className="button button-dark" href="/transactions">Back to transactions</Link>
      </article>
    </main>
  );
}
