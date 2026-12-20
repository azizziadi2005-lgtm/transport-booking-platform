import { sql } from "drizzle-orm";
import {
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("user_role", ["client", "admin", "chauffeur"]);
export const busStatusEnum = pgEnum("bus_status", ["disponible", "en_service", "maintenance"]);
export const driverStatusEnum = pgEnum("driver_status", ["disponible", "en_service", "inactif"]);
export const tripStatusEnum = pgEnum("trip_status", ["planifie", "en_cours", "termine", "annule"]);
export const reservationStatusEnum = pgEnum("reservation_status", ["confirmee", "annulee"]);

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    role: roleEnum("role").notNull().default("client"),
    phone: varchar("phone", { length: 40 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

export const buses = pgTable(
  "buses",
  {
    id: serial("id").primaryKey(),
    registration: varchar("registration", { length: 40 }).notNull(),
    brand: varchar("brand", { length: 80 }).notNull(),
    model: varchar("model", { length: 80 }).notNull(),
    capacity: integer("capacity").notNull(),
    seatColumns: integer("seat_columns"),
    aisleAfter: integer("aisle_after"),
    status: busStatusEnum("status").notNull().default("disponible"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("buses_registration_unique").on(table.registration)],
);

export const drivers = pgTable(
  "drivers",
  {
    id: serial("id").primaryKey(),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    licenseNumber: varchar("license_number", { length: 60 }).notNull(),
    phone: varchar("phone", { length: 40 }),
    status: driverStatusEnum("status").notNull().default("disponible"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("drivers_license_unique").on(table.licenseNumber)],
);

export const trips = pgTable(
  "trips",
  {
    id: serial("id").primaryKey(),
    departure: varchar("departure", { length: 120 }).notNull(),
    destination: varchar("destination", { length: 120 }).notNull(),
    departAt: timestamp("depart_at", { withTimezone: true }).notNull(),
    arriveAt: timestamp("arrive_at", { withTimezone: true }),
    busId: integer("bus_id").references(() => buses.id, { onDelete: "set null" }),
    driverId: integer("driver_id").references(() => drivers.id, { onDelete: "set null" }),
    status: tripStatusEnum("status").notNull().default("planifie"),
    price: numeric("price", { precision: 10, scale: 3 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("trips_search_idx").on(table.departure, table.destination, table.departAt),
    index("trips_date_idx").on(table.departAt),
  ],
);

export const reservations = pgTable(
  "reservations",
  {
    id: serial("id").primaryKey(),
    reference: varchar("reference", { length: 32 }).notNull(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tripId: integer("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "restrict" }),
    seatNumber: integer("seat_number").notNull(),
    paymentMethod: varchar("payment_method", { length: 20 }),
    amount: numeric("amount", { precision: 10, scale: 3 }),
    status: reservationStatusEnum("status").notNull().default("confirmee"),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("reservations_reference_unique").on(table.reference),
    uniqueIndex("reservations_active_seat_unique")
      .on(table.tripId, table.seatNumber)
      .where(sql`status = 'confirmee'`),
    index("reservations_user_idx").on(table.userId),
    index("reservations_trip_idx").on(table.tripId),
  ],
);

export type UserRecord = typeof users.$inferSelect;
export type BusRecord = typeof buses.$inferSelect;
export type DriverRecord = typeof drivers.$inferSelect;
export type TripRecord = typeof trips.$inferSelect;
export type ReservationRecord = typeof reservations.$inferSelect;

export const seatLock = sql`reservations_active_seat_unique`;
