"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Field } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/client/api";
import { useToast } from "@/components/ui/Toast";
import type { UserDTO } from "@/lib/types";

export function ProfileForm({ user }: { user: UserDTO }) {
  const router = useRouter();
  const toast = useToast();
  const [fullName, setFullName] = useState(user.fullName);
  const [email, setEmail] = useState(user.email ?? "");
  // Drivers log in with their QR badge, so an e-mail is optional for them
  const emailRequired = user.role !== "chauffeur";
  const [phone, setPhone] = useState(user.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const digits = phone.replace(/\D/g, "");
    if (phone && (!/^\+?[\d\s().-]+$/.test(phone) || digits.length < 7 || digits.length > 15)) {
      const message = "Veuillez saisir un numéro de téléphone valide (7 à 15 chiffres).";
      setError(message);
      toast(message, "error");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/auth/me", { method: "PATCH", body: JSON.stringify({ fullName, email, phone }) });
      toast("Profil mis à jour.");
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Mise à jour impossible.";
      setError(message);
      toast(message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
      <Field label="Nom complet" htmlFor="profile-name"><input id="profile-name" className="input" required minLength={2} value={fullName} onChange={(event) => setFullName(event.target.value)} /></Field>
      <Field label={emailRequired ? "Adresse e-mail" : "Adresse e-mail (facultatif)"} htmlFor="profile-email"><input id="profile-email" type="email" className="input" required={emailRequired} maxLength={150} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
      <Field label="Téléphone" htmlFor="profile-phone"><input id="profile-phone" type="tel" className="input" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Numéro de téléphone" autoComplete="tel" pattern="\+?[0-9\s().-]+" title="Utilisez uniquement des chiffres et les séparateurs +, espace, parenthèses, point ou tiret." /></Field>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="btn btn-accent" disabled={busy} type="submit">{busy ? "Enregistrement..." : "Enregistrer les modifications"}</button>
    </form>
  );
}
