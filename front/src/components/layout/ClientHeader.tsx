"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LayoutDashboard, LogOut, Menu, Search, Ticket, UserRound, X } from "lucide-react";
import type { UserDTO } from "@/lib/types";

const links = [
  { href: "/", label: "Accueil" },
  { href: "/trips", label: "Rechercher" },
  { href: "/reservations", label: "Mes réservations" },
  { href: "/profile", label: "Mon compte" },
];

export function ClientHeader({ user }: { user: UserDTO | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const isDriver = user?.role === "chauffeur";
  const navLinks = isDriver ? [] : links;

  useEffect(() => {
    // Drivers sign in again by scanning their badge
    const handle = () => router.push(isDriver ? "/login?as=chauffeur&expired=1" : "/login?expired=1");
    window.addEventListener("session-expired", handle);
    return () => window.removeEventListener("session-expired", handle);
  }, [router, isDriver]);

  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push(isDriver ? "/login?as=chauffeur" : "/");
    router.refresh();
  }

  return (
    <header className="site-header">
      <div className="shell site-header-inner">
        <Link href={user?.role === "chauffeur" ? "/chauffeur" : "/"} className="brand" aria-label="TRANSTU, accueil">
          <span className="brand-mark brand-logo"><img src="/transtu-logo.png" alt="" width={112} height={32} /></span>
          <span className="brand-tag">Billets<br />en ligne</span>
        </Link>
        <nav className="nav-links" data-open={open} aria-label="Navigation principale">
          {navLinks.map((link) => {
            const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
            return (
              <Link key={link.href} href={link.href} className="nav-link" data-active={active} onClick={() => setOpen(false)}>
                {link.label}
              </Link>
            );
          })}
          {user?.role === "admin" ? (
            <Link href="/admin" className="nav-link" onClick={() => setOpen(false)}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><LayoutDashboard size={14} /> Administration</span></Link>
          ) : null}
          {user?.role === "chauffeur" ? (
            <Link href="/chauffeur" className="nav-link" data-active={pathname.startsWith("/chauffeur")} onClick={() => setOpen(false)}>Contrôle des billets</Link>
          ) : null}
          <div className="divider" style={{ margin: "6px 4px" }} />
          {user ? (
            <>
              <span className="nav-link" style={{ cursor: "default" }}><UserRound size={14} style={{ verticalAlign: -2, marginRight: 6 }} />{user.fullName.split(" ")[0]}</span>
              <button className="btn btn-ghost btn-sm" onClick={logout} disabled={busy} aria-label="Se déconnecter">
                <LogOut size={15} /> {busy ? "..." : "Déconnexion"}
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="nav-link" onClick={() => setOpen(false)}>Connexion</Link>
              <Link href="/register" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>Créer un compte</Link>
            </>
          )}
        </nav>
        <button className="icon-btn mobile-toggle" aria-label={open ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X size={19} /> : <Menu size={19} />}
        </button>
      </div>
    </header>
  );
}

export function ClientFooter() {
  return (
    <footer className="footer">
      <div className="shell footer-inner">
        <div className="footer-brand">
          <span className="footer-logo"><img src="/transtu-logo.png" alt="TRANSTU" width={112} height={32} /></span>
          <p className="footer-tagline">Le trajet qui vous ressemble.</p>
        </div>
        <nav className="footer-links" aria-label="Liens du pied de page">
          <Link href="/trips"><Search size={15} aria-hidden="true" /> Trajets</Link>
          <Link href="/reservations"><Ticket size={15} aria-hidden="true" /> Mes billets</Link>
          <Link href="/profile"><UserRound size={15} aria-hidden="true" /> Mon compte</Link>
        </nav>
      </div>
      <div className="shell footer-bottom">
        <span>TRANSTU · Réservation de billets de bus</span>
        <span>Paiement sécurisé · Billet QR</span>
      </div>
    </footer>
  );
}
