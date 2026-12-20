import type { ReactNode } from "react";
import type { ReservationStatus, TripStatus } from "@/lib/types";
import { STATUS_LABELS, TRIP_STATUS_LABELS } from "@/lib/types";

export function StatusBadge({ status }: { status: ReservationStatus }) {
  return (
    <span className={`badge ${status === "confirmee" ? "badge-success" : "badge-danger"}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

export function TripStatusBadge({ status }: { status: TripStatus }) {
  const kind = status === "planifie" ? "badge-info" : status === "en_cours" ? "badge-warning" : status === "termine" ? "badge-success" : "badge-danger";
  return <span className={`badge ${kind}`}>{TRIP_STATUS_LABELS[status]}</span>;
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon ? <div style={{ color: "var(--teal)", marginBottom: 12 }}>{icon}</div> : null}
      <h3 className="section-title" style={{ fontSize: "1.1rem", marginBottom: 6 }}>{title}</h3>
      <p className="muted" style={{ maxWidth: 440, margin: "0 auto", fontSize: "0.9rem", lineHeight: 1.6 }}>{description}</p>
      {action ? <div style={{ marginTop: 18 }}>{action}</div> : null}
    </div>
  );
}

export function Spinner({ label = "Chargement" }: { label?: string }) {
  return (
    <span className="muted" style={{ display: "inline-flex", alignItems: "center", gap: 9, fontSize: "0.85rem" }} role="status">
      <span className="spinner" /> {label}
    </span>
  );
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <span className="field-error" role="alert">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function Stat({ label, value, detail }: { label: string; value: string | number; detail?: string }) {
  return (
    <div>
      <div className="eyebrow">{label}</div>
      <div className="mono" style={{ fontSize: "1.55rem", fontWeight: 700, letterSpacing: "-0.04em", marginTop: 4 }}>{value}</div>
      {detail ? <div className="hint">{detail}</div> : null}
    </div>
  );
}
