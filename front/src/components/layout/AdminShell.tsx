"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BarChart3, BusFront, CalendarClock, ChevronDown, ClipboardCheck, FileBarChart,
  LayoutDashboard, LogOut, Menu, QrCode, Ticket, UsersRound, X,
} from "lucide-react";
import type { UserDTO } from "@/lib/types";

const navigation = [
  { label: "Vue d'ensemble", href: "/admin", icon: LayoutDashboard },
  { label: "Réservations", href: "/admin/reservations", icon: Ticket },
  { label: "Vérification billets", href: "/admin/verify", icon: QrCode },
  { label: "Trajets", href: "/admin/trips", icon: CalendarClock },
  { label: "Flotte véhicules", href: "/admin/buses", icon: BusFront },
  { label: "Chauffeurs", href: "/admin/drivers", icon: UsersRound },
  { label: "Rapports", href: "/admin/reports", icon: FileBarChart },
];

export function AdminShell({ user, children }: { user: UserDTO; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Lock page scroll behind the mobile drawer and allow Escape to close it
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    const handle = () => router.push("/login?expired=1&next=/admin");
    window.addEventListener("session-expired", handle);
    return () => window.removeEventListener("session-expired", handle);
  }, [router]);

  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const current = navigation.find((item) => item.href === pathname) ?? navigation[0];

  return (
    <div className="admin-shell">
      {open ? <button aria-label="Fermer le menu" style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(8,20,27,.5)", border: 0 }} onClick={() => setOpen(false)} /> : null}
      <aside className="admin-sidebar" data-open={open}>
        <Link href="/" className="brand"><span className="brand-mark brand-logo"><img src="/transtu-logo.png" alt="" width={112} height={32} /></span>TRANSTU</Link>
        <nav className="admin-nav" aria-label="Navigation administration">
          <div className="admin-nav-label">Exploitation</div>
          {navigation.slice(0, 3).map((item) => (
            <Link key={item.href} href={item.href} className="admin-nav-item" data-active={pathname === item.href} onClick={() => setOpen(false)}>
              <item.icon />{item.label}
            </Link>
          ))}
          <div className="admin-nav-label">Ressources</div>
          {navigation.slice(3).map((item) => (
            <Link key={item.href} href={item.href} className="admin-nav-item" data-active={pathname === item.href} onClick={() => setOpen(false)}>
              <item.icon />{item.label}
            </Link>
          ))}
          <div className="admin-nav-label">Accès</div>
          <Link href="/" className="admin-nav-item" onClick={() => setOpen(false)}><ChevronDown />Espace passager</Link>
        </nav>
        <div style={{ marginTop: "auto", padding: 16, borderTop: "1px solid rgba(255,255,255,.08)" }}>
          <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "#fff" }}>{user.fullName}</div>
          <div style={{ fontSize: "0.72rem", color: "#7f9aa2", marginBottom: 10 }}>{user.email}</div>
          <button className="btn btn-ghost btn-sm" style={{ color: "#c4d4d7", width: "100%", justifyContent: "flex-start" }} onClick={logout} disabled={busy}>
            <LogOut size={15} /> {busy ? "Déconnexion..." : "Se déconnecter"}
          </button>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button className="icon-btn admin-mobile-toggle" onClick={() => setOpen(!open)} aria-label="Ouvrir la navigation"><Menu size={18} /></button>
            <div style={{ display: "flex", alignItems: "center", gap: 9, fontSize: "0.9rem", fontWeight: 700 }}>
              <current.icon size={17} style={{ color: "var(--teal)" }} /> {current.label}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span className="badge badge-warning" style={{ display: "none" }}><ClipboardCheck />--</span>
            <span className="muted" style={{ fontSize: "0.78rem" }}>Session active</span>
            <span style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--teal-soft)", color: "var(--teal-dark)", display: "grid", placeItems: "center", fontWeight: 800, fontSize: "0.8rem" }}>
              {user.fullName.charAt(0).toUpperCase()}
            </span>
          </div>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
