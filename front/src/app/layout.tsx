import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui/Toast";
import "./globals.css";
import "./mobile.css";

export const metadata: Metadata = {
  title: "TRANSTU — Transport & réservation",
  description: "Plateforme TRANSTU de gestion de transport et de réservation de billets de bus.",
  icons: {
    icon: "/transtu-logo.png",
    shortcut: "/transtu-logo.png",
    apple: "/transtu-logo.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0a1a23",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
