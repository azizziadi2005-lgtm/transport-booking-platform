import { VerifyPanel } from "@/components/admin/VerifyPanel";

export default function AdminVerifyPage() {
  return (
    <div>
      <div className="eyebrow">Contrôle des billets</div>
      <h1 className="page-title" style={{ marginTop: 8 }}>Vérification QR</h1>
      <p className="muted" style={{ marginTop: 8, marginBottom: 26, fontSize: "0.9rem" }}>
        La décision de validation est prise par l&apos;API à partir de l&apos;état réel de la réservation.
      </p>
      <VerifyPanel />
    </div>
  );
}
