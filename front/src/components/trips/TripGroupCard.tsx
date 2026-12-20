import Link from "next/link";
import { ArrowRight, BusFront, CalendarDays, Clock3 } from "lucide-react";
import { departureClosedLabel, formatTime, isDepartureOpen } from "@/components/trips/TripCard";
import { formatPrice } from "@/lib/format";
import type { TripDTO } from "@/lib/types";

const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" });
const dayLabelFormat = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", weekday: "long", day: "numeric", month: "long", year: "numeric" });

export type TripGroup = { key: string; departure: string; destination: string; trips: TripDTO[] };

/** Routes that still have a departure to book come first; the rest keep their order. */
export function sortGroupsOpenFirst(groups: TripGroup[], now = Date.now()) {
  const open = (group: TripGroup) => group.trips.some((trip) => isDepartureOpen(trip, now));
  return [...groups.filter(open), ...groups.filter((group) => !open(group))];
}

/** Groups departures of the same route on the same (Tunis) day, keeping the input order of groups. */
export function groupTripsByRouteAndDay(trips: TripDTO[]): TripGroup[] {
  const groups = new Map<string, TripGroup>();
  for (const trip of trips) {
    const key = `${trip.departure}|${trip.destination}|${dayKeyFormat.format(new Date(trip.departAt))}`;
    const group = groups.get(key) ?? { key, departure: trip.departure, destination: trip.destination, trips: [] };
    group.trips.push(trip);
    groups.set(key, group);
  }
  for (const group of groups.values()) group.trips.sort((a, b) => a.departAt.localeCompare(b.departAt));
  return [...groups.values()];
}

export function TripGroupCard({ group, now }: { group: TripGroup; now: number }) {
  const bookable = group.trips.filter((trip) => isDepartureOpen(trip, now));
  const first = bookable[0] ?? group.trips[0];
  const prices = group.trips.map((trip) => trip.price).filter((price) => price > 0);
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const samePrice = prices.every((price) => price === minPrice);

  return (
    <article className={`trip-card${bookable.length ? "" : " is-closed"}`}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <span className="muted mono" style={{ fontSize: "0.78rem", textTransform: "capitalize" }}>
            <CalendarDays size={13} style={{ verticalAlign: -2 }} /> {dayLabelFormat.format(new Date(first.departAt))}
          </span>
          <span className="badge">{group.trips.length} départ{group.trips.length > 1 ? "s" : ""}</span>
        </div>
        <div className="route-line">
          <div className="route-end">
            <div className="eyebrow" style={{ fontSize: "0.62rem" }}>Départ</div>
            <h3 style={{ fontSize: "1.25rem", margin: "3px 0 0" }}>{group.departure}</h3>
          </div>
          <div className="route-arrow"><ArrowRight size={15} /></div>
          <div className="route-end">
            <div className="eyebrow" style={{ fontSize: "0.62rem" }}>Arrivée</div>
            <h3 style={{ fontSize: "1.25rem", margin: "3px 0 0" }}>{group.destination}</h3>
          </div>
        </div>
        <div className="time-chips" aria-label="Horaires de la journée">
          {group.trips.map((trip) => {
            const closed = departureClosedLabel(trip, now);
            const hours = <span className="mono time-chip-hours">{formatTime(trip.departAt)} → {formatTime(trip.arriveAt)}</span>;
            if (closed) {
              return (
                <span key={trip.id} className="time-chip is-off" aria-disabled="true" aria-label={`Départ à ${formatTime(trip.departAt)} : ${closed}`}>
                  {hours}
                  <span className="time-chip-meta">{closed}</span>
                </span>
              );
            }
            return (
              <Link
                key={trip.id}
                href={`/trips/${trip.id}`}
                className="time-chip"
                aria-label={`Départ à ${formatTime(trip.departAt)}, arrivée ${formatTime(trip.arriveAt)}`}
              >
                {hours}
                <span className="time-chip-meta">{`${trip.availableSeats} place${trip.availableSeats > 1 ? "s" : ""}`}</span>
              </Link>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 14, fontSize: "0.78rem", color: "var(--ink-soft)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><BusFront size={14} />{first.bus ? `${first.bus.brand} ${first.bus.model}` : "Véhicule à assigner"}</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Clock3 size={14} />{bookable.length ? `${bookable.length} horaire${bookable.length > 1 ? "s" : ""} disponible${bookable.length > 1 ? "s" : ""}` : "Aucun horaire disponible"}</span>
        </div>
      </div>
      <div className="trip-card-cta">
        <div className="trip-price">
          <span className="trip-price-label">{samePrice ? "Prix" : "À partir de"}</span>
          <span className="trip-price-value">{formatPrice(minPrice)}</span>
        </div>
        <Link href={`/trips/${first.id}`} className={`btn ${bookable.length ? "btn-primary" : "btn-outline"}`} aria-label={`Choisir un horaire ${group.departure} vers ${group.destination}`}>
          {bookable.length ? "Choisir" : "Détails"} <ArrowRight size={16} />
        </Link>
      </div>
    </article>
  );
}
