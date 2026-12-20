"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Ban, CalendarClock, CalendarPlus, Pencil, Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Field, TripStatusBadge } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/client/api";
import { useToast } from "@/components/ui/Toast";
import { formatPrice } from "@/lib/format";
import type { BusDTO, DriverDTO, TripDTO } from "@/lib/types";

type TripForm = { departure: string; destination: string; departAt: string; arriveAt: string; busId: string; driverId: string; status: string; price: string; extraDepartures: boolean };
const emptyForm: TripForm = { departure: "", destination: "", departAt: "", arriveAt: "", busId: "", driverId: "", status: "planifie", price: "", extraDepartures: true };

function getDefaultTripTimes() {
  const departAt = new Date();
  departAt.setDate(departAt.getDate() + 1);
  departAt.setSeconds(0, 0);
  const arriveAt = new Date(departAt.getTime() + 2 * 60 * 60 * 1000);
  return { departAt: toLocalInput(departAt.toISOString()), arriveAt: toLocalInput(arriveAt.toISOString()) };
}

function toLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, "0"));

/** Date + 24-hour time picker; value is "YYYY-MM-DDTHH:mm" like a datetime-local input. */
function DateTimeField({ id, value, onChange, minDate, required }: {
  id: string; value: string; onChange: (value: string) => void; minDate?: string; required?: boolean;
}) {
  const [date = "", time = ""] = value.split("T");
  const [hour = "08", minute = "00"] = time ? time.split(":") : [];
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort();
  const update = (nextDate: string, nextHour: string, nextMinute: string) =>
    onChange(nextDate ? `${nextDate}T${nextHour}:${nextMinute}` : "");
  return (
    <div className="datetime-field">
      <input id={id} type="date" className="input" required={required} min={minDate} value={date} onChange={(event) => update(event.target.value, hour, minute)} />
      <select className="select mono" aria-label="Heure (0 à 23)" value={hour} disabled={!date} onChange={(event) => update(date, event.target.value, minute)}>
        {HOURS.map((item) => <option key={item} value={item}>{item} h</option>)}
      </select>
      <select className="select mono" aria-label="Minutes" value={minute} disabled={!date} onChange={(event) => update(date, hour, event.target.value)}>
        {minutes.map((item) => <option key={item} value={item}>{item} min</option>)}
      </select>
    </div>
  );
}

export function TripsManager() {
  const toast = useToast();
  const [trips, setTrips] = useState<TripDTO[]>([]);
  const [buses, setBuses] = useState<BusDTO[]>([]);
  const [drivers, setDrivers] = useState<DriverDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<TripForm>(emptyForm);
  const [editing, setEditing] = useState<TripDTO | null>(null);
  const [open, setOpen] = useState(false);
  const [toDelete, setToDelete] = useState<TripDTO | null>(null);
  const [toCancel, setToCancel] = useState<TripDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => Promise.all([
    apiFetch<{ trips: TripDTO[] }>("/api/admin/trips"),
    apiFetch<{ buses: BusDTO[] }>("/api/admin/buses"),
    apiFetch<{ drivers: DriverDTO[] }>("/api/admin/drivers"),
  ])
    .then(([tripData, busData, driverData]) => { setTrips(tripData.trips); setBuses(busData.buses); setDrivers(driverData.drivers); })
    .catch((err) => toast(err instanceof Error ? err.message : "Chargement impossible.", "error"))
    .finally(() => setLoading(false)), [toast]);
  useEffect(() => { void load(); }, [load]);

  function edit(trip: TripDTO) {
    setEditing(trip);
    setForm({
      departure: trip.departure,
      destination: trip.destination,
      departAt: toLocalInput(trip.departAt),
      arriveAt: toLocalInput(trip.arriveAt),
      busId: trip.busId ? String(trip.busId) : "",
      driverId: trip.driverId ? String(trip.driverId) : "",
      status: trip.status,
      price: String(trip.price),
      extraDepartures: false,
    });
    setError(""); setOpen(true);
  }

  function resourceConflicts(trip: TripDTO, resourceId: number, kind: "bus" | "driver") {
    if (!form.departAt) return false;
    const candidateStart = new Date(form.departAt).getTime();
    const candidateEnd = form.arriveAt
      ? new Date(form.arriveAt).getTime()
      : candidateStart + 2 * 60 * 60 * 1000;
    if (Number.isNaN(candidateStart) || Number.isNaN(candidateEnd)) return false;
    if (trip.status === "termine" || trip.status === "annule") return false;
    if (editing?.id === trip.id) return false;
    const tripStart = new Date(trip.departAt).getTime();
    const tripEnd = trip.arriveAt
      ? new Date(trip.arriveAt).getTime()
      : tripStart + 2 * 60 * 60 * 1000;
    const overlapping = candidateStart < tripEnd && candidateEnd > tripStart;
    return overlapping && (kind === "bus" ? trip.busId === resourceId : trip.driverId === resourceId);
  }

  function openCreate() {
    const times = getDefaultTripTimes();
    setEditing(null);
    setForm({ ...emptyForm, ...times });
    setError("");
    setOpen(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editing && new Date(form.departAt).getTime() <= Date.now()) {
      setError("Cette heure de départ est déjà passée.");
      return;
    }
    if (form.arriveAt && new Date(form.arriveAt).getTime() <= new Date(form.departAt).getTime()) {
      setError("L'arrivée doit être après le départ.");
      return;
    }
    setBusy(true); setError("");
    try {
      const payload = {
        departure: form.departure,
        destination: form.destination,
        departAt: new Date(form.departAt).toISOString(),
        arriveAt: form.arriveAt ? new Date(form.arriveAt).toISOString() : null,
        busId: form.busId ? Number(form.busId) : null,
        driverId: form.driverId ? Number(form.driverId) : null,
        status: editing?.status === "annule" ? "annule" : "planifie",
        price: Number(form.price),
        extraDepartures: !editing && form.extraDepartures,
      };
      const result = await apiFetch<{ extraDepartures?: number; incompleteDepartures?: number }>(editing ? `/api/admin/trips/${editing.id}` : "/api/admin/trips", {
        method: editing ? "PATCH" : "POST", body: JSON.stringify(payload),
      });
      if (editing) toast("Trajet mis à jour.");
      else if (result.extraDepartures) {
        toast(`Trajet créé avec ${result.extraDepartures} autre${result.extraDepartures > 1 ? "s" : ""} départ${result.extraDepartures > 1 ? "s" : ""} dans la journée.${result.incompleteDepartures ? ` ${result.incompleteDepartures} sans véhicule ou chauffeur libre : à compléter.` : ""}`);
      } else toast(payload.extraDepartures ? "Trajet créé. Aucun autre horaire possible ce jour-là (trop tôt, trop tard ou déjà passé)." : "Trajet créé.");
      setOpen(false); setEditing(null); setForm(emptyForm); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Enregistrement impossible."); }
    finally { setBusy(false); }
  }

  async function fillDepartures() {
    setFilling(true);
    try {
      const result = await apiFetch<{ created: number; incomplete: number }>("/api/admin/trips/fill-departures", { method: "POST" });
      toast(result.created
        ? `${result.created} départ${result.created > 1 ? "s" : ""} ajouté${result.created > 1 ? "s" : ""}.${result.incomplete ? ` ${result.incomplete} sans véhicule ou chauffeur libre : à compléter.` : ""}`
        : "Chaque trajet à venir a déjà ses 3 départs par jour.");
      await load();
    } catch (err) { toast(err instanceof Error ? err.message : "Ajout des horaires impossible.", "error"); }
    finally { setFilling(false); }
  }

  async function cancelTrip() {
    if (!toCancel) return;
    setBusy(true);
    try {
      const result = await apiFetch<{ cancelled: number; refunded: number; demo: number; toRefund: number; notPaidOnline: number }>(`/api/admin/trips/${toCancel.id}/cancel`, { method: "POST" });
      const parts = [`Trajet annulé. ${result.cancelled} billet${result.cancelled > 1 ? "s" : ""} annulé${result.cancelled > 1 ? "s" : ""}.`];
      if (result.refunded) parts.push(`${result.refunded} remboursé${result.refunded > 1 ? "s" : ""} via Flouci.`);
      if (result.demo) parts.push(`${result.demo} en mode démo (rien n'avait été débité).`);
      if (result.toRefund) parts.push(`${result.toRefund} à rembourser à la main : voir Réservations.`);
      toast(parts.join(" "), result.toRefund ? "error" : undefined);
      setToCancel(null); await load();
    } catch (err) { toast(err instanceof Error ? err.message : "Annulation impossible.", "error"); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/trips/${toDelete.id}`, { method: "DELETE" });
      toast("Trajet supprimé.");
      setToDelete(null); await load();
    } catch (err) { toast(err instanceof Error ? err.message : "Suppression impossible.", "error"); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="manager-head">
        <div className="muted" style={{ fontSize: "0.85rem" }}>{trips.length} trajet{trips.length > 1 ? "s" : ""} planifié{trips.length > 1 ? "s" : ""}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-outline btn-sm" onClick={fillDepartures} disabled={filling} title="Ajoute les départs manquants pour que chaque trajet à venir circule 3 fois par jour, toutes les 4 heures.">
            {filling ? <><span className="spinner" /> Ajout...</> : <><CalendarPlus size={15} /> Compléter à 3 départs par jour</>}
          </button>
          <button className="btn btn-accent btn-sm" onClick={openCreate}><Plus size={15} /> Planifier un trajet</button>
        </div>
      </div>
      <div className="card" style={{ overflow: "hidden" }}>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Itinéraire</th><th>Départ</th><th>Véhicule</th><th>Chauffeur</th><th>Prix</th><th>Occupation</th><th>Statut</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
            <tbody>
              {trips.map((trip) => (
                <tr key={trip.id}>
                  <td data-label="Itinéraire" style={{ fontWeight: 600 }}>{trip.departure} → {trip.destination}</td>
                  <td data-label="Départ" className="mono">{new Date(trip.departAt).toLocaleString("fr-FR", { timeZone: "Africa/Tunis", hourCycle: "h23", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                  <td data-label="Véhicule">{trip.bus ? <span className="mono">{trip.bus.registration}</span> : <span className="muted">Non assigné</span>}</td>
                  <td data-label="Chauffeur">{trip.driver?.fullName ?? <span className="muted">Non assigné</span>}</td>
                  <td data-label="Prix" className="mono">{formatPrice(trip.price)}</td>
                  <td data-label="Occupation" className="mono">{trip.capacity ? `${trip.bookedSeats}/${trip.capacity}` : "—"}</td>
                  <td data-label="Statut"><TripStatusBadge status={trip.status} /></td>
                  <td data-label="" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => edit(trip)} aria-label={`Modifier le trajet ${trip.id}`}><Pencil size={14} /></button>
                    {trip.status === "planifie" || trip.status === "en_cours" ? <button className="btn btn-ghost btn-sm" onClick={() => setToCancel(trip)} aria-label={`Annuler le trajet ${trip.id}`} title="Annuler le trajet"><Ban size={14} /></button> : null}
                    <button className="btn btn-ghost btn-sm" onClick={() => setToDelete(trip)} aria-label={`Supprimer le trajet ${trip.id}`}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
              {!trips.length && !loading ? <tr><td colSpan={8} style={{ padding: 26, textAlign: "center" }} className="muted">Aucun trajet planifié.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Modifier le trajet" : "Planifier un trajet"} description="Les véhicules et chauffeurs proposés proviennent des enregistrements existants." wide
        footer={<><button className="btn btn-outline" onClick={() => setOpen(false)}>Annuler</button><button className="btn btn-accent" form="trip-form" type="submit" disabled={busy}>{busy ? "Enregistrement..." : "Enregistrer"}</button></>}>
        <form id="trip-form" onSubmit={save} style={{ display: "grid", gap: 14 }}>
          <div className="grid-2">
            <Field label="Point de départ" htmlFor="trip-from"><input id="trip-from" className="input" required value={form.departure} onChange={(event) => setForm({ ...form, departure: event.target.value })} placeholder="Gare, terminal..." /></Field>
            <Field label="Destination" htmlFor="trip-to"><input id="trip-to" className="input" required value={form.destination} onChange={(event) => setForm({ ...form, destination: event.target.value })} /></Field>
          </div>
          <div className="grid-2">
            <Field label="Date et heure de départ (24 h)" htmlFor="trip-depart"><DateTimeField id="trip-depart" required minDate={editing ? undefined : toLocalInput(new Date().toISOString()).slice(0, 10)} value={form.departAt} onChange={(departAt) => setForm({ ...form, departAt })} /></Field>
            <Field label="Arrivée estimée (24 h)" htmlFor="trip-arrive"><DateTimeField id="trip-arrive" minDate={form.departAt.slice(0, 10) || undefined} value={form.arriveAt} onChange={(arriveAt) => setForm({ ...form, arriveAt })} /></Field>
          </div>
          <div className="grid-2">
            <Field label="Véhicule" htmlFor="trip-bus"><select id="trip-bus" className="select" value={form.busId} onChange={(event) => setForm({ ...form, busId: event.target.value })}><option value="">Non assigné</option>{buses.map((bus) => { const conflict = trips.some((trip) => resourceConflicts(trip, bus.id, "bus")); return <option key={bus.id} value={bus.id} disabled={conflict}>{bus.registration} · {bus.capacity} sièges{conflict ? " — occupé" : ""}</option>; })}</select></Field>
            <Field label="Chauffeur" htmlFor="trip-driver"><select id="trip-driver" className="select" value={form.driverId} onChange={(event) => setForm({ ...form, driverId: event.target.value })}><option value="">Non assigné</option>{drivers.map((driver) => { const conflict = trips.some((trip) => resourceConflicts(trip, driver.id, "driver")); return <option key={driver.id} value={driver.id} disabled={conflict}>{driver.fullName}{conflict ? " — occupé" : ""}</option>; })}</select></Field>
          </div>
          <div className="grid-2">
            <Field label="Prix du billet (DT)" htmlFor="trip-price"><input id="trip-price" type="number" inputMode="decimal" className="input" required min="0.001" max="10000" step="0.001" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} placeholder="ex. 12.500" /></Field>
          </div>
          {!editing ? (
            <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: "0.86rem", cursor: "pointer" }}>
              <input type="checkbox" checked={form.extraDepartures} onChange={(event) => setForm({ ...form, extraDepartures: event.target.checked })} style={{ marginTop: 3 }} />
              <span>
                Créer aussi 2 autres départs le même jour (toutes les 4 heures, ex. 08:00 · 12:00 · 16:00)
                <span className="hint" style={{ display: "block" }}>Même véhicule et chauffeur s&apos;ils sont libres, sinon d&apos;autres disponibles.</span>
              </span>
            </label>
          ) : null}
          {error ? <p className="field-error" role="alert">{error}</p> : null}
        </form>
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title="Supprimer ce trajet ?" description={toDelete ? `${toDelete.departure} → ${toDelete.destination}` : ""}
        footer={<><button className="btn btn-outline" onClick={() => setToDelete(null)}>Annuler</button><button className="btn btn-danger" onClick={remove} disabled={busy}>{busy ? "Suppression..." : "Supprimer"}</button></>}>
        <div style={{ display: "flex", gap: 10, background: "var(--danger-soft)", color: "var(--danger)", padding: 12, borderRadius: 9, fontSize: "0.85rem" }}><CalendarClock size={17} /> Un trajet avec des billets payés ne peut pas être supprimé : annulez-le plutôt.</div>
      </Modal>

      <Modal open={!!toCancel} onClose={() => setToCancel(null)} title="Annuler ce trajet ?" description={toCancel ? `${toCancel.departure} → ${toCancel.destination} · ${new Date(toCancel.departAt).toLocaleString("fr-FR", { timeZone: "Africa/Tunis", hourCycle: "h23", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}
        footer={<><button className="btn btn-outline" onClick={() => setToCancel(null)}>Garder le trajet</button><button className="btn btn-danger" onClick={cancelTrip} disabled={busy}>{busy ? "Annulation..." : "Annuler le trajet"}</button></>}>
        <div style={{ display: "flex", gap: 10, background: "var(--danger-soft)", color: "var(--danger)", padding: 12, borderRadius: 9, fontSize: "0.85rem", lineHeight: 1.5 }}><Ban size={17} style={{ flexShrink: 0 }} /><span>{toCancel?.bookedSeats ? `Les billets non utilisés de ce trajet (${toCancel.bookedSeats} siège${toCancel.bookedSeats > 1 ? "s" : ""} réservé${toCancel.bookedSeats > 1 ? "s" : ""}) seront annulés et les paiements en ligne remboursés.` : "Aucun billet n'est vendu sur ce trajet."} Cette action est définitive : les billets annulés ne sont pas rétablis si le trajet est reprogrammé.</span></div>
      </Modal>
    </>
  );
}
