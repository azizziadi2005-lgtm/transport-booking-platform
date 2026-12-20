import Link from "next/link";
import { ArrowRight, BusFront, CalendarDays, Clock3 } from "lucide-react";
import { TripStatusBadge } from "@/components/ui/Primitives";
import { formatPrice } from "@/lib/format";
import type { TripDTO } from "@/lib/types";

// Always 24-hour Tunisia time (e.g. 14:00, never 2:00 PM), whatever the device's language or time zone.
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", hourCycle: "h23", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const timeFormat = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", hourCycle: "h23", hour: "2-digit", minute: "2-digit" });
export const formatDateTime = (value: string) => dateTimeFormat.format(new Date(value));
export const formatTime = (value: string | null) => (value ? timeFormat.format(new Date(value)) : "—");

/** A departure can still be booked: planned, has seats, and has not left yet (nor is leaving right now). */
export function isDepartureOpen(trip: { status: string; capacity: number; availableSeats: number; departAt: string }, now = Date.now()) {
  return trip.status === "planifie" && trip.capacity > 0 && trip.availableSeats > 0 && new Date(trip.departAt).getTime() > now;
}

/** Short label for a departure that cannot be booked, or null when it is open. */
export function departureClosedLabel(trip: { status: string; capacity: number; availableSeats: number; departAt: string }, now = Date.now()) {
  if (trip.status === "annule") return "Annulé";
  if (trip.status === "termine") return "Terminé";
  if (trip.status === "en_cours" || new Date(trip.departAt).getTime() <= now) return "Parti";
  if (!trip.capacity) return "Indisponible";
  if (trip.availableSeats <= 0) return "Complet";
  return null;
}

export function TripCard({ trip }: { trip: TripDTO }) {
  const full = trip.capacity > 0 && trip.availableSeats === 0;
  return (
    <article className="trip-card">
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <TripStatusBadge status={trip.status} />
          <span className="muted mono" style={{ fontSize: "0.78rem" }}><CalendarDays size={13} style={{ verticalAlign: -2 }} /> {formatDateTime(trip.departAt)}</span>
        </div>
        <div className="route-line">
          <div className="route-end">
            <div className="eyebrow" style={{ fontSize: "0.62rem" }}>Départ</div>
            <h3 style={{ fontSize: "1.25rem", margin: "3px 0 0" }}>{trip.departure}</h3>
            <div className="muted mono" style={{ fontSize: "0.8rem" }}>{formatTime(trip.departAt)}</div>
          </div>
          <div className="route-arrow">
            <ArrowRight size={15} />
          </div>
          <div className="route-end">
            <div className="eyebrow" style={{ fontSize: "0.62rem" }}>Arrivée</div>
            <h3 style={{ fontSize: "1.25rem", margin: "3px 0 0" }}>{trip.destination}</h3>
            <div className="muted mono" style={{ fontSize: "0.8rem" }}>{formatTime(trip.arriveAt)}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 16, fontSize: "0.78rem", color: "var(--ink-soft)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><BusFront size={14} />{trip.bus ? `${trip.bus.brand} ${trip.bus.model} · ${trip.bus.registration}` : "Véhicule à assigner"}</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Clock3 size={14} />{trip.capacity ? (full ? "Complet" : `${trip.availableSeats} siège${trip.availableSeats > 1 ? "s" : ""} disponible${trip.availableSeats > 1 ? "s" : ""}`) : "Capacité non définie"}</span>
        </div>
      </div>
      <div className="trip-card-cta">
        <div className="trip-price">
          <span className="trip-price-label">Prix</span>
          <span className="trip-price-value">{formatPrice(trip.price)}</span>
        </div>
        <Link href={`/trips/${trip.id}`} className={`btn ${full ? "btn-outline" : "btn-primary"}`} aria-label={`Voir le trajet ${trip.departure} vers ${trip.destination}`}>
          {full ? "Détails" : "Choisir"} <ArrowRight size={16} />
        </Link>
      </div>
    </article>
  );
}
