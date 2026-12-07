"use client";

import { useEffect, useState } from "react";
import { InstallIcon } from "./icons";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iP(hone|ad|od)/.test(ua)) return true;
  // iPadOS 13+ menyamar sebagai macOS.
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const displayMode = window.matchMedia?.("(display-mode: standalone)").matches;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean })
    .standalone;
  return displayMode === true || iosStandalone === true;
}

/**
 * Tombol "Pasang app" yang hanya muncul saat browser mengizinkan
 * pemasangan (beforeinstallprompt). Tidak ditampilkan di iOS.
 */
export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );

  useEffect(() => {
    if (typeof window === "undefined" || isIOS() || isStandalone()) return;

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!deferred) return null;

  async function handleInstall() {
    const event = deferred;
    if (!event) return;
    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      // Dialog ditutup atau tidak tersedia; sembunyikan tombol.
    } finally {
      setDeferred(null);
    }
  }

  return (
    <button
      type="button"
      onClick={handleInstall}
      className="btn-ghost h-11 shrink-0 px-0 sm:px-3"
      aria-label="Pasang aplikasi"
      title="Pasang Vega Controller"
    >
      <InstallIcon className="h-[18px] w-[18px]" />
      <span className="hidden sm:inline">Pasang app</span>
    </button>
  );
}
