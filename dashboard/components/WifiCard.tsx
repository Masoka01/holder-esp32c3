"use client";

import { useEffect, useRef, useState } from "react";
import type { DeviceState } from "@/lib/device";
import { cn } from "@/lib/format";
import { WifiIcon } from "./icons";

interface WifiCardProps {
  state: DeviceState | null;
  disabled: boolean;
  pending: 0 | 10 | null;
  onWifi: (value: 0 | 10) => void;
}

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function WifiCard({
  state,
  disabled,
  pending,
  onWifi,
}: WifiCardProps) {
  const wifiS = state?.wifiS;
  const available = typeof wifiS === "number" && Number.isFinite(wifiS);
  const [remaining, setRemaining] = useState(0);
  const deadlineRef = useRef<number | null>(null);

  // Setiap payload state baru me-reset hitungan ke nilai firmware.
  useEffect(() => {
    if (!available || typeof wifiS !== "number") {
      deadlineRef.current = null;
      setRemaining(0);
      return;
    }
    const seconds = Math.max(0, wifiS);
    deadlineRef.current = seconds > 0 ? Date.now() + seconds * 1000 : null;
    setRemaining(seconds);
  }, [state, available, wifiS]);

  // Detak lokal di antara pesan state; berhenti sendiri saat habis.
  useEffect(() => {
    const deadline = deadlineRef.current;
    if (deadline === null) return;
    const interval = window.setInterval(() => {
      const target = deadlineRef.current;
      if (target === null) return;
      const next = Math.max(0, Math.ceil((target - Date.now()) / 1000));
      setRemaining(next);
      if (next <= 0) {
        deadlineRef.current = null;
        window.clearInterval(interval);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [state]);

  const active = available && remaining > 0;
  const off = available && remaining <= 0;
  const busy = pending !== null;

  const statusLabel = !available
    ? "Menunggu data"
    : active
      ? "Aktif"
      : "Mati (jendela habis)";

  const hint = !available
    ? "Perangkat belum mengirim status jendela WiFi."
    : active
      ? "Radio menyala selama jendela berjalan."
      : "Radio WiFi sudah dimatikan. Perintah web tidak akan sampai — nyalakan ulang board.";

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="wifi-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="wifi-title" className="text-sm font-semibold tracking-tight">
            WiFi perangkat
          </h2>
          <p className="mt-0.5 text-xs text-mute">
            Jendela 10 menit setelah boot, bisa diperpanjang dari sini
          </p>
        </div>
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors",
            active
              ? "border-ok/30 bg-ok/10 text-ok"
              : "border-line bg-panel2 text-mute",
          )}
          aria-hidden
        >
          <WifiIcon className="h-4 w-4" />
        </span>
      </div>

      <div className="mt-4">
        <p className="text-sm font-semibold">
          <span
            aria-live="polite"
            className={cn(active ? "text-ok" : "text-mute")}
          >
            {statusLabel}
          </span>
          {active ? (
            <>
              <span aria-hidden className="font-normal text-mute">
                {" "}
                · sisa{" "}
              </span>
              <span
                aria-hidden
                className="inline-block w-[5ch] text-right font-mono tabular-nums text-ink"
              >
                {formatClock(remaining)}
              </span>
            </>
          ) : null}
        </p>
        <p className="mt-0.5 text-[11px] text-mute">{hint}</p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onWifi(10)}
          disabled={disabled || busy}
          className="btn-ghost"
        >
          {pending === 10 ? (
            <span className="spinner h-4 w-4 rounded-full border-2 border-current border-t-transparent" />
          ) : null}
          +10 mnt
        </button>
        <button
          type="button"
          onClick={() => onWifi(0)}
          disabled={disabled || busy || off}
          className="btn-danger"
        >
          {pending === 0 ? (
            <span className="spinner h-4 w-4 rounded-full border-2 border-current border-t-transparent" />
          ) : null}
          Matikan
        </button>
      </div>
    </section>
  );
}
