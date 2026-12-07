import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ninja Controller — Dashboard",
  description: "Kontrol aksesori motor ESP32-C3 melalui MQTT",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b0f0d",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className="bg-bg font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
