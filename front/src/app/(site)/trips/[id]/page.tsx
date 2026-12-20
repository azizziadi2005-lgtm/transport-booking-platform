import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { Armchair, ArrowLeft, BusFront, Hourglass, Tag, UserRound } from "lucide-react";
import { BookingPanel } from "@/components/booking/BookingPanel";
import { TripStatusBadge } from "@/components/ui/Primitives";
import { getSessionUser } from "@/lib/auth";
import { serverApi } from "@/lib/server-api";
import { formatPrice } from "@/lib/format";
import type { ReservationDTO, TripDTO } from "@/lib/types";
import { formatDateTime, formatTime } from "@/components/trips/TripCard";

export const dynamic = "force-dynamic";

export default async function TripDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkout?: string; hold?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const cancelledHoldId = query.checkout === "cancelled" && Number(query.hold) > 0 ? Number(query.hold) : undefined;
  // Sent so the backend recognises a seat this passenger is still paying for as theirs, not taken.
  const session = (await cookies()).get("transport_session")?.value;
  const sessionHeaders: Record<string, string> = session ? { cookie: `transport_session=${session}` } : {};
  let trip: TripDTO | null = null;
  try {
    const data = await serverApi<{ trip: TripDTO }>(`/api/trips/${Number(id)}`, { headers: sessionHeaders });
    trip = data.trip;
  } catch {}
  if (!trip) notFound();
  const user = await getSessionUser();
  let myReservationCount = 0;
  if (user) {
    try {
      const data = await serverApi<{ reservations: ReservationDTO[] }>("/api/reservations", { headers: sessionHeaders });
      myReservationCount = data.reservations.filter((item) => item.trip.id === trip.id && item.status === "confirmee").length;
    } catch { /* the backend still enforces the limit */ }
  }

  const details = [
    { icon: Tag, label: "Prix du billet", value: formatPrice(trip.price) },
    { icon: BusFront, label: "Véhicule", value: trip.bus ? `${trip.bus.brand} ${trip.bus.model} · ${trip.bus.registration}` : "Non assigné" },
    { icon: UserRound, label: "Chauffeur", value: trip.driver ? `${trip.driver.fullName} · Permis ${trip.driver.licenseNumber}` : "Non assigné" },
  ];
  const minutes = trip.arriveAt ? Math.round((new Date(trip.arriveAt).getTime() - new Date(trip.departAt).getTime()) / 60000) : 0;
  const duration = minutes > 0 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}` : null;
  const freeShare = trip.capacity ? trip.availableSeats / trip.capacity : 0;
  const seatLevel = trip.availableSeats <= 0 ? "none" : freeShare <= 0.25 ? "low" : "ok";

  return (
    <>
    <section className="page-band is-compact">
      <div className="shell page-band-inner">
        <Link href="/trips" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0, marginBottom: 14 }}><ArrowLeft size={15} /> Retour aux trajets</Link>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <div className="eyebrow">Détail du trajet · Réf. TR-{String(trip.id).padStart(4, "0")}</div>
          <TripStatusBadge status={trip.status} />
        </div>
        <h1 className="page-title">{trip.departure} <span className="page-band-title-arrow">→</span> {trip.destination}</h1>
        <p className="page-band-lede">Départ le {formatDateTime(trip.departAt)}</p>
      </div>
    </section>
    <div className="shell">
      <div className="detail-grid">
        <div className="panel card-pad trip-info">
          <div className="eyebrow">Informations du trajet</div>
          <ol className="trip-timeline">
            <li>
              <span className="tl-time mono">{formatTime(trip.departAt)}</span>
              <span className="tl-dot" aria-hidden="true" />
              <span className="tl-place"><strong>{trip.departure}</strong><span>Départ · {formatDateTime(trip.departAt)}</span></span>
            </li>
            <li className="is-end">
              <span className="tl-time mono">{formatTime(trip.arriveAt)}</span>
              <span className="tl-dot" aria-hidden="true" />
              <span className="tl-place"><strong>{trip.destination}</strong><span>Arrivée estimée</span></span>
            </li>
          </ol>
          {duration ? <span className="trip-duration"><Hourglass size={13} aria-hidden="true" /> Durée {duration}</span> : null}
          <div className="trip-facts">
            {details.map((item) => (
              <div key={item.label} className="trip-fact">
                <span className="trip-fact-icon" aria-hidden="true"><item.icon size={16} /></span>
                <div style={{ minWidth: 0 }}>
                  <div className="trip-fact-label">{item.label}</div>
                  <div className="trip-fact-value">{item.value}</div>
                </div>
              </div>
            ))}
            <div className="trip-fact">
              <span className="trip-fact-icon" aria-hidden="true"><Armchair size={16} /></span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="trip-fact-label">Disponibilité</div>
                <div className="trip-fact-value">{trip.capacity ? `${trip.availableSeats} / ${trip.capacity} sièges libres` : "Capacité non définie"}</div>
                {trip.capacity ? <div className="seat-meter" data-level={seatLevel} aria-hidden="true"><span style={{ width: `${Math.round(freeShare * 100)}%` }} /></div> : null}
              </div>
            </div>
          </div>
        </div>
        <BookingPanel key={trip.id} trip={trip} user={user} cancelledHoldId={cancelledHoldId} myReservationCount={myReservationCount} />
      </div>
    </div>
    </>
  );
}
