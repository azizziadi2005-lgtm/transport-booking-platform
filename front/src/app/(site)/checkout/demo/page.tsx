import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { CircleAlert } from "lucide-react";
import { DemoCheckout, type DemoHold } from "@/components/booking/DemoCheckout";
import { getSessionUser } from "@/lib/auth";
import { serverApi } from "@/lib/server-api";

export const dynamic = "force-dynamic";

type HoldResponse = DemoHold & {
  status: string;
  provider: "demo" | "flouci";
  reservationId?: number;
};

export default async function DemoCheckoutPage({ searchParams }: { searchParams: Promise<{ hold?: string }> }) {
  const [query, user] = await Promise.all([searchParams, getSessionUser()]);
  const holdId = Number(query.hold);
  if (!Number.isInteger(holdId) || holdId <= 0) redirect("/trips");
  if (!user) redirect(`/login?next=${encodeURIComponent(`/checkout/demo?hold=${holdId}`)}`);

  const store = await cookies();
  const session = store.get("transport_session")?.value;
  const headers: Record<string, string> = session ? { cookie: `transport_session=${session}` } : {};
  let hold: HoldResponse | null = null;
  try {
    hold = await serverApi<HoldResponse>(`/api/checkout/holds/${holdId}`, { headers });
  } catch { /* shown below */ }

  if (hold?.status === "paid" && hold.reservationId) redirect(`/reservations/${hold.reservationId}?confirmed=1`);
  if (hold && hold.provider !== "demo") redirect(`/checkout/success?hold=${holdId}`);

  if (!hold || hold.status !== "pending") {
    return (
      <div className="shell" style={{ paddingTop: 60, maxWidth: 640 }}>
        <div className="panel card-pad" style={{ display: "grid", gap: 16, textAlign: "center", justifyItems: "center" }}>
          <CircleAlert size={34} style={{ color: "var(--teal)" }} />
          <h1 className="section-title" style={{ margin: 0 }}>{hold ? "Paiement non abouti" : "Paiement introuvable"}</h1>
          <p className="muted" style={{ margin: 0, fontSize: "0.92rem" }}>
            {hold ? "Le délai de paiement est dépassé ou le paiement a été annulé. Aucun montant n'a été débité." : "Ce paiement n'existe pas ou ne vous appartient pas."}
          </p>
          <Link href={hold ? `/trips/${hold.tripId}` : "/trips"} className="btn btn-primary">Choisir un siège</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="shell" style={{ paddingTop: 42 }}>
      <DemoCheckout hold={{
        holdId: hold.holdId,
        tripId: hold.tripId,
        seatNumber: hold.seatNumber,
        amount: hold.amount,
        expiresAt: hold.expiresAt,
        trip: hold.trip,
      }} />
    </div>
  );
}
