"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Download, FileBarChart, RefreshCw } from "lucide-react";
import { ActivityChart } from "@/components/admin/ActivityChart";
import { apiFetch } from "@/lib/client/api";
import { useToast } from "@/components/ui/Toast";
import type { ReportDTO } from "@/lib/types";

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (days: number) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

export function ReportsView() {
  const toast = useToast();
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(today());
  const [report, setReport] = useState<ReportDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const latest = useRef(0);
  const load = useCallback((start: string, end: string) => {
    const request = ++latest.current; // a slower, older answer must not replace a newer one
    return apiFetch<ReportDTO>(`/api/admin/reports?from=${start}&to=${end}`)
      .then((data) => { if (request === latest.current) setReport(data); })
      .catch((error) => toast(error instanceof Error ? error.message : "Rapport indisponible.", "error"))
      .finally(() => { if (request === latest.current) setLoading(false); });
  }, [toast]);

  useEffect(() => { void load(from, to); }, [load, from, to]);

  function refresh() {
    setLoading(true);
    void load(from, to);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    refresh();
  }

  return (
    <>
      <div className="card card-pad" style={{ marginBottom: 18 }}>
        <form onSubmit={submit} className="report-form">
          <div className="field"><label className="label" htmlFor="report-from">Du</label><input id="report-from" type="date" className="input" value={from} onChange={(event) => setFrom(event.target.value)} required /></div>
          <div className="field"><label className="label" htmlFor="report-to">Au</label><input id="report-to" type="date" className="input" value={to} onChange={(event) => setTo(event.target.value)} required /></div>
          <button className="btn btn-primary" type="submit">Générer</button>
          <button className="btn btn-outline" type="button" onClick={refresh} aria-label="Actualiser"><RefreshCw size={15} /></button>
          <a className="btn btn-accent" href={`/api/admin/reports/export?from=${from}&to=${to}`}><Download size={15} /> Exporter CSV</a>
        </form>
      </div>

      {loading ? <div className="card card-pad"><span className="muted"><span className="spinner" /> Calcul du rapport...</span></div> : report ? (
        <div style={{ display: "grid", gap: 18 }}>
          <div className="kpi-grid">
            {[
              { label: "Réservations", value: report.totals.reservations },
              { label: "Confirmées", value: report.totals.confirmed },
              { label: "Annulées", value: report.totals.cancelled },
              { label: "Taux d'annulation", value: `${report.totals.cancellationRate}%` },
              { label: "Trajets concernés", value: report.totals.trips },
            ].map((item) => (
              <div className="kpi-card" key={item.label}><div className="label">{item.label}</div><div className="kpi-value" style={{ marginTop: 12 }}>{item.value}</div></div>
            ))}
          </div>

          <div className="card card-pad">
            <div className="eyebrow" style={{ marginBottom: 12 }}>Évolution</div>
            <ActivityChart data={report.series} />
          </div>

          <div className="card" style={{ overflow: "hidden" }}>
            <div style={{ padding: "18px 20px" }}><div className="eyebrow">Par trajet</div><h2 className="section-title" style={{ fontSize: "1.1rem", marginTop: 5 }}>Activité des trajets sur la période</h2></div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Trajet</th><th>Départ</th><th>Réservations</th><th>Annulations</th></tr></thead>
              <tbody>
                {report.byTrip.map((trip) => <tr key={trip.id}><td data-label="Trajet">{trip.departure} → {trip.destination}</td><td data-label="Départ" className="mono">{new Date(trip.departAt).toLocaleString("fr-FR")}</td><td data-label="Réservations" className="mono">{trip.reservations}</td><td data-label="Annulations" className="mono">{trip.cancellations}</td></tr>)}
                {!report.byTrip.length ? <tr><td colSpan={4} className="muted" style={{ padding: 22 }}>Aucune activité sur cette période.</td></tr> : null}
              </tbody>
            </table></div>
          </div>

          <div className="card" style={{ overflow: "hidden" }}>
            <div style={{ padding: "18px 20px", display: "flex", alignItems: "center", gap: 9 }}><FileBarChart size={17} style={{ color: "var(--teal)" }} /><h2 className="section-title" style={{ fontSize: "1.1rem", margin: 0 }}>Historique des réservations</h2></div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Référence</th><th>Passager</th><th>Trajet</th><th>Siège</th><th>Statut</th><th>Créée le</th></tr></thead>
              <tbody>
                {report.reservations.map((item) => <tr key={item.id}><td data-label="Référence" className="mono">{item.reference}</td><td data-label="Passager">{item.user?.fullName ?? "—"}</td><td data-label="Trajet">{item.trip.departure} → {item.trip.destination}</td><td data-label="Siège" className="mono">{item.seatNumber}</td><td data-label="Statut"><span className={`badge ${item.status === "confirmee" ? "badge-success" : "badge-danger"}`}>{item.status === "confirmee" ? "Confirmée" : "Annulée"}</span></td><td data-label="Créée le" className="mono">{new Date(item.createdAt).toLocaleDateString("fr-FR")}</td></tr>)}
                {!report.reservations.length ? <tr><td colSpan={6} className="muted" style={{ padding: 22 }}>Aucune réservation sur cette période.</td></tr> : null}
              </tbody>
            </table></div>
          </div>
        </div>
      ) : null}
    </>
  );
}
