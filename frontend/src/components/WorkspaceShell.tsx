"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { ApiError, api, User } from "@/lib/api";

const navigation = [
  { href: "/overview", label: "Overview", icon: "◫" },
  { href: "/dashboard", label: "Dashboard", icon: "▦" },
  { href: "/transactions", label: "Transactions", icon: "↕" },
  { href: "/reports", label: "Reports", icon: "▥" },
];

export default function WorkspaceShell({ children }: { children?: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api<User>("/api/auth/me")
      .then(setUser)
      .catch((reason: unknown) => {
        if (reason instanceof ApiError && reason.status === 401) {
          router.replace("/login");
          return;
        }
        setError(reason instanceof Error ? reason.message : "Could not load your account.");
      })
      .finally(() => setLoading(false));
  }, [router]);

  async function logout() {
    setError("");
    try {
      await api<void>("/api/auth/logout", { method: "POST" });
      router.replace("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign out.");
    }
  }

  if (loading) return <main className="loading-screen">Loading your workspace…</main>;
  if (!user) {
    return (
      <main className="loading-screen">
        <div>
          <p className="alert" role="alert">{error || "Please sign in to continue."}</p>
          <Link className="button button-dark" href="/login">Go to sign in</Link>
        </div>
      </main>
    );
  }

  const currentLabel = navigation.find((item) => item.href === pathname)?.label ?? "Workspace";
  return (
    <main className="app-shell">
      <aside className="sidebar">
        <Link href="/overview" className="brand" aria-label="Artha Pragya overview">
          <Image src="/arthapragyadark.png" alt="Artha Pragya" width={2156} height={729} className="brand-image" />
        </Link>
        <div className="side-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <Link key={item.href} href={item.href} className={pathname === item.href ? "nav-item active" : "nav-item"}>
              <span className="nav-icon">{item.icon}</span>{item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="profile">
            <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div><strong>{user.name}</strong><span>Personal account</span></div>
          </div>
          <button className="logout-button" onClick={logout}>Sign out <span>↗</span></button>
          <p className="side-foot">Personal finance, made clear.</p>
        </div>
      </aside>
      <section className="workspace">
        <header className="topbar">
          <div><span className="breadcrumb">Workspace / </span><strong>{currentLabel}</strong></div>
          <Link className="button button-dark top-add" href="/transactions">+ Add transaction</Link>
        </header>
        <div className="page-content">
          {error && <div className="alert page-alert" role="alert">{error}</div>}
          {children}
        </div>
      </section>
    </main>
  );
}
