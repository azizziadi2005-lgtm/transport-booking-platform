"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download, Printer } from "lucide-react";
import { ticketPayload } from "@/lib/ticket";
import type { ReservationDTO } from "@/lib/types";
import { formatDateTime } from "@/components/trips/TripCard";
import { formatPrice } from "@/lib/format";
import { paymentLabel } from "@/lib/types";

export function Ticket({ reservation }: { reservation: ReservationDTO }) {
  const [qr, setQr] = useState("");
  const payload = reservation.status === "confirmee" ? ticketPayload(reservation) : "";

  useEffect(() => {
    if (!payload) return;
    let active = true;
    QRCode.toDataURL(payload, {
      width: 360,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0a1a23ff", light: "#ffffffff" },
    }).then((url) => { if (active) setQr(url); }).catch(() => { if (active) setQr(""); });
    return () => { active = false; };
  }, [payload]);

  return (
    <div className="ticket" id="digital-ticket">
      <div className="ticket-top">
        <div>
          <div style={{ fontSize: "0.64rem", letterSpacing: "0.18em", textTransform: "uppercase", color: "#66d9bb", fontWeight: 700 }}>Billet électronique</div>
          <div style={{ fontSize: "1.35rem", fontWeight: 700, letterSpacing: "-0.03em", marginTop: 6 }}>{reservation.trip.departure} → {reservation.trip.destination}</div>
        </div>
        <span className="badge" style={{ background: reservation.status === "confirmee" ? "rgba(102,217,187,.16)" : "rgba(255,150,140,.16)", color: reservation.status === "confirmee" ? "#66d9bb" : "#ffb3ab" }}>
          {reservation.status === "confirmee" ? "Confirmé" : "Annulé"}
        </span>
      </div>
      <div className="ticket-body">
        <div style={{ display: "grid", gap: 18 }}>
          <div>
            <div className="label">Référence de réservation</div>
            <div className="mono" style={{ fontSize: "1.2rem", fontWeight: 800, letterSpacing: "0.04em" }}>{reservation.reference}</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 14 }}>
            <div><div className="label">Passager</div><div style={{ fontSize: "0.9rem", fontWeight: 600 }}>{reservation.user?.fullName ?? "—"}</div></div>
            <div><div className="label">Siège</div><div className="mono" style={{ fontSize: "0.95rem", fontWeight: 700 }}>N° {reservation.seatNumber}</div></div>
            <div><div className="label">Date & heure</div><div className="mono" style={{ fontSize: "0.82rem" }}>{formatDateTime(reservation.trip.departAt)}</div></div>
            <div><div className="label">Véhicule</div><div style={{ fontSize: "0.85rem" }}>{reservation.trip.bus ? reservation.trip.bus.registration : "À assigner"}</div></div>
            <div><div className="label">Montant</div><div className="mono" style={{ fontSize: "0.9rem", fontWeight: 700 }}>{formatPrice(reservation.amount)}</div></div>
            <div><div className="label">Paiement</div><div style={{ fontSize: "0.85rem" }}>{paymentLabel(reservation.paymentMethod)}</div></div>
          </div>
          <div className="hint" style={{ fontSize: "0.75rem" }}>
            Code à présenter lors du contrôle. Validation {reservation.validatedAt ? `effectuée le ${formatDateTime(reservation.validatedAt)}` : "en attente"}.
          </div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div className="qr-frame">{reservation.status === "annulee" ? <div style={{ width: 148, height: 148, display: "grid", placeItems: "center", color: "var(--danger)", background: "var(--danger-soft)", fontWeight: 700, textAlign: "center", fontSize: "0.85rem" }}>Billet annulé<br />QR désactivé</div> : qr ? <img src={qr} alt={`QR code du billet ${reservation.reference}`} /> : <div className="skeleton" style={{ width: 148, height: 148 }} />}</div>
          <div className="hint mono" style={{ marginTop: 8, fontSize: "0.68rem" }}>{reservation.reference} · {reservation.seatNumber}</div>
        </div>
      </div>
      <div className="ticket-perf" />
      <div style={{ padding: "16px 24px 22px", display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
        <span className="hint">Présentez ce billet au chauffeur ou à l&apos;administrateur.</span>
        <div style={{ display: "flex", gap: 8 }}>
          {qr && reservation.status === "confirmee" ? <a className="btn btn-outline btn-sm" href={qr} download={`billet-${reservation.reference}.png`}><Download size={14} /> Télécharger</a> : null}
          {reservation.status === "confirmee" ? <button className="btn btn-primary btn-sm" onClick={() => window.print()}><Printer size={14} /> Imprimer</button> : null}
        </div>
      </div>
    </div>
  );
}
