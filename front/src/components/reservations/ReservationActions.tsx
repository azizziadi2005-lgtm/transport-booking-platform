"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CalendarClock, Eye, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { apiFetch } from "@/lib/client/api";
import { useToast } from "@/components/ui/Toast";
import type { ReservationDTO, TripDTO } from "@/lib/types";

export function CancelReservationButton({ reservation, compact = false }: { reservation: ReservationDTO; compact?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    try {
      const result = await apiFetch<{ refund: "refunded" | "refund_pending" | "demo" | "none" }>(`/api/reservations/${reservation.id}`, { method: "DELETE" });
      toast(result.refund === "refunded"
        ? "Réservation annulée. Le montant payé vous est remboursé."
        : result.refund === "refund_pending"
          ? "Réservation annulée. Le remboursement sera effectué par notre équipe."
          : "Réservation annulée.");
      setOpen(false);
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Échec de l'annulation.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className={compact ? "btn btn-ghost btn-sm" : "btn btn-outline btn-sm"} onClick={() => setOpen(true)} disabled={reservation.status === "annulee"}>
        <Trash2 size={14} /> Annuler
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Annuler cette réservation ?"
        description={`Billet ${reservation.reference} · ${reservation.trip.departure} → ${reservation.trip.destination} · siège ${reservation.seatNumber}.`}
        footer={<><button className="btn btn-outline" onClick={() => setOpen(false)}>Conserver</button><button className="btn btn-danger" onClick={cancel} disabled={busy}>{busy ? "Annulation..." : "Confirmer l'annulation"}</button></>}
      >
        <p className="soft" style={{ fontSize: "0.88rem", lineHeight: 1.6, margin: 0 }}>Cette action est définitive : le siège sera libéré et le billet ne pourra plus être validé. Un billet payé en ligne est remboursé. Vous pouvez créer une nouvelle réservation si un siège reste disponible.</p>
      </Modal>
    </>
  );
}

export function ReservationRowActions({ reservation, changeable }: { reservation: ReservationDTO; changeable: boolean }) {
  return (
    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
      <Link href={`/reservations/${reservation.id}`} className="btn btn-ghost btn-sm"><Eye size={14} /> Détail</Link>
      {changeable ? <CancelReservationButton reservation={reservation} compact /> : null}
    </div>
  );
}

export function ReservationModify({ reservation, alternatives }: { reservation: ReservationDTO; alternatives: TripDTO[] }) {
  const router = useRouter();
  const toast = useToast();
  const [tripId, setTripId] = useState(String(reservation.trip.id));
  const [seat, setSeat] = useState(String(reservation.seatNumber));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = alternatives.find((item) => item.id === Number(tripId)) ?? reservation.trip;
  const available = Array.from({ length: selected.capacity }, (_, i) => i + 1).filter((n) => !selected.occupiedSeats.includes(n) || n === reservation.seatNumber && selected.id === reservation.trip.id);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiFetch(`/api/reservations/${reservation.id}`, {
        method: "PATCH",
        body: JSON.stringify({ tripId: Number(tripId), seatNumber: Number(seat) }),
      });
      toast("Réservation mise à jour.");
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Modification impossible.";
      setError(message);
      toast(message, "error");
    } finally {
      setBusy(false);
    }
  }

  if (reservation.status !== "confirmee") return <p className="hint">Une réservation annulée ne peut pas être modifiée.</p>;

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
      <div className="field">
        <label className="label" htmlFor="modify-trip">Date & heure de départ</label>
        <select className="select" id="modify-trip" value={tripId} onChange={(event) => { setTripId(event.target.value); setSeat(""); }}>
          {alternatives.map((trip) => <option key={trip.id} value={trip.id}>{new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(trip.departAt))}{trip.id === reservation.trip.id ? " (actuel)" : ""}</option>)}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="modify-seat">Siège</label>
        <select className="select" id="modify-seat" value={seat} onChange={(event) => setSeat(event.target.value)} required>
          <option value="">Choisir un siège</option>
          {available.map((number) => <option key={number} value={number}>Siège N° {number}</option>)}
        </select>
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="btn btn-accent" type="submit" disabled={busy || !seat || !tripId}>{busy ? "Enregistrement..." : <><CalendarClock size={15} /> Enregistrer les modifications</>}</button>
    </form>
  );
}
