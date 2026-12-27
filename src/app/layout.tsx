import type { Viewport } from "next";
import type { ReactNode } from "react";
import { LanguageMetadata } from "@/components/Language";
import "./globals.css";
import "./library.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased"><LanguageMetadata />{children}</body>
    </html>
  );
}
