import { NextResponse, type NextRequest } from "next/server";

/** Defense in depth for cookie-authenticated REST mutations. Authorization stays in route handlers. */
export function proxy(request: NextRequest) {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
    console.info(`[api] ${request.method} ${request.nextUrl.pathname}`);
    const origin = request.headers.get("origin");
    if (origin) {
      let host = "";
      try { host = new URL(origin).host; } catch { /* reject malformed origins */ }
      const allowed = new Set([
        request.nextUrl.host,
        request.headers.get("host"),
        request.headers.get("x-forwarded-host"),
      ]);
      if (!host || !allowed.has(host)) {
        return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });
      }
    }
  }
  const response = NextResponse.next();
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}

export const config = { matcher: ["/api/:path*"] };
