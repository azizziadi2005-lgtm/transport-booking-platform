"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Ban, Download, Printer, QrCode, RefreshCw, TriangleAlert } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/client/api";
import type { DriverBadgeDTO, DriverDTO } from "@/lib/types";

const W = 640;
const H = 900;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`image ${src}`));
    image.src = src;
  });
}

function fitText(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxWidth: number, family: string) {
  let current = size;
  do {
    ctx.font = `${weight} ${current}px ${family}`;
    current -= 1;
  } while (ctx.measureText(text).width > maxWidth && current > 14);
}

/** Draws the printable badge (PNG): logo, the bus stripes, the login QR code, the driver's name and permit. */
async function renderBadge(driver: DriverDTO, badge: DriverBadgeDTO) {
  const sans = '"Segoe UI", system-ui, sans-serif';
  const [qrUrl, logo] = await Promise.all([
    QRCode.toDataURL(badge.code, { width: 440, margin: 2, errorCorrectionLevel: "M", color: { dark: "#091e2eff", light: "#ffffffff" } }),
    loadImage("/transtu-logo.png").catch(() => null),
  ]);
  const qr = await loadImage(qrUrl);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  // TRANSTU stripes along the top, as on the buses
  ctx.fillStyle = "#14964b"; ctx.fillRect(0, 0, W * 0.46, 14);
  ctx.fillStyle = "#f6b80c"; ctx.fillRect(W * 0.46, 0, W * 0.08, 14);
  ctx.fillStyle = "#1f5aa6"; ctx.fillRect(W * 0.54, 0, W * 0.46, 14);

  if (logo) ctx.drawImage(logo, 40, 42, 141, 48);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "right";
  ctx.fillStyle = "#087b54";
  ctx.font = `800 17px ${sans}`;
  ctx.fillText("BADGE CHAUFFEUR", W - 40, 64);
  ctx.fillStyle = "#6d8794";
  ctx.font = `500 15px ${sans}`;
  ctx.fillText("Connexion à l'espace chauffeur", W - 40, 88);
  ctx.fillStyle = "#dfe5e2";
  ctx.fillRect(40, 118, W - 80, 2);

  ctx.drawImage(qr, (W - 440) / 2, 146, 440, 440);

  ctx.textAlign = "center";
  ctx.fillStyle = "#102a3a";
  fitText(ctx, driver.fullName, 750, 36, W - 80, sans);
  ctx.fillText(driver.fullName, W / 2, 636);
  ctx.fillStyle = "#6d8794";
  ctx.font = `600 19px Consolas, "Cascadia Mono", ui-monospace, monospace`;
  ctx.fillText(`Permis ${driver.licenseNumber}`, W / 2, 674);

  ctx.fillStyle = "#091e2e";
  ctx.fillRect(0, 740, W, H - 740);
  ctx.fillStyle = "#ffffff";
  ctx.font = `650 19px ${sans}`;
  ctx.fillText("Scannez ce badge sur la page de connexion", W / 2, 800);
  ctx.fillStyle = "#9ee0bd";
  ctx.font = `500 16px ${sans}`;
  ctx.fillText(`Émis le ${new Date(badge.issuedAt).toLocaleDateString("fr-FR")} · Personnel, ne pas partager`, W / 2, 836);

  return canvas.toDataURL("image/png");
}

function fileName(driver: DriverDTO) {
  const slug = driver.fullName.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `badge-chauffeur-${slug || driver.id}.png`;
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

/** Shows a driver's login badge: create it, print or download it, replace it, or turn it off. */
export function DriverBadgeModal({ driver, onClose, onChanged }: { driver: DriverDTO; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [badge, setBadge] = useState<DriverBadgeDTO | null>(null);
  const [image, setImage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"replace" | "revoke" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch<{ badge: DriverBadgeDTO | null }>(`/api/admin/drivers/${driver.id}/badge`)
      .then((data) => { if (active) setBadge(data.badge); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Chargement impossible."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [driver.id]);

  useEffect(() => {
    if (!badge) return;
    let active = true;
    renderBadge(driver, badge)
      .then((url) => { if (active) setImage(url); })
      .catch(() => { if (active) setError("Impossible de dessiner le badge."); });
    return () => { active = false; };
  }, [driver, badge]);

  async function issue() {
    setBusy(true);
    setError("");
    try {
      const data = await apiFetch<{ badge: DriverBadgeDTO }>(`/api/admin/drivers/${driver.id}/badge`, { method: "POST" });
      setImage("");
      setBadge(data.badge);
      setConfirm(null);
      toast(badge ? "Nouveau badge créé. L'ancien ne fonctionne plus." : "Badge créé.");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    setError("");
    try {
      await apiFetch(`/api/admin/drivers/${driver.id}/badge`, { method: "DELETE" });
      setBadge(null);
      setImage("");
      setConfirm(null);
      toast("Badge désactivé.");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Désactivation impossible.");
    } finally {
      setBusy(false);
    }
  }

  function print() {
    if (!image) return;
    const win = window.open("", "_blank", "width=520,height=720");
    if (!win) {
      toast("Autorisez les fenêtres pop-up pour imprimer le badge.", "error");
      return;
    }
    win.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Badge chauffeur · ${escapeHtml(driver.fullName)}</title>
<style>@page{margin:12mm}html,body{margin:0;background:#fff}body{display:grid;place-items:start center;padding-top:8mm}img{width:8.5cm;border:1px solid #dfe5e2;border-radius:4mm}</style>
</head><body><img alt="Badge chauffeur de ${escapeHtml(driver.fullName)}" src="${image}"></body></html>`);
    win.document.close();
    const picture = win.document.querySelector("img");
    const go = () => { win.focus(); win.print(); };
    if (picture && !picture.complete) picture.addEventListener("load", go, { once: true });
    else go();
  }

  function download() {
    if (!image) return;
    const link = document.createElement("a");
    link.href = image;
    link.download = fileName(driver);
    link.click();
  }

  const footer = badge ? (
    <>
      <button className="btn btn-ghost" onClick={() => setConfirm("revoke")} disabled={busy}><Ban size={15} /> Désactiver</button>
      <button className="btn btn-outline" onClick={() => setConfirm("replace")} disabled={busy}><RefreshCw size={15} /> Nouveau badge</button>
      <button className="btn btn-outline" onClick={download} disabled={!image}><Download size={15} /> Télécharger</button>
      <button className="btn btn-accent" onClick={print} disabled={!image}><Printer size={15} /> Imprimer</button>
    </>
  ) : (
    <>
      <button className="btn btn-outline" onClick={onClose}>Fermer</button>
      <button className="btn btn-accent" onClick={() => void issue()} disabled={busy || loading}><QrCode size={15} /> {busy ? "Création…" : "Créer le badge"}</button>
    </>
  );

  return (
    <Modal open onClose={onClose} title="Badge de connexion" description={`${driver.fullName} · permis ${driver.licenseNumber}`} footer={footer}>
      {loading ? <p className="muted" style={{ margin: 0 }}><span className="spinner" /> Chargement du badge…</p> : null}

      {!loading && !badge ? (
        <div className="driver-badge-empty">
          <span className="driver-badge-empty-icon"><QrCode size={26} aria-hidden="true" /></span>
          <p>Ce chauffeur n&apos;a pas encore de badge.</p>
          <p className="muted">Créez-le puis imprimez-le : le chauffeur se connectera en le scannant sur la page de connexion, onglet « Badge chauffeur », sans e-mail ni mot de passe.</p>
        </div>
      ) : null}

      {badge ? (
        <div className="driver-badge-view">
          <div className="driver-badge-preview">
            {image ? <img src={image} alt={`Badge chauffeur de ${driver.fullName}`} width={W / 2} height={H / 2} /> : <span className="spinner" />}
          </div>
          <p className="hint" style={{ margin: 0 }}>Émis le {new Date(badge.issuedAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}. Ce badge ouvre le compte du chauffeur : remettez-le en main propre.</p>
        </div>
      ) : null}

      {confirm ? (
        <div className="driver-badge-confirm" role="alert">
          <TriangleAlert size={17} aria-hidden="true" />
          <div>
            <strong>{confirm === "replace" ? "Créer un nouveau badge ?" : "Désactiver ce badge ?"}</strong>
            <p>{confirm === "replace"
              ? "L'ancien badge ne fonctionnera plus et le chauffeur sera déconnecté de ses appareils. À utiliser si le badge est perdu ou volé."
              : "Le chauffeur ne pourra plus se connecter et sera déconnecté de ses appareils, jusqu'à la création d'un nouveau badge."}</p>
            <div className="driver-badge-confirm-actions">
              <button className="btn btn-outline btn-sm" onClick={() => setConfirm(null)} disabled={busy}>Annuler</button>
              <button className={`btn btn-sm ${confirm === "replace" ? "btn-primary" : "btn-danger"}`} onClick={() => void (confirm === "replace" ? issue() : revoke())} disabled={busy}>
                {busy ? "Patientez…" : confirm === "replace" ? "Créer un nouveau badge" : "Désactiver"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {error ? <p className="field-error" role="alert" style={{ marginTop: 12 }}>{error}</p> : null}
    </Modal>
  );
}
