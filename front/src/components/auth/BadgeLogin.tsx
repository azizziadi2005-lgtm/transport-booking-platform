"use client";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { Camera, CameraOff, CircleAlert, ImageUp, QrCode } from "lucide-react";
import { apiFetch } from "@/lib/client/api";
import { isDriverBadge } from "@/lib/driver-badge";
import { safeAfterLogin } from "@/lib/navigation";
import type { UserDTO } from "@/lib/types";

type ScannerControls = { stop: () => void };

const NOT_A_BADGE = "Ce QR code n'est pas un badge chauffeur TRANSTU. Scannez le badge remis par l'administration.";
const NOTHING_FOUND = "Aucun QR code lisible sur cette image. Cadrez le badge de plus près, bien à plat et sans reflet, puis réessayez.";

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image")); };
    image.src = url;
  });
}

/** Reads the QR code in a photo of the badge. Phone photos are large: try a reduced copy first, then a sharper one. */
async function decodePhoto(file: File) {
  const [{ BrowserQRCodeReader }, { DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
  const reader = new BrowserQRCodeReader(new Map([[DecodeHintType.TRY_HARDER, true]]));
  const image = await loadImage(file);
  const largest = Math.max(image.naturalWidth, image.naturalHeight);
  for (const target of [1280, 2400]) {
    const scale = Math.min(1, target / largest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    try {
      return reader.decodeFromCanvas(canvas).getText();
    } catch {
      if (scale === 1) break;
    }
  }
  return null;
}

export function BadgeLogin({ next, expired }: { next?: string; expired?: boolean }) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<ScannerControls | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => { controlsRef.current?.stop(); }, []);

  function stopCamera() {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setScanning(false);
  }

  async function login(text: string) {
    if (!isDriverBadge(text)) {
      setError(NOT_A_BADGE);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await apiFetch<{ user: UserDTO }>("/api/auth/badge-login", {
        method: "POST",
        body: JSON.stringify({ code: text.trim() }),
      });
      router.push(safeAfterLogin(next, data.user.role));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connexion impossible.");
      setBusy(false);
    }
  }

  async function startLiveScan() {
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      if (!videoRef.current) return;
      setScanning(true);
      controlsRef.current = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result, _error, controls) => {
        if (!result) return;
        controls.stop();
        controlsRef.current = null;
        setScanning(false);
        void login(result.getText());
      });
    } catch {
      setScanning(false);
      setError("Impossible d'ouvrir la caméra ici. Autorisez la caméra, ou utilisez « Importer une photo du badge ».");
    }
  }

  function scan() {
    setError("");
    // A live camera feed needs HTTPS (or localhost). Elsewhere, the phone's camera app opens
    // instead: the photo is read here and only the QR code content is sent.
    if (window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function") void startLiveScan();
    else cameraInputRef.current?.click();
  }

  async function onPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const text = await decodePhoto(file);
      if (!text) {
        setError(NOTHING_FOUND);
        setBusy(false);
        return;
      }
      setBusy(false);
      await login(text);
    } catch {
      setError(NOTHING_FOUND);
      setBusy(false);
    }
  }

  return (
    <div className="badge-login">
      {expired ? <div className="badge badge-warning" style={{ justifyContent: "flex-start", whiteSpace: "normal" }}>Votre session a expiré. Scannez à nouveau votre badge.</div> : null}
      <div className="scanner-frame badge-login-frame" data-scanning={scanning}>
        <video ref={videoRef} playsInline muted style={{ display: scanning ? "block" : "none" }} />
        {!scanning ? (
          <div className="badge-login-idle">
            {busy ? <span className="spinner" /> : <QrCode size={42} strokeWidth={1.6} aria-hidden="true" />}
            <span>{busy ? "Lecture du badge…" : "Présentez le QR code de votre badge"}</span>
          </div>
        ) : null}
        <div className="scanner-overlay" />
        <span className="scanner-corner tl" /><span className="scanner-corner tr" /><span className="scanner-corner bl" /><span className="scanner-corner br" />
      </div>

      {error ? (
        <div role="alert" className="badge-login-error">
          <CircleAlert size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {scanning ? (
        <button type="button" className="btn btn-outline btn-block btn-lg" onClick={stopCamera}><CameraOff size={16} /> Arrêter la caméra</button>
      ) : (
        <button type="button" className="btn btn-accent btn-block btn-lg" onClick={scan} disabled={busy}>
          {busy ? <><span className="spinner" /> Connexion…</> : <><Camera size={17} /> Scanner mon badge</>}
        </button>
      )}
      <button type="button" className="btn btn-outline btn-block" onClick={() => fileInputRef.current?.click()} disabled={busy || scanning}>
        <ImageUp size={16} /> Importer une photo du badge
      </button>

      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" hidden onChange={onPhoto} />
      <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={onPhoto} />

      <ol className="badge-login-steps">
        <li><span>1</span> Appuyez sur « Scanner mon badge ».</li>
        <li><span>2</span> Visez le QR code imprimé sur votre badge.</li>
        <li><span>3</span> Votre espace s&apos;ouvre, sans e-mail ni mot de passe.</li>
      </ol>
    </div>
  );
}
