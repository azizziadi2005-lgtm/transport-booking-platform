import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, BadgeCheck, CircleCheck, Clock3, Info, MapPin } from "lucide-react";
import { Ticket } from "@/components/tickets/Ticket";
import { CancelReservationButton, ReservationModify } from "@/components/reservations/ReservationActions";
import { getSessionUser } from "@/lib/auth";
import { formatDateTime } from "@/components/trips/TripCard";
import { cookies } from "next/headers";
import { serverApi } from "@/lib/server-api";
import { formatPrice, requestTime } from "@/lib/format";
import { paymentLabel, reservationChangeable, type ReservationDTO, type TripDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ReservationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ confirmed?: string }>;
}) {
  const [{ id }, query, user] = await Promise.all([params, searchParams, getSessionUser()]);
  if (!user) redirect(`/login?next=/reservations/${id}`);
  const store = await cookies();
  const session = store.get("transport_session")?.value;
  const headers: Record<string, string> = session ? { cookie: `transport_session=${session}` } : {};
  let reservation: ReservationDTO | null = null;
  try {
    const data = await serverApi<{ reservation: ReservationDTO }>(`/api/reservations/${Number(id)}`, { headers });
    reservation = data.reservation;
  } catch {}
  if (!reservation) notFound();
  const queryRoute = new URLSearchParams({ departure: reservation.trip.departure, destination: reservation.trip.destination });
  let allSameRoute: TripDTO[] = [];
  try {
    const data = await serverApi<{ trips: TripDTO[] }>(`/api/trips?${queryRoute}`);
    allSameRoute = data.trips;
  } catch { /* the ticket must still render if alternatives cannot be loaded */ }
  const now = requestTime();
  const changeable = reservationChangeable(reservation, now);
  // Same rule as the server: other departures of exactly this route, at no higher fare than what was paid.
  // (The search matches names partially, so "Tunis" also returns "Tunis Marine".)
  const alternatives = allSameRoute.filter(
    (trip) => trip.departure === reservation.trip.departure
      && trip.destination === reservation.trip.destination
      && new Date(trip.departAt).getTime() > now
      && trip.status === "planifie"
      && trip.capacity > 0
      && (reservation.amount === null || trip.price <= reservation.amount),
  );

  return (
    <div className="shell" style={{ paddingTop: 42 }}>
      <Link href="/reservations" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0, marginBottom: 18 }}><ArrowLeft size={15} /> Mes réservations</Link>
      {query.confirmed === "1" && reservation.status === "confirmee" ? (
        <div className="card card-pad" style={{ display: "flex", gap: 12, alignItems: "center", borderColor: "#b7ddcc", background: "var(--success-soft)", marginBottom: 24 }}>
          <CircleCheck size={22} style={{ color: "var(--success)" }} />
          <div><strong>Réservation confirmée</strong><div className="muted" style={{ fontSize: "0.85rem" }}>Votre billet QR a été généré avec succès. Présentez-le lors du contrôle.</div></div>
        </div>
      ) : null}
      <div className="page-head-row">
        <div>
          <div className="eyebrow">Billet · {reservation.reference}</div>
          <h1 className="page-title" style={{ marginTop: 8 }}>Votre réservation</h1>
          <p className="muted" style={{ marginTop: 8, fontSize: "0.9rem" }}>Créée le {formatDateTime(reservation.createdAt)}</p>
        </div>
        {changeable ? <CancelReservationButton reservation={reservation} /> : null}
      </div>

      <div className="res-grid">
        <Ticket reservation={reservation} />
        <div className="res-side">
          <div className="panel card-pad">
            <div className="eyebrow" style={{ marginBottom: 16 }}>Détails</div>
            <dl style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "11px 12px", margin: 0, fontSize: "0.88rem" }}>
              <dt className="muted">Passager</dt><dd style={{ margin: 0, textAlign: "right", fontWeight: 600 }}>{reservation.user?.fullName ?? "—"}</dd>
              <dt className="muted">Référence</dt><dd className="mono" style={{ margin: 0, textAlign: "right" }}>{reservation.reference}</dd>
              <dt className="muted">Itinéraire</dt><dd style={{ margin: 0, textAlign: "right" }}>{reservation.trip.departure} → {reservation.trip.destination}</dd>
              <dt className="muted">Départ</dt><dd className="mono" style={{ margin: 0, textAlign: "right" }}>{formatDateTime(reservation.trip.departAt)}</dd>
              <dt className="muted">Siège</dt><dd className="mono" style={{ margin: 0, textAlign: "right", fontWeight: 700 }}>N° {reservation.seatNumber}</dd>
              <dt className="muted">Paiement</dt><dd style={{ margin: 0, textAlign: "right" }}>{paymentLabel(reservation.paymentMethod)}</dd>
              <dt className="muted">Montant payé</dt><dd className="mono" style={{ margin: 0, textAlign: "right", fontWeight: 700 }}>{formatPrice(reservation.amount)}</dd>
              <dt className="muted">Véhicule</dt><dd style={{ margin: 0, textAlign: "right" }}>{reservation.trip.bus ? `${reservation.trip.bus.registration}` : "Non assigné"}</dd>
              <dt className="muted">Validation</dt><dd style={{ margin: 0, textAlign: "right" }}>{reservation.validatedAt ? formatDateTime(reservation.validatedAt) : "En attente"}</dd>
            </dl>
          </div>
          <div className="panel card-pad">
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 16 }}><Clock3 size={18} style={{ color: "var(--teal)" }} /><h2 className="section-title" style={{ fontSize: "1.1rem", margin: 0 }}>Modifier la réservation</h2></div>
            {!changeable ? (
              <div style={{ display: "flex", gap: 10, color: "var(--muted)", fontSize: "0.85rem" }}><Info size={16} /> {reservation.status !== "confirmee" ? "Cette réservation est annulée." : reservation.validatedAt ? "Ce billet a déjà été validé à bord : il ne peut plus être modifié." : "Ce trajet est déjà parti : la réservation ne peut plus être modifiée."}</div>
            ) : alternatives.length ? (
              <ReservationModify reservation={reservation} alternatives={alternatives} />
            ) : (
              <div style={{ display: "flex", gap: 10, color: "var(--muted)", fontSize: "0.85rem" }}><Info size={16} /> Aucun autre départ disponible sur cet itinéraire pour le moment.</div>
            )}
          </div>
          <div className="hint" style={{ display: "flex", gap: 8 }}><MapPin size={15} style={{ flex: "none" }} /> Les modifications sont enregistrées uniquement si un siège est disponible sur le nouveau trajet.</div>
          <div className="hint" style={{ display: "flex", gap: 8 }}><BadgeCheck size={15} style={{ flex: "none" }} /> Le QR code contient la référence, le siège, la date et l&apos;heure du trajet.</div>
        </div>
      </div>
    </div>
  );
}
