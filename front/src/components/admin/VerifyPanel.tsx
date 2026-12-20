"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, CameraOff, CheckCircle2, CircleAlert, History, Search, TicketX, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/client/api";
import { useToast } from "@/components/ui/Toast";
import type { ReservationDTO, VerifyResultDTO } from "@/lib/types";

type ScannerControls = { stop: () => void };

export function VerifyPanel() {
  const toast = useToast();
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<ScannerControls | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<VerifyResultDTO | null>(null);
  const [cameraError, setCameraError] = useState("");

  function stopCamera() {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setScanning(false);
  }
  useEffect(() => () => { controlsRef.current?.stop(); }, []);

  // On a phone the result card sits below the scanner: bring it into view after each check
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [result]);

  async function verify(token: string) {
    if (!token.trim()) return;
    setBusy(true);
    setCameraError("");
    try {
      const data = await apiFetch<VerifyResultDTO>("/api/admin/verify", {
        method: "POST",
        body: JSON.stringify({ token }),
      });
      setResult(data);
      if (data.valid) toast("Billet valide.");
    } catch (error) {
      setResult({
        valid: false,
        state: "network_error",
        message: error instanceof Error ? error.message : "Erreur réseau lors de la vérification.",
      });
      toast("Vérification impossible.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function startCamera() {
    setCameraError("");
    setResult(null);
    if (!window.isSecureContext) {
      setCameraError(
        "La caméra nécessite HTTPS. Ouvrez la page en HTTPS ou en localhost, ou utilisez une connexion HTTP autorisée pour les tests dans les paramètres du navigateur.",
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("L'accès à la caméra n'est pas disponible dans ce navigateur. Utilisez la saisie manuelle ci-dessous.");
      return;
    }
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      if (!videoRef.current) return;
      const controls = await reader.decodeFromVideoDevice(undefined, videoRef.current, (scanResult, _error, scannerControls) => {
        if (scanResult) {
          scannerControls.stop();
          controlsRef.current = null;
          setScanning(false);
          void verify(scanResult.getText());
        }
      });
      controlsRef.current = controls;
      setScanning(true);
    } catch {
      setCameraError("Impossible d'accéder à la caméra. Vérifiez les permissions du navigateur ou saisissez la référence manuellement.");
      setScanning(false);
    }
  }

  function submitManual(event: FormEvent) {
    event.preventDefault();
    const value = manual.trim();
    // The input shows references in uppercase; send them the same way
    void verify(/^rsv-/i.test(value) ? value.toUpperCase() : value);
  }

  const stateIcon = result?.state === "valid" ? <CheckCircle2 size={22} /> : result?.state === "cancelled" || result?.state === "trip_cancelled" ? <TicketX size={22} /> : result?.state === "already_used" ? <History size={22} /> : <XCircle size={22} />;
  const stateClass = result?.valid ? "badge-success" : "badge-danger";

  return (
    <div className="verify-grid">
      <div className="card card-pad">
        <div className="eyebrow" style={{ marginBottom: 8 }}>Contrôle à bord</div>
        <h2 className="section-title" style={{ fontSize: "1.2rem" }}>Scanner le QR code</h2>
        <p className="muted" style={{ fontSize: "0.86rem", lineHeight: 1.6, marginTop: 8 }}>
          Placez le QR code du billet dans le cadre. La réservation est ensuite vérifiée par le serveur avant tout résultat.
        </p>
        <div className="scanner-frame" style={{ marginTop: 20 }}>
          <video ref={videoRef} playsInline muted style={{ display: scanning ? "block" : "none" }} />
          {!scanning ? (
            <div style={{ textAlign: "center", color: "#a9bdc4", padding: 20 }}>
              <div style={{ fontSize: "0.88rem" }}>QR code prêt à scanner</div>
            </div>
          ) : null}
          <div className="scanner-overlay" />
          <span className="scanner-corner tl" /><span className="scanner-corner tr" /><span className="scanner-corner bl" /><span className="scanner-corner br" />
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
          {!scanning ? <button className="btn btn-accent btn-lg" style={{ flex: "1 1 200px" }} onClick={() => void startCamera()}><Camera size={16} /> Activer la caméra</button> : <button className="btn btn-outline btn-lg" style={{ flex: "1 1 200px" }} onClick={stopCamera}><CameraOff size={16} /> Arrêter</button>}
        </div>
        {cameraError ? <div role="alert" style={{ marginTop: 12, padding: 12, borderRadius: 9, background: "var(--danger-soft)", color: "var(--danger)", fontSize: "0.84rem", display: "flex", gap: 8 }}><CircleAlert size={16} style={{ flex: "none", marginTop: 2 }} /><span style={{ minWidth: 0 }}>{cameraError}</span></div> : null}
      </div>

      <div className="verify-side">
        <div className="card card-pad">
          <div className="eyebrow" style={{ marginBottom: 8 }}>Repli</div>
          <h2 className="section-title" style={{ fontSize: "1.1rem" }}>Saisir une référence</h2>
          <p className="muted" style={{ fontSize: "0.83rem", marginTop: 7 }}>Si le scan n&apos;est pas possible, saisissez la référence imprimée sur le billet (ex. RSV-...).</p>
          <form onSubmit={submitManual} className="inline-form" style={{ marginTop: 14 }}>
            <input className="input mono" value={manual} onChange={(event) => setManual(event.target.value)} placeholder="RSV-XXXXXXXX" aria-label="Référence de réservation" autoCapitalize="characters" autoCorrect="off" spellCheck={false} style={{ textTransform: "uppercase" }} />
            <button className="btn btn-primary" type="submit" disabled={busy || !manual.trim()} aria-label="Vérifier la référence"><Search size={16} /></button>
          </form>
        </div>

        <div className="card card-pad verify-result" ref={resultRef} style={{ minHeight: 220, scrollMarginTop: 80 }}>
          <div className="eyebrow" style={{ marginBottom: 14 }}>Résultat</div>
          {busy ? <span className="muted"><span className="spinner" /> Vérification en cours...</span> : null}
          {!result && !busy ? <p className="muted" style={{ fontSize: "0.86rem", lineHeight: 1.6 }}>En attente d&apos;un scan ou d&apos;une saisie. Aucun billet ne sera validé sur la seule base d&apos;un QR code lisible.</p> : null}
          {result && !busy ? (
            <div style={{ display: "grid", gap: 14 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start", color: result.valid ? "var(--success)" : "var(--danger)" }}>
                {stateIcon}
                <div><div style={{ fontWeight: 700 }}>{result.valid ? "Billet valide" : "Billet non valide"}</div><div className="muted" style={{ fontSize: "0.85rem", marginTop: 3 }}>{result.message}</div></div>
              </div>
              <span className={`badge ${stateClass}`} style={{ justifySelf: "start" }}>
                {result.state === "valid" ? "Validation acceptée" : result.state === "already_used" ? "Déjà validé" : result.state === "cancelled" ? "Annulé" : result.state === "trip_cancelled" ? "Trajet annulé" : result.state === "trip_over" ? "Trajet terminé" : result.state === "wrong_day" ? "Mauvais jour" : result.state === "wrong_trip" ? "Autre trajet" : result.state === "not_found" ? "Introuvable" : result.state === "network_error" ? "Erreur de connexion" : "Format invalide"}
              </span>
              {result.reservation ? (
                <div className="verify-details grid-2" style={{ borderTop: "1px solid var(--line)", paddingTop: 14, fontSize: "0.84rem" }}>
                  <div><div className="label">Référence</div><div className="mono" style={{ fontWeight: 700 }}>{result.reservation.reference}</div></div>
                  <div><div className="label">Passager</div><div>{result.reservation.user?.fullName ?? "—"}</div></div>
                  <div><div className="label">Siège</div><div className="mono">N° {result.reservation.seatNumber}</div></div>
                  <div><div className="label">Départ</div><div className="mono">{new Date(result.reservation.trip.departAt).toLocaleString("fr-FR")}</div></div>
                  <div style={{ gridColumn: "1 / -1" }}><div className="label">Trajet</div><div>{result.reservation.trip.departure} → {result.reservation.trip.destination}</div></div>
                  {result.reservation.validatedAt ? <div style={{ gridColumn: "1 / -1" }}><div className="label">Validé le</div><div>{new Date(result.reservation.validatedAt).toLocaleString("fr-FR")}</div></div> : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
