import Link from "next/link";

export default function PaymentCancelledPage() {
  return (
    <main className="payment-result">
      <article className="panel">
        <p className="eyebrow">STRIPE CHECKOUT</p>
        <h1>Payment cancelled</h1>
        <p>No transaction was recorded. You can return to transactions and try again.</p>
        <Link className="button button-dark" href="/transactions">Back to transactions</Link>
      </article>
    </main>
  );
}
