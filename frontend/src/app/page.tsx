"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, api, User } from "@/lib/api";
import { formatNpr } from "@/lib/currency";

export default function Home() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    let active = true;
    api<User>("/api/auth/me")
      .then(() => router.replace("/overview"))
      .catch((reason: unknown) => {
        if (!active) return;
        if (reason instanceof ApiError && reason.status === 401) {
          setCheckingSession(false);
          return;
        }
        setSessionError(reason instanceof Error ? reason.message : "Could not check your session.");
        setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  if (checkingSession) return <main className="loading-screen">Checking your session…</main>;

  return (
    <main className="landing-page">
      {sessionError && <p className="alert" role="alert">{sessionError}</p>}
      <header className="landing-nav">
        <Link href="/" className="brand" aria-label="Artha Pragya home">
          <Image src="/arthapragyadark.png" alt="Artha Pragya" width={2156} height={729} className="brand-image" />
        </Link>
        <nav aria-label="Landing page navigation">
          <a href="#about">About</a>
          <a href="#features">Features</a>
          <a href="#plans">Plans &amp; goals</a>
        </nav>
        <div className="landing-actions">
          <Link className="button button-outline" href="/login">Login</Link>
          <Link className="button button-dark" href="/signup">Get started</Link>
        </div>
      </header>

      <section className="landing-hero">
        <div className="landing-hero-copy">
          <p className="eyebrow">SMART FINANCE FOR EVERYDAY LIFE</p>
          <h1>Take control of your money in a <em>smarter way.</em></h1>
          <p className="landing-lead">
            Track your expenses, understand your spending habits, and make better financial decisions with ease.
          </p>
          <div className="landing-hero-actions">
            <Link className="button button-dark" href="/signup">Get started free <span>→</span></Link>
            <a className="button button-outline" href="#features">Explore features</a>
          </div>
          <div className="landing-points">
            <span>✓ Simple tracking</span><span>✓ Clear records</span><span>✓ Your own account</span>
          </div>
        </div>
        <div className="landing-preview" aria-label="Example transaction summary">
          <div className="preview-heading">
            <div><span className="preview-kicker">YOUR MONEY, ORGANIZED</span><strong>A clearer picture</strong></div>
            <span className="preview-dot">●</span>
          </div>
          <div className="preview-balance">
            <span>Example balance</span><strong>{formatNpr(284000.5)}</strong><small>Illustrative preview</small>
          </div>
          <div className="preview-stats">
            <div><span>Income</span><strong>+{formatNpr(60000)}</strong></div>
            <div><span>Expenses</span><strong>−{formatNpr(7759.5)}</strong></div>
          </div>
          <div className="preview-bars" aria-hidden="true">
            {[43, 62, 49, 78, 56, 88, 68, 96, 61, 76, 52, 70].map((height, index) => (
              <i key={index} style={{ height: `${height}%` }} />
            ))}
          </div>
          <div className="preview-caption"><span>Spending overview</span><span>Sample data</span></div>
        </div>
      </section>

      <section className="landing-features" id="features">
        <div className="landing-section-heading">
          <p className="eyebrow">A CLEARER VIEW OF YOUR MONEY</p>
          <h2>Start building better habits</h2>
          <p>Keep everyday finances organized with a simple place to record your transactions.</p>
        </div>
        <div className="landing-feature-grid">
          <article><span>↕</span><h3>Track transactions</h3><p>Record deposits and expenses in one simple place.</p></article>
          <article><span>◷</span><h3>Keep a clear record</h3><p>Organize each entry by amount, date, and category.</p></article>
          <article><span>⌁</span><h3>Stay in control</h3><p>Keep your financial activity together in your own account.</p></article>
          <article><span>▤</span><h3>Build good habits</h3><p>Small, consistent steps can make money management easier.</p></article>
        </div>
      </section>

      <section className="landing-about" id="about">
        <div><p className="eyebrow">MONEY MANAGEMENT, MADE APPROACHABLE</p><h2>A little more clarity can go a long way.</h2></div>
        <p>
          Artha Pragya is a personal expense tracker designed to help you record daily spending and organize it into
          categories. Whether you&apos;re a student or working professional, start with the picture you have today
          and build healthier financial habits at your own pace.
        </p>
      </section>

      <section className="landing-plans" id="plans">
        <p className="eyebrow">START AT YOUR OWN PACE</p>
        <h2>Simple tools for your financial goals</h2>
        <div className="plan-card">
          <span className="soft-tag">PERSONAL</span>
          <h3>Free to get started</h3>
          <p>Create an account and begin keeping track of your transactions.</p>
          <Link className="button button-dark" href="/signup">Create your account <span>→</span></Link>
        </div>
      </section>

      <footer className="landing-footer">
        <Link href="/" className="brand" aria-label="Artha Pragya home">
          <Image src="/arthapragyadark.png" alt="Artha Pragya" width={2156} height={729} className="brand-image" />
        </Link>
        <span>Personal finance, made clear.</span>
        <Link href="/login">Sign in</Link>
      </footer>
    </main>
  );
}
