import type { ReservationDTO } from "@/lib/types";

export const TICKET_PREFIX = "TRANSTU:v1";

/** Canonical v1 payload: reference, seat number, UTC trip date and UTC trip time. */
export function ticketFields(reservation: ReservationDTO): string {
  const date = reservation.trip.departAt.slice(0, 10);
  const time = reservation.trip.departAt.slice(11, 16);
  return [TICKET_PREFIX, reservation.reference, String(reservation.seatNumber), date, time].join("|");
}

/** The QR is always generated from the signed token returned by our API. */
export function ticketPayload(reservation: ReservationDTO): string {
  return reservation.ticketToken;
}

export function referenceFromPayload(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (!value.startsWith(`${TICKET_PREFIX}|`)) {
    return /^RSV-[A-Z0-9]{10,24}$/i.test(value) ? value.toUpperCase() : null;
  }
  const sections = value.split("|");
  if (sections.length !== 6) return null;
  return /^RSV-[A-Z0-9]{10,24}$/.test(sections[1]) ? sections[1] : null;
}
