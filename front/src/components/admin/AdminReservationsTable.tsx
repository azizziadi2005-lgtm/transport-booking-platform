"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { RefreshCw, Search, Ticket } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { apiFetch } from "@/lib/client/api";
import { useToast } from "@/components/ui/Toast";
import { formatPrice } from "@/lib/format";
import { paymentLabel, type ReservationDTO } from "@/lib/types";

const PAGE_SIZE = 10;

export function AdminReservationsTable() {
  const toast = useToast();
  const [items, setItems] = useState<ReservationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReservationDTO | null>(null);

  const latest = useRef(0);
  const load = useCallback((showError = true) => {
    const params = new URLSearchParams();
    if (query) params.set("search", query);
    if (status) params.set("status", status);
    const request = ++latest.current; // a slower, older answer must not replace a newer one
    return apiFetch<{ reservations: ReservationDTO[] }>(`/api/admin/reservations?${params}`)
      .then((data) => { if (request === latest.current) setItems(data.reservations); })
      .catch((error) => { if (showError) toast(error instanceof Error ? error.message : "Chargement impossible.", "error"); })
      .finally(() => setLoading(false));
  }, [query, status, toast]);

  useEffect(() => { void load(false); }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => void load(false), 30000);
    return () => window.clearInterval(timer);
  }, [load]);

  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = useMemo(() => items.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE), [items, currentPage]);

  function submit(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setQuery(search);
  }

  return (
    <>
      <div className="card" style={{ overflow: "hidden" }}>
        <div className="toolbar">
          <form onSubmit={submit} className="filter-form">
            <div className="search-wrap">
              <Search size={16} />
              <input className="input" style={{ paddingLeft: 36 }} placeholder="Référence, passager, trajet..." value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Rechercher une réservation" />
            </div>
            <select className="select" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Filtrer par statut">
              <option value="">Tous les statuts</option>
              <option value="confirmee">Confirmées</option>
              <option value="annulee">Annulées</option>
            </select>
            <button className="btn btn-primary" type="submit">Filtrer</button>
          </form>
          <div className="toolbar-meta">
            <span className="hint" title="Les données sont actualisées automatiquement toutes les 30 secondes.">Actualisation toutes les 30 s</span>
            <button className="icon-btn" onClick={() => void load()} aria-label="Actualiser"><RefreshCw size={16} /></button>
          </div>
        </div>
        {loading ? <div style={{ padding: 30 }}><span className="muted"><span className="spinner" /> Chargement des réservations...</span></div> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Référence</th><th>Passager</th><th>Trajet</th><th>Départ</th><th>Siège</th><th>Statut</th><th style={{ textAlign: "right" }}>Détail</th></tr></thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.id}>
                    <td data-label="Référence" className="mono" style={{ fontWeight: 700 }}>{item.reference}</td>
                    <td data-label="Passager"><div className="cell-stack"><div>{item.user?.fullName ?? "—"}</div><div className="hint">{item.user?.email ?? ""}</div></div></td>
                    <td data-label="Trajet">{item.trip.departure} → {item.trip.destination}</td>
                    <td data-label="Départ" className="mono">{new Date(item.trip.departAt).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                    <td data-label="Siège" className="mono">{item.seatNumber}</td>
                    <td data-label="Statut"><span className={`badge ${item.status === "confirmee" ? "badge-success" : "badge-danger"}`}>{item.status === "confirmee" ? "Confirmée" : "Annulée"}</span>{item.refundStatus === "refund_pending" ? <div className="hint" style={{ color: "var(--danger, #b42318)", marginTop: 4 }}>À rembourser</div> : item.refundStatus === "refunded" ? <div className="hint" style={{ marginTop: 4 }}>Remboursé</div> : null}</td>
                    <td data-label="" style={{ textAlign: "right" }}><button className="btn btn-ghost btn-sm" onClick={() => setSelected(item)}>Voir</button></td>
                  </tr>
                ))}
                {!visible.length ? <tr><td colSpan={7} style={{ padding: 30, textAlign: "center" }} className="muted">Aucune réservation ne correspond à ces critères.</td></tr> : null}
              </tbody>
            </table>
          </div>
        )}
        <div className="pager">
          <span className="muted">{items.length} résultat{items.length > 1 ? "s" : ""}</span>
          <div>
            <button className="btn btn-outline btn-sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Précédent</button>
            <span className="mono">{currentPage} / {pages}</span>
            <button className="btn btn-outline btn-sm" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Suivant</button>
          </div>
        </div>
      </div>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={`Réservation ${selected?.reference ?? ""}`}
        description="Détails enregistrés dans le système"
        footer={<button className="btn btn-outline" onClick={() => setSelected(null)}>Fermer</button>}
      >
        {selected ? (
          <div style={{ display: "grid", gap: 12, fontSize: "0.88rem" }}>
            <div className="grid-2">
              <div><div className="label">Passager</div><div>{selected.user?.fullName ?? "—"}<div className="hint">{selected.user?.email}</div></div></div>
              <div><div className="label">Statut</div><div><span className={`badge ${selected.status === "confirmee" ? "badge-success" : "badge-danger"}`}>{selected.status === "confirmee" ? "Confirmée" : "Annulée"}</span></div></div>
              <div><div className="label">Itinéraire</div><div>{selected.trip.departure} → {selected.trip.destination}</div></div>
              <div><div className="label">Départ</div><div className="mono">{new Date(selected.trip.departAt).toLocaleString("fr-FR")}</div></div>
              <div><div className="label">Siège</div><div className="mono">N° {selected.seatNumber}</div></div>
              <div><div className="label">Paiement</div><div>{paymentLabel(selected.paymentMethod)}</div></div>
              <div><div className="label">Montant</div><div className="mono">{formatPrice(selected.amount)}</div></div>
              {selected.refundStatus ? <div><div className="label">Remboursement</div><div>{selected.refundStatus === "refunded" ? "Remboursé via Flouci" : selected.refundStatus === "demo" ? "Mode démo : rien n'a été débité" : "À rembourser à la main depuis le tableau de bord Flouci"}</div></div> : null}
              <div><div className="label">Véhicule</div><div>{selected.trip.bus ? `${selected.trip.bus.brand} ${selected.trip.bus.model} · ${selected.trip.bus.registration}` : "Non assigné"}</div></div>
              <div><div className="label">Créée le</div><div>{new Date(selected.createdAt).toLocaleString("fr-FR")}</div></div>
              <div><div className="label">Validée le</div><div>{selected.validatedAt ? new Date(selected.validatedAt).toLocaleString("fr-FR") : "En attente"}</div></div>
            </div>
            <div className="hint" style={{ display: "flex", alignItems: "center", gap: 7 }}><Ticket size={14} /> Le QR code est consultable par le passager depuis son espace.</div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
