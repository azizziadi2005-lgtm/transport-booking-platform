import Link from "next/link";
import {
  ArrowUpRight, BusFront, CalendarClock, CircleCheck, QrCode, Ticket, TrendingDown,
} from "lucide-react";
import { ActivityChart } from "@/components/admin/ActivityChart";
import { Reveal } from "@/components/ui/Reveal";
import { serverApi } from "@/lib/server-api";
import type { AdminStatsDTO } from "@/lib/types";
import { cookies } from "next/headers";
import { formatDateTime } from "@/components/trips/TripCard";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const store = await cookies();
  const session = store.get("transport_session")?.value;
  const stats = await serverApi<AdminStatsDTO>("/api/admin/stats", {
    headers: session ? { cookie: `transport_session=${session}` } : {},
  });
  const kpis = [
    { label: "Réservations", value: stats.totalReservations, icon: Ticket, tone: "var(--teal)", note: `${stats.confirmedReservations} confirmées` },
    { label: "Taux d'annulation", value: `${stats.cancellationRate}%`, icon: TrendingDown, tone: "var(--danger)", note: `${stats.cancelledReservations} annulées` },
    { label: "Trajets", value: stats.totalTrips, icon: CalendarClock, tone: "var(--info)", note: `${stats.upcomingTrips} à venir` },
    { label: "Flotte", value: stats.totalBuses, icon: BusFront, tone: "var(--amber)", note: `${stats.availableBuses} disponibles` },
    { label: "Billets validés", value: stats.validatedTickets, icon: QrCode, tone: "var(--teal)", note: `${stats.totalDrivers} chauffeurs enregistrés` },
  ];

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 26 }}>
        <div>
          <div className="eyebrow">Centre d&apos;exploitation</div>
          <h1 className="page-title" style={{ marginTop: 8 }}>Vue d&apos;ensemble</h1>
          <p className="muted" style={{ marginTop: 8, fontSize: "0.9rem" }}>Activité calculée à partir des enregistrements de la base de données.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/admin/trips" className="btn btn-outline btn-sm">Planifier un trajet</Link>
          <Link href="/admin/verify" className="btn btn-accent btn-sm"><QrCode size={15} /> Vérifier un billet</Link>
        </div>
      </div>

      <Reveal stagger={0.05} className="kpi-grid" style={{ marginBottom: 22 }}>
        {kpis.map((kpi) => (
          <div className="kpi-card" key={kpi.label}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <span className="label">{kpi.label}</span>
              <span style={{ width: 32, height: 32, borderRadius: 9, display: "grid", placeItems: "center", background: "#f4f7f5", color: kpi.tone }}><kpi.icon size={17} /></span>
            </div>
            <div className="kpi-value" style={{ marginTop: 14 }}>{kpi.value}</div>
            <div className="hint" style={{ marginTop: 6 }}>{kpi.note}</div>
          </div>
        ))}
      </Reveal>

      <div className="dash-grid">
        <div className="card card-pad">
          <div className="card-head" style={{ marginBottom: 18 }}>
            <div><div className="eyebrow">Activité</div><h2 className="section-title" style={{ fontSize: "1.15rem", marginTop: 5 }}>Réservations par date</h2></div>
            <Link href="/admin/reports" className="btn btn-ghost btn-sm">Rapport détaillé <ArrowUpRight size={14} /></Link>
          </div>
          <ActivityChart data={stats.activity} />
        </div>
        <div className="card card-pad">
          <div className="eyebrow" style={{ marginBottom: 8 }}>Opérations rapides</div>
          <h2 className="section-title" style={{ fontSize: "1.15rem", marginBottom: 16 }}>Accès</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {[
              { href: "/admin/reservations", label: "Gérer les réservations", icon: Ticket },
              { href: "/admin/buses", label: "Gérer la flotte", icon: BusFront },
              { href: "/admin/trips", label: "Gérer les trajets", icon: CalendarClock },
              { href: "/admin/reports", label: "Exporter l'historique", icon: CircleCheck },
            ].map((item) => (
              <Link key={item.href} href={item.href} className="btn btn-outline" style={{ justifyContent: "space-between" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}><item.icon size={16} />{item.label}</span>
                <ArrowUpRight size={15} />
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 18, overflow: "hidden" }}>
        <div className="card-head" style={{ padding: "20px 22px" }}>
          <div><div className="eyebrow">Activité récente</div><h2 className="section-title" style={{ fontSize: "1.15rem", marginTop: 5 }}>Dernières réservations</h2></div>
          <Link href="/admin/reservations" className="btn btn-ghost btn-sm">Tout voir</Link>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Référence</th><th>Passager</th><th>Trajet</th><th>Départ</th><th>Statut</th></tr></thead>
            <tbody>
              {stats.recentReservations.length ? stats.recentReservations.map((item) => (
                <tr key={item.id}>
                  <td data-label="Référence" className="mono" style={{ fontWeight: 700 }}>{item.reference}</td>
                  <td data-label="Passager">{item.user?.fullName ?? "—"}</td>
                  <td data-label="Trajet">{item.trip.departure} → {item.trip.destination}</td>
                  <td data-label="Départ" className="mono">{formatDateTime(item.trip.departAt)}</td>
                  <td data-label="Statut"><span className={`badge ${item.status === "confirmee" ? "badge-success" : "badge-danger"}`}>{item.status === "confirmee" ? "Confirmée" : "Annulée"}</span></td>
                </tr>
              )) : <tr><td colSpan={5} className="muted" style={{ padding: 24 }}>Aucune réservation enregistrée.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
