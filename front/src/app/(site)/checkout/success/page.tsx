import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { CircleAlert, Clock3, RotateCcw } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { serverApi } from "@/lib/server-api";

export const dynamic = "force-dynamic";

type CheckoutResult = {
  status: "paid" | "pending" | "expired" | "cancelled" | "refund_pending" | "refunded" | "error" | "unknown";
  reservationId?: number;
  tripId?: number;
};

export default async function CheckoutSuccessPage({ searchParams }: { searchParams: Promise<{ hold?: string }> }) {
  const [query, user] = await Promise.all([searchParams, getSessionUser()]);
  const holdId = Number(query.hold);
  if (!Number.isInteger(holdId) || holdId <= 0) redirect("/reservations");
  const selfHref = `/checkout/success?hold=${holdId}`;
  if (!user) redirect(`/login?next=${encodeURIComponent(selfHref)}`);

  const store = await cookies();
  const session = store.get("transport_session")?.value;
  const headers: Record<string, string> = session ? { cookie: `transport_session=${session}` } : {};
  let result: CheckoutResult | null = null;
  try {
    result = await serverApi<CheckoutResult>(`/api/checkout/holds/${holdId}`, { headers });
  } catch { /* shown below as "still processing" */ }

  if (result?.status === "paid" && result.reservationId) {
    redirect(`/reservations/${result.reservationId}?confirmed=1`);
  }

  const tripHref = result?.tripId ? `/trips/${result.tripId}` : "/trips";
  const view = result?.status === "refunded"
    ? { icon: RotateCcw, title: "Siège indisponible — vous êtes remboursé", text: "Ce siège a été attribué à un autre passager pendant votre paiement. Le montant a été remboursé intégralement sur votre moyen de paiement (comptez quelques jours selon votre banque)." }
    : result?.status === "refund_pending"
      ? { icon: RotateCcw, title: "Siège indisponible — remboursement en cours", text: `Ce siège a été attribué à un autre passager pendant votre paiement. Notre équipe vous rembourse intégralement ; indiquez la référence PAY-${holdId} si vous nous contactez.` }
    : result?.status === "error"
      ? { icon: CircleAlert, title: "Paiement à vérifier", text: `Votre paiement a été reçu mais n'a pas pu être rattaché à votre réservation. Contactez-nous avec la référence PAY-${holdId}.` }
    : result?.status === "expired" || result?.status === "cancelled"
      ? { icon: CircleAlert, title: "Paiement non abouti", text: "La session de paiement a expiré ou a été annulée. Aucun montant n'a été débité. Vous pouvez choisir à nouveau un siège." }
      : { icon: Clock3, title: "Paiement en cours de confirmation", text: "Flouci n'a pas encore confirmé votre paiement. Cela prend généralement quelques secondes : actualisez cette page dans un instant." };

  return (
    <div className="shell" style={{ paddingTop: 60, maxWidth: 640 }}>
      <div className="panel card-pad" style={{ display: "grid", gap: 16, textAlign: "center", justifyItems: "center" }}>
        <view.icon size={34} style={{ color: "var(--teal)" }} />
        <h1 className="section-title" style={{ margin: 0 }}>{view.title}</h1>
        <p className="muted" style={{ margin: 0, fontSize: "0.92rem" }}>{view.text}</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          {result?.status === "pending" || !result ? (
            <Link href={selfHref} className="btn btn-primary">Actualiser</Link>
          ) : (
            <Link href={tripHref} className="btn btn-primary">Choisir un siège</Link>
          )}
          <Link href="/reservations" className="btn btn-outline">Mes réservations</Link>
        </div>
      </div>
    </div>
  );
}
