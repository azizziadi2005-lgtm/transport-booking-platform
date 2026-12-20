import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ticketFields } from "@/lib/ticket";
import type { ReservationDTO } from "@/lib/types";

function signingSecret() {
  const key = process.env.SESSION_SECRET;
  if (!key || key.length < 32) throw new Error("SESSION_SECRET must be configured for ticket signing");
  return key;
}

export function signTicket(reservation: ReservationDTO): string {
  const fields = ticketFields(reservation);
  const signature = createHmac("sha256", signingSecret()).update(fields).digest("hex");
  return `${fields}|${signature}`;
}

export function verifyTicket(raw: string, reservation: ReservationDTO): boolean {
  const expected = Buffer.from(signTicket(reservation), "utf8");
  const provided = Buffer.from(raw.trim(), "utf8");
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}
