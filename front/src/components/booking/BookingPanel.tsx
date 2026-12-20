"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CreditCard, LockKeyhole, ShieldCheck, Smartphone, Timer } from "lucide-react";
import { SeatMap } from "@/components/booking/SeatMap";
import { departureClosedLabel, formatDateTime, formatTime } from "@/components/trips/TripCard";
import { apiFetch } from "@/lib/client/api";
import { useToast } from "@/components/ui/Toast";
import { formatPrice, requestTime } from "@/lib/format";
import { MAX_RESERVATIONS_PER_TRIP, type TripDTO, type UserDTO } from "@/lib/types";

export function BookingPanel({ trip, user, cancelledHoldId, myReservationCount = 0 }: {
  trip: TripDTO;
  user: UserDTO | null;
  cancelledHoldId?: number;
  myReservationCount?: number;
}) {
  const router = useRouter();
  const toast = useToast();
  // A seat this passenger left the payment page for stays selected for them.
  const [seat, setSeat] = useState<number | null>(cancelledHoldId ? null : trip.myHeldSeat ?? null);
  const [heldSeat, setHeldSeat] = useState<number | null>(cancelledHoldId ? null : trip.myHeldSeat ?? null);
  const [occupied, setOccupied] = useState<number[]>(trip.occupiedSeats);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isPast = new Date(trip.departAt).getTime() <= requestTime();
  const unpriced = !(trip.price > 0);
  const limitReached = myReservationCount >= MAX_RESERVATIONS_PER_TRIP;
  const unavailable = isPast || unpriced || limitReached || trip.status === "annule" || !trip.capacity || trip.availableSeats <= 0;

  // Back from the payment page without paying: free the held seat so it shows as available again.
  useEffect(() => {
    if (!cancelledHoldId) return;
    let active = true;
    apiFetch<{ released: boolean; reservationId?: number }>(`/api/checkout/holds/${cancelledHoldId}`, { method: "DELETE" })
      .then(async (outcome) => {
        // The payment actually went through: go to the ticket instead.
        if (outcome.reservationId) {
          router.replace(`/reservations/${outcome.reservationId}?confirmed=1`);
          return null;
        }
        return apiFetch<{ trip: TripDTO }>(`/api/trips/${trip.id}`);
      })
      .then((fresh) => {
        if (!active || !fresh) return;
        setOccupied(fresh.trip.occupiedSeats);
        toast("Paiement annulé. Votre siège a été libéré.", "error");
        router.replace(`/trips/${trip.id}`, { scroll: false });
      })
      .catch(() => { /* the hold expires on its own after 35 minutes */ });
    return () => { active = false; };
  }, [cancelledHoldId, trip.id, router, toast]);

  // Coming back with the browser's back button can restore this page from cache, as it was
  // before leaving for the payment page: reload the seats so they reflect the unfinished payment.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy(false);
      apiFetch<{ trip: TripDTO }>(`/api/trips/${trip.id}`)
        .then((fresh) => {
          setOccupied(fresh.trip.occupiedSeats);
          const mine = fresh.trip.myHeldSeat ?? null;
          setHeldSeat(mine);
          setSeat((current) => mine ?? (current && fresh.trip.occupiedSeats.includes(current) ? null : current));
        })
        .catch(() => { /* keep what is shown */ });
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [trip.id]);

  async function confirm() {
    if (!seat) return;
    setBusy(true);
    setError("");
    try {
      const data = await apiFetch<{ checkoutUrl: string }>("/api/reservations", {
        method: "POST",
        body: JSON.stringify({ tripId: trip.id, seatNumber: seat }),
      });
      window.location.assign(data.checkoutUrl);
      return; // keep the button busy while the browser leaves for the payment page
    } catch (err) {
      const message = err instanceof Error ? err.message : "La réservation a échoué.";
      setError(message);
      toast(message, "error");
      if (message.includes("réservé")) {
        try {
          const fresh = await apiFetch<{ trip: TripDTO }>(`/api/trips/${trip.id}`);
          setOccupied(fresh.trip.occupiedSeats);
          setSeat(null);
        } catch { /* keep previous availability */ }
      }
    }
    setBusy(false);
  }

  const departures = trip.departures ?? [];
  const pickTime = departures.length > 1;
  const step = (n: number) => (pickTime ? n + 1 : n);

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="panel card-pad booking-steps">
      {pickTime ? (
        <div className="booking-step">
          <div className="booking-step-head">
            <span className="step-title"><span className="step-num" aria-hidden="true">1</span> Choisir l&apos;horaire</span>
            <span className="muted booking-step-note">{departures.length} départs ce jour-là</span>
          </div>
          <div className="time-chips" role="list" aria-label="Horaires disponibles">
            {departures.map((item) => {
              const current = item.id === trip.id;
              const closed = departureClosedLabel(item);
              if (closed && !current) {
                return (
                  <span key={item.id} role="listitem" className="time-chip is-off" title="Cet horaire n'est plus réservable">
                    <span className="mono time-chip-hours">{formatTime(item.departAt)} → {formatTime(item.arriveAt)}</span>
                    <span className="time-chip-meta">{closed}</span>
                  </span>
                );
              }
              return (
                <Link
                  key={item.id}
                  role="listitem"
                  href={`/trips/${item.id}`}
                  scroll={false}
                  replace
                  aria-current={current ? "true" : undefined}
                  className={`time-chip${current ? " is-current" : ""}${closed ? " is-off" : ""}`}
                >
                  <span className="mono time-chip-hours">{formatTime(item.departAt)} → {formatTime(item.arriveAt)}</span>
                  <span className="time-chip-meta">
                    {closed ?? `${item.availableSeats} place${item.availableSeats > 1 ? "s" : ""}`}
                    {item.price !== trip.price ? ` · ${formatPrice(item.price)}` : ""}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}
      <div className="booking-step">
        <div className="booking-step-head">
          <span className="step-title"><span className="step-num" aria-hidden="true">{step(1)}</span> Choisir votre siège</span>
          <span className="muted booking-step-note">
            {trip.bus ? `${trip.bus.brand} ${trip.bus.model} · ${trip.bus.registration} · ${trip.capacity} sièges` : "Véhicule à assigner par l'administration."}
          </span>
        </div>
      </div>
      </div>
      {heldSeat && !unavailable ? (
        <div className="held-notice" role="status">
          <Timer size={16} aria-hidden="true" />
          <span>Votre paiement pour le siège <strong>N° {heldSeat}</strong> n&apos;est pas terminé. Il vous reste réservé quelques minutes : payez-le ou choisissez un autre siège.</span>
        </div>
      ) : null}
      <SeatMap capacity={trip.capacity} seatColumns={trip.bus?.seatColumns} aisleAfter={trip.bus?.aisleAfter} destination={trip.destination} registration={trip.bus?.registration} occupied={occupied} selected={seat} onSelect={(value) => { setSeat(value); setError(""); }} />

      {user && !unavailable ? (
        <div>
          <div className="booking-step-head">
            <span className="step-title"><span className="step-num" aria-hidden="true">{step(2)}</span> Paiement</span>
            <span className="muted booking-step-note">Paiement sécurisé en ligne</span>
          </div>
          <div className="pay-box">
            <div className="pay-methods">
              <span className="pay-method"><CreditCard size={16} aria-hidden="true" /> Carte bancaire</span>
              <span className="pay-method"><Smartphone size={16} aria-hidden="true" /> Paiement mobile</span>
            </div>
            <p className="hint" style={{ margin: 0 }}>
              Vous serez redirigé vers la page de paiement sécurisée, en dinars tunisiens. Votre siège est bloqué pendant 30 minutes, et votre billet est émis dès que le paiement est accepté.
            </p>
          </div>
        </div>
      ) : null}

      <div className="panel card-pad recap-card">
        <div className="eyebrow" style={{ marginBottom: 12 }}>Récapitulatif</div>
        <dl style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "10px 12px", margin: 0, fontSize: "0.88rem" }}>
          <dt className="muted">Itinéraire</dt><dd style={{ margin: 0, fontWeight: 650, textAlign: "right" }}>{trip.departure} → {trip.destination}</dd>
          <dt className="muted">Départ</dt><dd className="mono" style={{ margin: 0, textAlign: "right" }}>{formatDateTime(trip.departAt)}</dd>
          <dt className="muted">Siège</dt><dd className="mono" style={{ margin: 0, fontWeight: 700, textAlign: "right", color: seat ? "var(--teal)" : "var(--muted)" }}>{seat ? `N° ${seat}` : "À sélectionner"}</dd>
          <dt className="muted">Prix du billet</dt><dd className="mono" style={{ margin: 0, textAlign: "right" }}>{unpriced ? "Non défini" : formatPrice(trip.price)}</dd>
        </dl>
        <div className="booking-total">
          <span>Total à payer</span>
          <span className="mono">{unpriced ? "—" : formatPrice(trip.price)}</span>
        </div>
        {!user ? (
          <Link href={`/login?next=/trips/${trip.id}`} className="btn btn-primary btn-block"><LockKeyhole size={16} /> Connectez-vous pour réserver</Link>
        ) : unavailable ? (
          <p className="muted" style={{ fontSize: "0.85rem", margin: 0 }}>{isPast ? "Ce trajet est passé." : limitReached ? `Vous avez déjà ${MAX_RESERVATIONS_PER_TRIP} réservations sur ce trajet, le maximum autorisé par passager.` : unpriced ? "Le tarif de ce trajet n'est pas encore défini." : trip.status === "annule" ? "Ce trajet est annulé." : trip.availableSeats <= 0 ? "Tous les sièges sont réservés." : "La réservation n'est pas disponible pour ce trajet."}</p>
        ) : (
          <>
            {myReservationCount > 0 ? (
              <p className="hint" style={{ margin: "0 0 10px" }}>
                Vous avez déjà {myReservationCount} réservation{myReservationCount > 1 ? "s" : ""} sur ce trajet · encore {MAX_RESERVATIONS_PER_TRIP - myReservationCount} possible{MAX_RESERVATIONS_PER_TRIP - myReservationCount > 1 ? "s" : ""} (maximum {MAX_RESERVATIONS_PER_TRIP}).
              </p>
            ) : null}
            <button className="btn btn-accent btn-block btn-lg" disabled={!seat || busy} onClick={confirm}>
              {busy ? <><span className="spinner" /> Ouverture du paiement...</> : <><LockKeyhole size={17} /> {seat ? `Payer ${formatPrice(trip.price)}` : "Choisissez un siège"}</>}
            </button>
            <p className="hint" style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 10 }}><ShieldCheck size={14} /> Vos données bancaires ne sont jamais enregistrées sur nos serveurs.</p>
          </>
        )}
        {error ? <p className="field-error" role="alert" style={{ marginTop: 12 }}>{error}</p> : null}
      </div>
    </div>
  );
}
