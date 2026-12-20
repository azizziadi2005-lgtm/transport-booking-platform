"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { Field } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/client/api";
import type { UserDTO } from "@/lib/types";
import { safeAfterLogin } from "@/lib/navigation";

export function LoginForm({ next, expired }: { next?: string; expired?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await apiFetch<{ user: UserDTO }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      const target = safeAfterLogin(next, data.user.role);
      router.push(target);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connexion impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
      {expired ? <div className="badge badge-warning" style={{ justifyContent: "flex-start", whiteSpace: "normal" }}>Votre session a expiré. Veuillez vous reconnecter.</div> : null}
      <Field label="Adresse e-mail" htmlFor="email">
        <div style={{ position: "relative" }}>
          <Mail size={16} style={{ position: "absolute", left: 13, top: 14, color: "var(--muted)" }} />
          <input id="email" type="email" className="input" style={{ paddingLeft: 38 }} autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="vous@exemple.fr" />
        </div>
      </Field>
      <Field label="Mot de passe" htmlFor="password">
        <div style={{ position: "relative" }}>
          <LockKeyhole size={16} style={{ position: "absolute", left: 13, top: 14, color: "var(--muted)" }} />
          <input id="password" type={show ? "text" : "password"} className="input" style={{ paddingLeft: 38, paddingRight: 44 }} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Votre mot de passe" />
          <button type="button" className="icon-btn" style={{ position: "absolute", right: 5, top: 4, border: 0, width: 36, height: 36 }} onClick={() => setShow(!show)} aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </Field>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="btn btn-accent btn-block btn-lg" disabled={busy} type="submit">{busy ? <><span className="spinner" /> Connexion...</> : "Se connecter"}</button>
    </form>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) return setError("Les mots de passe ne correspondent pas.");
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ fullName, email, phone, password }),
      });
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inscription impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 15 }}>
      <Field label="Nom complet" htmlFor="fullName">
        <div style={{ position: "relative" }}>
          <UserRound size={16} style={{ position: "absolute", left: 13, top: 14, color: "var(--muted)" }} />
          <input id="fullName" className="input" style={{ paddingLeft: 38 }} required minLength={2} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Prénom et nom" autoComplete="name" />
        </div>
      </Field>
      <Field label="Adresse e-mail" htmlFor="reg-email">
        <div style={{ position: "relative" }}>
          <Mail size={16} style={{ position: "absolute", left: 13, top: 14, color: "var(--muted)" }} />
          <input id="reg-email" type="email" className="input" style={{ paddingLeft: 38 }} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="vous@exemple.fr" autoComplete="email" />
        </div>
      </Field>
      <Field label="Téléphone (facultatif)" htmlFor="reg-phone">
        <input id="reg-phone" className="input" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="06 00 00 00 00" autoComplete="tel" />
      </Field>
      <div className="form-two-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Mot de passe" htmlFor="reg-password">
          <input id="reg-password" type={show ? "text" : "password"} className="input" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="8 caractères min." autoComplete="new-password" />
        </Field>
        <Field label="Confirmation" htmlFor="reg-confirm">
          <input id="reg-confirm" type={show ? "text" : "password"} className="input" required value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Répéter" autoComplete="new-password" />
        </Field>
      </div>
      <button type="button" className="hint" style={{ textAlign: "left", background: "none", border: 0, padding: 0, color: "var(--teal)" }} onClick={() => setShow(!show)}>{show ? "Masquer les mots de passe" : "Afficher les mots de passe"}</button>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="btn btn-accent btn-block btn-lg" disabled={busy} type="submit">{busy ? <><span className="spinner" /> Création...</> : "Créer mon compte"}</button>
      <p className="hint" style={{ margin: 0 }}>Les comptes administrateurs sont créés par l&apos;administration ; l&apos;inscription publique crée uniquement des comptes passagers.</p>
    </form>
  );
}
