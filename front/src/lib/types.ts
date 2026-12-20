export type Role = "client" | "admin" | "chauffeur";
export type TripStatus = "planifie" | "en_cours" | "termine" | "annule";
export type ReservationStatus = "confirmee" | "annulee";
/** How the passenger paid: a bank card, or a mobile wallet. */
export type PaymentMethod = "carte" | "mobile";
/** "especes" only appears on reservations made before cash was removed. */
export type StoredPaymentMethod = PaymentMethod | "especes";

export interface UserDTO {
  id: number;
  fullName: string;
  /** Driver accounts have none: drivers log in with their QR badge. */
  email: string | null;
  role: Role;
  phone: string | null;
  createdAt: string;
}

export interface BusDTO {
  id: number;
  registration: string;
  brand: string;
  model: string;
  capacity: number;
  seatColumns: number | null;
  aisleAfter: number | null;
  status: "disponible" | "en_service" | "maintenance";
  createdAt: string;
}

export interface DriverDTO {
  id: number;
  fullName: string;
  licenseNumber: string;
  phone: string | null;
  status: "disponible" | "en_service" | "inactif";
  createdAt: string;
  /** When the driver's current login badge was issued (admin driver list only); null when none. */
  badgeIssuedAt?: string | null;
}

/** A driver's login badge: the QR code content and when it was issued. */
export interface DriverBadgeDTO {
  code: string;
  issuedAt: string;
}

export interface TripDTO {
  id: number;
  departure: string;
  destination: string;
  departAt: string;
  arriveAt: string | null;
  busId: number | null;
  driverId: number | null;
  /** Ticket price in Tunisian dinars (TND). */
  price: number;
  status: TripStatus;
  createdAt: string;
  bus: BusDTO | null;
  driver: DriverDTO | null;
  bookedSeats: number;
  capacity: number;
  availableSeats: number;
  occupiedSeats: number[];
  /** Seat the signed-in viewer is still paying for (not counted in occupiedSeats for them). */
  myHeldSeat?: number | null;
  /** All departures of this route on the same day (detail endpoint only), including this one. */
  departures?: DepartureDTO[];
}

export interface DepartureDTO {
  id: number;
  departAt: string;
  arriveAt: string | null;
  status: TripStatus;
  price: number;
  capacity: number;
  availableSeats: number;
}

export interface ReservationDTO {
  id: number;
  reference: string;
  seatNumber: number;
  paymentMethod: StoredPaymentMethod | null;
  /** Amount charged at booking, in TND; null for reservations made before prices existed. */
  amount: number | null;
  status: ReservationStatus;
  validatedAt: string | null;
  /** Admin list only: what happened to the money of a cancelled ticket ("demo": nothing was charged). */
  refundStatus?: "refunded" | "refund_pending" | "demo" | null;
  createdAt: string;
  updatedAt: string;
  ticketToken: string;
  trip: TripDTO;
  user?: UserDTO;
}

export interface AdminStatsDTO {
  totalReservations: number;
  confirmedReservations: number;
  cancelledReservations: number;
  cancellationRate: number;
  totalTrips: number;
  upcomingTrips: number;
  availableBuses: number;
  totalBuses: number;
  totalDrivers: number;
  validatedTickets: number;
  recentReservations: ReservationDTO[];
  activity: { date: string; reservations: number; cancellations: number }[];
}

export interface ReportDTO {
  from: string;
  to: string;
  totals: {
    reservations: number;
    confirmed: number;
    cancelled: number;
    cancellationRate: number;
    trips: number;
  };
  series: { date: string; reservations: number; cancellations: number }[];
  byTrip: { id: number; departure: string; destination: string; departAt: string; reservations: number; cancellations: number }[];
  reservations: ReservationDTO[];
}

/** Same rule as the server: an unused ticket of a trip that has not left yet can still be changed or cancelled. */
export function reservationChangeable(reservation: ReservationDTO, now: number) {
  return reservation.status === "confirmee"
    && !reservation.validatedAt
    && reservation.trip.status === "planifie"
    && new Date(reservation.trip.departAt).getTime() > now;
}

export interface VerifyResultDTO {
  valid: boolean;
  state: "valid" | "already_used" | "cancelled" | "trip_cancelled" | "trip_over" | "wrong_day" | "wrong_trip" | "not_found" | "invalid_format" | "network_error";
  message: string;
  reservation?: ReservationDTO;
}

export const STATUS_LABELS: Record<ReservationStatus, string> = {
  confirmee: "Confirmée",
  annulee: "Annulée",
};

/** Same limit as the backend's MAX_RESERVATIONS_PER_TRIP. */
export const MAX_RESERVATIONS_PER_TRIP = 3;

export const PAYMENT_METHOD_LABELS: Record<StoredPaymentMethod, string> = {
  carte: "Carte bancaire",
  mobile: "Paiement mobile",
  especes: "Espèces",
};

export function paymentLabel(method: StoredPaymentMethod | null | undefined) {
  return method ? PAYMENT_METHOD_LABELS[method] : "—";
}

export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  planifie: "Planifié",
  en_cours: "En cours",
  termine: "Terminé",
  annule: "Annulé",
};
