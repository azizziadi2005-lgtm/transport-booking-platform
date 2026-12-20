import type { ReactNode } from "react";
import Link from "next/link";
import { CircleCheck, Mail, QrCode, ShieldCheck, TicketCheck } from "lucide-react";

type AuthMode = "login" | "driver" | "register";

const ASIDE = {
  passenger: {
    eyebrow: "Espace passagers",
    title: "Votre voyage commence ici.",
    lede: "Un compte unique pour retrouver vos réservations, vos billets QR et l'ensemble de vos trajets.",
    items: [
      { icon: TicketCheck, text: "Billets QR générés automatiquement" },
      { icon: ShieldCheck, text: "Sièges validés côté serveur" },
      { icon: CircleCheck, text: "Historique complet de vos réservations" },
    ],
  },
  driver: {
    eyebrow: "Espace chauffeurs",
    title: "Votre service commence ici.",
    lede: "Un scan de votre badge suffit pour ouvrir votre espace et contrôler les billets à bord.",
    items: [
      { icon: QrCode, text: "Connexion en un scan, sans mot de passe" },
      { icon: TicketCheck, text: "Contrôle des billets des passagers" },
      { icon: ShieldCheck, text: "Badge perdu ? L'administration le remplace" },
    ],
  },
};

const HEADINGS: Record<AuthMode, { eyebrow: string; title: string; text: string }> = {
  login: { eyebrow: "Connexion", title: "Bon retour parmi nous", text: "Accédez à vos réservations et à vos billets." },
  driver: { eyebrow: "Connexion chauffeur", title: "Scannez votre badge", text: "Utilisez le badge QR remis par l'administration. Aucun e-mail ni mot de passe n'est nécessaire." },
  register: { eyebrow: "Inscription", title: "Créer un compte passager", text: "Quelques informations suffisent pour réserver votre prochain trajet." },
};

function loginHref(driver: boolean, next?: string) {
  const params = new URLSearchParams();
  if (driver) params.set("as", "chauffeur");
  if (next) params.set("next", next);
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}

export function AuthShell({ children, mode, next }: { children: ReactNode; mode: AuthMode; next?: string }) {
  const aside = mode === "driver" ? ASIDE.driver : ASIDE.passenger;
  const heading = HEADINGS[mode];
  return (
    <div className="auth-layout">
      <aside className="auth-aside">
        <Link href="/" className="brand"><span className="brand-mark brand-logo" style={{ background: "transparent" }}><img src="/transtu-logo.png" alt="" width={112} height={32} /></span>TRANSTU</Link>
        <div style={{ position: "relative", zIndex: 1 }}>
          <div className="eyebrow" style={{ color: "#66d9bb" }}>{aside.eyebrow}</div>
          <h2 className="display" style={{ fontSize: "clamp(2.2rem, 4vw, 3.7rem)", marginTop: 18 }}>{aside.title}</h2>
          <p style={{ color: "#a9bdc4", maxWidth: 420, lineHeight: 1.7, marginTop: 18 }}>{aside.lede}</p>
          <div style={{ display: "grid", gap: 14, marginTop: 38 }}>
            {aside.items.map((item) => (
              <div key={item.text} style={{ display: "flex", alignItems: "center", gap: 11, color: "#d3e0e2", fontSize: "0.9rem" }}>
                <span style={{ width: 32, height: 32, borderRadius: 8, background: "rgba(102,217,187,.12)", color: "#66d9bb", display: "grid", placeItems: "center" }}><item.icon size={16} /></span>
                {item.text}
              </div>
            ))}
          </div>
        </div>
        <div style={{ position: "relative", zIndex: 1, color: "#6f8b93", fontSize: "0.75rem" }}>Plateforme de transport et de réservation en ligne</div>
      </aside>
      <main className="auth-main">
        <div className="auth-form">
          <Link href="/" className="brand auth-mobile-brand" aria-label="TRANSTU, accueil"><span className="brand-mark brand-logo"><img src="/transtu-logo.png" alt="" width={112} height={32} /></span>TRANSTU</Link>
          {mode !== "register" ? (
            <nav className="auth-tabs" aria-label="Mode de connexion">
              <Link href={loginHref(false, next)} className="auth-tab" aria-current={mode === "login" ? "page" : undefined} replace scroll={false}>
                <Mail size={15} aria-hidden="true" /> Par e-mail
              </Link>
              <Link href={loginHref(true, next)} className="auth-tab" aria-current={mode === "driver" ? "page" : undefined} replace scroll={false}>
                <QrCode size={15} aria-hidden="true" /> Badge chauffeur
              </Link>
            </nav>
          ) : null}
          <div style={{ marginBottom: 28 }}>
            <div className="eyebrow">{heading.eyebrow}</div>
            <h1 className="page-title" style={{ marginTop: 8, fontSize: "2rem" }}>{heading.title}</h1>
            <p className="muted" style={{ fontSize: "0.9rem", marginTop: 8 }}>{heading.text}</p>
          </div>
          {children}
          <p style={{ textAlign: "center", marginTop: 22, fontSize: "0.86rem", color: "var(--muted)" }}>
            {mode === "driver" ? (
              <>Pas encore de badge ? Demandez-le à l&apos;administration.</>
            ) : (
              <>
                {mode === "login" ? "Pas encore de compte ? " : "Déjà inscrit ? "}
                <Link href={mode === "login" ? "/register" : "/login"} style={{ color: "var(--teal)", fontWeight: 700 }}>
                  {mode === "login" ? "S'inscrire" : "Se connecter"}
                </Link>
              </>
            )}
          </p>
          <div style={{ textAlign: "center", marginTop: 20 }}><Link href="/" className="muted" style={{ fontSize: "0.8rem" }}>← Retour à l&apos;accueil</Link></div>
        </div>
      </main>
    </div>
  );
}
