import type { Viewport } from "next";
import type { ReactNode } from "react";
import { LanguageMetadata } from "@/components/Language";
import { OfflineApp } from "@/components/OfflineApp";
import "./globals.css";
import "./library.css";

const base = process.env.NEXT_PUBLIC_BOOKWORM_PATH || "";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="manifest" href={base + "/manifest.webmanifest"} />
        <link rel="apple-touch-icon" href={base + "/bookworm-192.png"} />
      </head>
      <body className="antialiased"><LanguageMetadata /><OfflineApp />{children}</body>
    </html>
  );
}
