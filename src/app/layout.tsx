import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./library.css";

export const metadata: Metadata = {
  title: "Bookworm — PDF как настоящая книга",
  description: "Превратите любой PDF в живую 3D-книгу: свет лампы, шелест страниц, закладки и заметки.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body className="antialiased">{children}</body>
    </html>
  );
}
