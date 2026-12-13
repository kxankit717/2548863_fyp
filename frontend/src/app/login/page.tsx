"use client";

import Link from "next/link";
import Image from "next/image";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api, User } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    try {
      await api<User>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      router.push("/overview");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign in.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <AuthLayout mode="login" error={error}>
      <form className="stack-form" onSubmit={submit}>
        <label>Email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
        <label>Password<input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" /></label>
        <button className="button button-dark full-width" disabled={working}>{working ? "Please wait…" : "Sign in"}<span>→</span></button>
      </form>
      <p className="switch-auth">New to Artha Pragya? <Link href="/signup">Create an account</Link></p>
    </AuthLayout>
  );
}

function AuthLayout({ children, error, mode }: { children: React.ReactNode; error: string; mode: "login" | "signup" }) {
  return (
    <main className="auth-page">
      <section className="auth-story">
        <Link className="brand" href="/" aria-label="Artha Pragya home">
          <Image src="/arthapragya.png" alt="Artha Pragya" width={2151} height={731} className="brand-image" />
        </Link>
        <div className="story-copy">
          <p className="eyebrow">YOUR MONEY, WITH MORE CLARITY</p>
          <h1>Small habits.<br />Stronger finances.</h1>
          <p>Bring your spending into focus, understand your patterns, and make your next move with confidence.</p>
          <div className="story-metrics">
            <div><strong>01</strong><span>Track every transaction</span></div>
            <div><strong>02</strong><span>Keep your records organized</span></div>
            <div><strong>03</strong><span>Build healthier habits</span></div>
          </div>
        </div>
        <p className="story-foot">A calmer way to manage everyday money.</p>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <p className="eyebrow">{mode === "login" ? "WELCOME BACK" : "GET STARTED"}</p>
          <h2>{mode === "login" ? "Sign in to Artha Pragya" : "Create your account"}</h2>
          <p className="muted">{mode === "login" ? "Pick up right where you left off." : "Your finances, organized in one place."}</p>
          {error && <div className="alert" role="alert">{error}</div>}
          {children}
          <Link className="back-home" href="/">← Back to home</Link>
        </div>
      </section>
    </main>
  );
}
