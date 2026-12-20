"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { CreditCard, LockKeyhole, Smartphone, Timer } from "lucide-react";
import { Field } from "@/components/ui/Primitives";
import { formatDateTime } from "@/components/trips/TripCard";
import { apiFetch } from "@/lib/client/api";
import { formatPrice } from "@/lib/format";

export type DemoHold = {
  holdId: number;
  tripId: number;
  seatNumber: number;
  amount: number;
  expiresAt: string;
  trip: { departure: string; destination: string; departAt: string };
};

// Demo mode accepts only these numbers. The full number is checked here and never sent:
// the server only receives the last 4 digits to know which outcome to simulate.
const TEST_CARDS = [
  { number: "4242424242424242", label: "4242 4242 4242 4242", outcome: "Paiement accepté" },
  { number: "4000000000000002", label: "4000 0000 0000 0002", outcome: "Paiement refusé" },
];

function formatCardNumber(value: string) {
  return value.replace(/\D/g, "").slice(0, 16).replace(/(.{4})/g, "$1 ").trim();
}

function formatExpiry(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

function expiryIsValid(value: string) {
  const match = /^(\d{2})\/(\d{2})$/.exec(value);
  if (!match) return false;
  const month = Number(match[1]);
  if (month < 1 || month > 12) return false;
  const endOfMonth = new Date(2000 + Number(match[2]), month, 1);
  return endOfMonth.getTime() > Date.now();
}

function secondsLeft(expiresAt: string) {
  return Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

export function DemoCheckout({ hold }: { hold: DemoHold }) {
  const router = useRouter();
  const [method, setMethod] = useState<"carte" | "mobile">("carte");
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvc, setCvc] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const cancelHref = `/trips/${hold.tripId}?checkout=cancelled&hold=${hold.holdId}`;
  const expired = remaining === 0;

  useEffect(() => {
    const tick = () => setRemaining(secondsLeft(hold.expiresAt));
    const timer = window.setInterval(tick, 1000);
    const first = window.setTimeout(tick, 0);
    return () => { window.clearInterval(timer); window.clearTimeout(first); };
  }, [hold.expiresAt]);

  async function pay(body: { method: "carte" | "mobile"; testCard?: string }) {
    setBusy(true);
    setError("");
    try {
      const result = await apiFetch<{ status: string; reservationId?: number }>(`/api/checkout/holds/${hold.holdId}/demo-pay`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (result.reservationId) {
        router.push(`/reservations/${result.reservationId}?confirmed=1`);
        router.refresh();
        return;
      }
      setError("Le paiement n'a pas pu être confirmé.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Le paiement a échoué.");
    }
    setBusy(false);
  }

  function submitCard(event: FormEvent) {
    event.preventDefault();
    const digits = number.replace(/\D/g, "");
    if (!name.trim()) return setError("Indiquez le nom du titulaire de la carte.");
    if (!TEST_CARDS.some((card) => card.number === digits)) {
      return setError("Mode démo : seules les cartes de test ci-dessus sont acceptées. N'entrez jamais une vraie carte.");
    }
    if (!expiryIsValid(expiry)) return setError("Date d'expiration invalide ou dépassée (format MM/AA).");
    if (!/^\d{3}$/.test(cvc)) return setError("Le cryptogramme doit contenir 3 chiffres.");
    void pay({ method: "carte", testCard: digits.slice(-4) });
  }

  const minutes = remaining === null ? null : Math.floor(remaining / 60);
  const seconds = remaining === null ? null : String(remaining % 60).padStart(2, "0");

  return (
    <div className="demo-checkout">
      <div className="demo-grid">
        <section className="panel card-pad" aria-labelledby="demo-pay-title">
          <div className="eyebrow" style={{ marginBottom: 8 }}>Paiement</div>
          <h1 id="demo-pay-title" className="section-title" style={{ marginBottom: 14 }}>Réglez votre billet</h1>

          <div className="demo-tabs" role="tablist" aria-label="Moyen de paiement">
            <button type="button" role="tab" aria-selected={method === "carte"} className={`demo-tab${method === "carte" ? " is-active" : ""}`} onClick={() => { setMethod("carte"); setError(""); }}>
              <CreditCard size={16} aria-hidden="true" /> Carte bancaire
            </button>
            <button type="button" role="tab" aria-selected={method === "mobile"} className={`demo-tab${method === "mobile" ? " is-active" : ""}`} onClick={() => { setMethod("mobile"); setError(""); }}>
              <Smartphone size={16} aria-hidden="true" /> Paiement mobile
            </button>
          </div>

          {method === "carte" ? (
            <form onSubmit={submitCard} style={{ display: "grid", gap: 14, marginTop: 16 }} autoComplete="off" noValidate>
              <Field label="Titulaire de la carte" htmlFor="demo-name">
                <input id="demo-name" className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nom et prénom" autoComplete="off" />
              </Field>
              <Field label="Numéro de carte (test)" htmlFor="demo-number">
                <input id="demo-number" className="input mono" inputMode="numeric" value={number} onChange={(event) => setNumber(formatCardNumber(event.target.value))} placeholder="4242 4242 4242 4242" autoComplete="off" />
              </Field>
              <div className="grid-2">
                <Field label="Expiration" htmlFor="demo-expiry">
                  <input id="demo-expiry" className="input mono" inputMode="numeric" value={expiry} onChange={(event) => setExpiry(formatExpiry(event.target.value))} placeholder="MM/AA" autoComplete="off" />
                </Field>
                <Field label="Cryptogramme" htmlFor="demo-cvc">
                  <input id="demo-cvc" className="input mono" inputMode="numeric" value={cvc} onChange={(event) => setCvc(event.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="123" autoComplete="off" />
                </Field>
              </div>
              <button type="submit" className="btn btn-accent btn-block btn-lg" disabled={busy || expired}>
                {busy ? <><span className="spinner" /> Paiement en cours...</> : <><LockKeyhole size={17} /> Payer {formatPrice(hold.amount)}</>}
              </button>
            </form>
          ) : (
            <div style={{ display: "grid", gap: 14, marginTop: 16 }}>
              <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
                En production, le passager valide le paiement depuis son application de paiement mobile. Ici, le bouton simule cette validation.
              </p>
              <button type="button" className="btn btn-accent btn-block btn-lg" disabled={busy || expired} onClick={() => void pay({ method: "mobile" })}>
                {busy ? <><span className="spinner" /> Paiement en cours...</> : <><Smartphone size={17} /> Simuler la validation · {formatPrice(hold.amount)}</>}
              </button>
            </div>
          )}

          {error ? <p className="field-error" role="alert" style={{ marginTop: 12 }}>{error}</p> : null}
          {expired ? <p className="field-error" role="alert" style={{ marginTop: 12 }}>Le délai de paiement est dépassé. <Link href={`/trips/${hold.tripId}`}>Choisir à nouveau un siège</Link></p> : null}

          <div className="divider" style={{ margin: "18px 0 12px" }} />
          <Link href={cancelHref} className="btn btn-ghost btn-sm" style={{ paddingLeft: 0 }}>Annuler et libérer le siège</Link>
        </section>

        <aside style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <div className="panel card-pad">
            <div className="eyebrow" style={{ marginBottom: 12 }}>Votre billet</div>
            <dl style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "10px 12px", margin: 0, fontSize: "0.88rem" }}>
              <dt className="muted">Itinéraire</dt><dd style={{ margin: 0, fontWeight: 650, textAlign: "right" }}>{hold.trip.departure} → {hold.trip.destination}</dd>
              <dt className="muted">Départ</dt><dd className="mono" style={{ margin: 0, textAlign: "right" }}>{formatDateTime(hold.trip.departAt)}</dd>
              <dt className="muted">Siège</dt><dd className="mono" style={{ margin: 0, fontWeight: 700, textAlign: "right" }}>N° {hold.seatNumber}</dd>
            </dl>
            <div className="booking-total"><span>Total</span><span className="mono">{formatPrice(hold.amount)}</span></div>
            <p className="hint" style={{ display: "flex", gap: 6, alignItems: "center", margin: 0 }}>
              <Timer size={14} aria-hidden="true" />
              {remaining === null ? "Siège bloqué pour vous." : expired ? "Délai dépassé." : `Siège bloqué encore ${minutes} min ${seconds} s.`}
            </p>
          </div>

          <div className="panel card-pad">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Cartes de test</div>
            <ul className="demo-cards">
              {TEST_CARDS.map((card) => (
                <li key={card.number}>
                  <button type="button" className="demo-card" onClick={() => { setMethod("carte"); setNumber(card.label); setError(""); }}>
                    <span className="mono">{card.label}</span>
                    <span className="hint">{card.outcome}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="hint" style={{ margin: "10px 0 0" }}>N&apos;importe quelle date future et n&apos;importe quel cryptogramme à 3 chiffres.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
