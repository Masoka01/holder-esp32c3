"use client";

import { useEffect } from "react";

/** Daftarkan service worker hanya pada build produksi. */
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Pendaftaran opsional; aplikasi tetap berjalan tanpa cache offline.
    });
  }, []);

  return null;
}
