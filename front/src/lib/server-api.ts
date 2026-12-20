import "server-only";

const BACKEND_URL = process.env.BACKEND_URL;
if (!BACKEND_URL) throw new Error("BACKEND_URL is not configured");

export async function serverApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
  const response = await fetch(`${BACKEND_URL}${path}`, {
    ...init,
    cache: "no-store",
    signal: init.signal ?? controller.signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Erreur serveur (${response.status}).`);
  }
  return response.json() as Promise<T>;
  } finally {
    clearTimeout(timeout);
  }
}
