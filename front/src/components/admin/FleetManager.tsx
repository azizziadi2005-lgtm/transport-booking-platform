"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BusFront, Pencil, Plus, QrCode, Trash2, UsersRound } from "lucide-react";
import { DriverBadgeModal } from "@/components/admin/DriverBadge";
import { Modal } from "@/components/ui/Modal";
import { Field } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/client/api";
import { useToast } from "@/components/ui/Toast";
import type { BusDTO, DriverDTO } from "@/lib/types";

type BusForm = { registration: string; brand: string; model: string; capacity: string; seatColumns: string; aisleAfter: string; status: string };
type DriverForm = { fullName: string; licenseNumber: string; phone: string; status: string };

const emptyBus: BusForm = { registration: "", brand: "", model: "", capacity: "", seatColumns: "", aisleAfter: "", status: "disponible" };
const emptyDriver: DriverForm = { fullName: "", licenseNumber: "", phone: "", status: "disponible" };

export function BusesManager() {
  const toast = useToast();
  const [buses, setBuses] = useState<BusDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<BusForm>(emptyBus);
  const [editing, setEditing] = useState<BusDTO | null>(null);
  const [open, setOpen] = useState(false);
  const [toDelete, setToDelete] = useState<BusDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => apiFetch<{ buses: BusDTO[] }>("/api/admin/buses")
    .then((data) => setBuses(data.buses))
    .catch((err) => toast(err instanceof Error ? err.message : "Chargement impossible.", "error"))
    .finally(() => setLoading(false)), [toast]);
  useEffect(() => { void load(); }, [load]);

  function edit(bus: BusDTO) {
    setEditing(bus);
    setForm({ registration: bus.registration, brand: bus.brand, model: bus.model, capacity: String(bus.capacity), seatColumns: bus.seatColumns ? String(bus.seatColumns) : "", aisleAfter: bus.aisleAfter ? String(bus.aisleAfter) : "", status: bus.status });
    setError(""); setOpen(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const url = editing ? `/api/admin/buses/${editing.id}` : "/api/admin/buses";
      const { seatColumns, aisleAfter, ...rest } = form;
      const columns = seatColumns ? Number(seatColumns) : null;
      const aisle = columns && aisleAfter ? Number(aisleAfter) : null;
      const payload = {
        ...rest,
        capacity: Number(form.capacity),
        // when editing, null clears a previously saved layout; when creating, just omit the fields
        ...(editing ? { seatColumns: columns, aisleAfter: aisle } : { ...(columns ? { seatColumns: columns } : {}), ...(aisle ? { aisleAfter: aisle } : {}) }),
      };
      await apiFetch(url, { method: editing ? "PATCH" : "POST", body: JSON.stringify(payload) });
      toast(editing ? "Véhicule mis à jour." : "Véhicule ajouté.");
      setOpen(false); setEditing(null); setForm(emptyBus);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Enregistrement impossible."); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/buses/${toDelete.id}`, { method: "DELETE" });
      toast("Véhicule supprimé. Les trajets associés n'ont plus de véhicule.");
      setToDelete(null); await load();
    } catch (err) { toast(err instanceof Error ? err.message : "Suppression impossible.", "error"); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="manager-head">
        <div className="muted" style={{ fontSize: "0.85rem" }}>{buses.length} véhicule{buses.length > 1 ? "s" : ""} enregistré{buses.length > 1 ? "s" : ""}</div>
        <button className="btn btn-accent btn-sm" onClick={() => { setEditing(null); setForm(emptyBus); setError(""); setOpen(true); }}><Plus size={15} /> Ajouter un véhicule</button>
      </div>
      <div className="card" style={{ overflow: "hidden" }}>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Immatriculation</th><th>Véhicule</th><th>Capacité</th><th>Statut</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
            <tbody>
              {buses.map((bus) => (
                <tr key={bus.id}>
                  <td data-label="Immatriculation" className="mono" style={{ fontWeight: 700 }}>{bus.registration}</td>
                  <td data-label="Véhicule">{bus.brand} {bus.model}</td>
                  <td data-label="Capacité" className="mono"><div className="cell-stack">{bus.capacity} sièges{bus.seatColumns ? <span className="hint" style={{ display: "block" }}>{bus.seatColumns} par rangée{bus.aisleAfter ? ` · allée après ${bus.aisleAfter}` : ""}</span> : <span className="hint" style={{ display: "block" }}>Disposition non renseignée</span>}</div></td>
                  <td data-label="Statut"><span className={`badge ${bus.status === "disponible" ? "badge-success" : bus.status === "maintenance" ? "badge-danger" : "badge-info"}`}>{bus.status}</span></td>
                  <td data-label="" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => edit(bus)} aria-label={`Modifier ${bus.registration}`}><Pencil size={14} /></button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setToDelete(bus)} aria-label={`Supprimer ${bus.registration}`}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
              {!buses.length && !loading ? <tr><td colSpan={5} style={{ padding: 26, textAlign: "center" }} className="muted">Aucun véhicule enregistré.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Modifier le véhicule" : "Ajouter un véhicule"} description="Les champs marqués d'une astérisque sont obligatoires."
        footer={<><button className="btn btn-outline" onClick={() => setOpen(false)}>Annuler</button><button className="btn btn-accent" form="bus-form" type="submit" disabled={busy}>{busy ? "Enregistrement..." : "Enregistrer"}</button></>}>
        <form id="bus-form" onSubmit={save} style={{ display: "grid", gap: 14 }}>
          <Field label="Immatriculation" htmlFor="bus-reg"><input id="bus-reg" className="input mono" required value={form.registration} onChange={(event) => setForm({ ...form, registration: event.target.value })} /></Field>
          <div className="grid-2 form-two-col">
            <Field label="Marque" htmlFor="bus-brand"><input id="bus-brand" className="input" required value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })} /></Field>
            <Field label="Modèle" htmlFor="bus-model"><input id="bus-model" className="input" required value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} /></Field>
          </div>
          <div className="grid-2 form-two-col">
            <Field label="Capacité (sièges)" htmlFor="bus-capacity"><input id="bus-capacity" type="number" min={1} max={200} className="input" required value={form.capacity} onChange={(event) => setForm({ ...form, capacity: event.target.value })} /></Field>
            <Field label="Statut" htmlFor="bus-status"><select id="bus-status" className="select" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="disponible">Disponible</option><option value="en_service">En service</option><option value="maintenance">Maintenance</option></select></Field>
          </div>
          <div className="grid-2 form-two-col">
            <Field label="Sièges par rangée (optionnel)" htmlFor="bus-columns" hint="Laissez vide si la disposition réelle n'est pas connue."><input id="bus-columns" type="number" min={1} max={6} className="input" value={form.seatColumns} onChange={(event) => setForm({ ...form, seatColumns: event.target.value, aisleAfter: event.target.value ? form.aisleAfter : "" })} placeholder="Ex. 4" /></Field>
            <Field label="Allée après le siège (optionnel)" htmlFor="bus-aisle" hint="Ex. 2 si l'allée sépare les sièges 2 et 3."><input id="bus-aisle" type="number" min={1} max={Math.max(1, Number(form.seatColumns) - 1)} disabled={!form.seatColumns} className="input" value={form.aisleAfter} onChange={(event) => setForm({ ...form, aisleAfter: event.target.value })} placeholder="Ex. 2" /></Field>
          </div>
          {error ? <p className="field-error" role="alert">{error}</p> : null}
        </form>
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title="Supprimer ce véhicule ?" description={toDelete ? `${toDelete.registration} · ${toDelete.brand} ${toDelete.model}` : ""}
        footer={<><button className="btn btn-outline" onClick={() => setToDelete(null)}>Annuler</button><button className="btn btn-danger" onClick={remove} disabled={busy}>{busy ? "Suppression..." : "Supprimer"}</button></>}>
        <p className="soft" style={{ fontSize: "0.88rem", lineHeight: 1.6, margin: 0 }}>Les trajets utilisant ce véhicule resteront enregistrés sans affectation. Les réservations ne sont pas supprimées.</p>
      </Modal>
    </>
  );
}

export function DriversManager() {
  const toast = useToast();
  const [drivers, setDrivers] = useState<DriverDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<DriverForm>(emptyDriver);
  const [editing, setEditing] = useState<DriverDTO | null>(null);
  const [open, setOpen] = useState(false);
  const [toDelete, setToDelete] = useState<DriverDTO | null>(null);
  const [badgeFor, setBadgeFor] = useState<DriverDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => apiFetch<{ drivers: DriverDTO[] }>("/api/admin/drivers")
    .then((data) => setDrivers(data.drivers))
    .catch((err) => toast(err instanceof Error ? err.message : "Chargement impossible.", "error"))
    .finally(() => setLoading(false)), [toast]);
  useEffect(() => { void load(); }, [load]);

  function edit(driver: DriverDTO) {
    setEditing(driver);
    setForm({ fullName: driver.fullName, licenseNumber: driver.licenseNumber, phone: driver.phone ?? "", status: driver.status });
    setError(""); setOpen(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await apiFetch(editing ? `/api/admin/drivers/${editing.id}` : "/api/admin/drivers", {
        method: editing ? "PATCH" : "POST", body: JSON.stringify(form),
      });
      toast(editing ? "Chauffeur mis à jour." : "Chauffeur ajouté.");
      setOpen(false); setEditing(null); setForm(emptyDriver); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Enregistrement impossible."); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/drivers/${toDelete.id}`, { method: "DELETE" });
      toast("Chauffeur supprimé.");
      setToDelete(null); await load();
    } catch (err) { toast(err instanceof Error ? err.message : "Suppression impossible.", "error"); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="manager-head">
        <div className="muted" style={{ fontSize: "0.85rem" }}>{drivers.length} chauffeur{drivers.length > 1 ? "s" : ""} enregistré{drivers.length > 1 ? "s" : ""}</div>
        <button className="btn btn-accent btn-sm" onClick={() => { setEditing(null); setForm(emptyDriver); setError(""); setOpen(true); }}><Plus size={15} /> Ajouter un chauffeur</button>
      </div>
      <div className="card" style={{ overflow: "hidden" }}>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nom</th><th>Permis</th><th>Téléphone</th><th>Statut</th><th>Badge de connexion</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
            <tbody>
              {drivers.map((driver) => (
                <tr key={driver.id}>
                  <td data-label="Nom" style={{ fontWeight: 600 }}>{driver.fullName}</td>
                  <td data-label="Permis" className="mono">{driver.licenseNumber}</td>
                  <td data-label="Téléphone" className="mono">{driver.phone ?? "—"}</td>
                  <td data-label="Statut"><span className={`badge ${driver.status === "disponible" ? "badge-success" : driver.status === "inactif" ? "badge-danger" : "badge-info"}`}>{driver.status}</span></td>
                  <td data-label="Badge">
                    {driver.badgeIssuedAt
                      ? <span className="badge badge-success">Actif · {new Date(driver.badgeIssuedAt).toLocaleDateString("fr-FR")}</span>
                      : <span className="badge badge-neutral">Aucun badge</span>}
                  </td>
                  <td data-label="" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setBadgeFor(driver)} aria-label={`Badge de connexion de ${driver.fullName}`} title="Badge de connexion"><QrCode size={14} /></button>
                    <button className="btn btn-ghost btn-sm" onClick={() => edit(driver)} aria-label={`Modifier ${driver.fullName}`}><Pencil size={14} /></button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setToDelete(driver)} aria-label={`Supprimer ${driver.fullName}`}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
              {!drivers.length && !loading ? <tr><td colSpan={6} style={{ padding: 26, textAlign: "center" }} className="muted">Aucun chauffeur enregistré.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Modifier le chauffeur" : "Ajouter un chauffeur"}
        footer={<><button className="btn btn-outline" onClick={() => setOpen(false)}>Annuler</button><button className="btn btn-accent" form="driver-form" type="submit" disabled={busy}>{busy ? "Enregistrement..." : "Enregistrer"}</button></>}>
        <form id="driver-form" onSubmit={save} style={{ display: "grid", gap: 14 }}>
          <Field label="Nom complet" htmlFor="driver-name"><input id="driver-name" className="input" required value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></Field>
          <Field label="Numéro de permis" htmlFor="driver-license"><input id="driver-license" className="input mono" required value={form.licenseNumber} onChange={(event) => setForm({ ...form, licenseNumber: event.target.value })} /></Field>
          <Field label="Téléphone" htmlFor="driver-phone"><input id="driver-phone" className="input" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
          <Field label="Statut" htmlFor="driver-status"><select id="driver-status" className="select" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="disponible">Disponible</option><option value="en_service">En service</option><option value="inactif">Inactif</option></select></Field>
          {error ? <p className="field-error" role="alert">{error}</p> : null}
        </form>
      </Modal>
      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title="Supprimer ce chauffeur ?" description={toDelete?.fullName}
        footer={<><button className="btn btn-outline" onClick={() => setToDelete(null)}>Annuler</button><button className="btn btn-danger" onClick={remove} disabled={busy}>Supprimer</button></>}>
        <p className="soft" style={{ fontSize: "0.88rem", margin: 0 }}>Les trajets associés conserveront leur historique sans chauffeur affecté.</p>
      </Modal>
      {badgeFor ? <DriverBadgeModal key={badgeFor.id} driver={badgeFor} onClose={() => setBadgeFor(null)} onChanged={() => void load()} /> : null}
    </>
  );
}

export function FleetHeading() {
  return <div style={{ display: "flex", gap: 9, alignItems: "center", color: "var(--muted)", fontSize: "0.83rem" }}><BusFront size={15} /><UsersRound size={15} /> Les affectations se font depuis le module Trajets.</div>;
}
