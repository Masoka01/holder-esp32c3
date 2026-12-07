"use client";

import type { ConnStatus } from "@/lib/use-mqtt-device";
import { cn, relativeTime } from "@/lib/format";
import { WifiOffIcon } from "./icons";

interface OfflineBannerProps {
  conn: ConnStatus;
  online: boolean | null;
  radioOff: boolean;
  stale: boolean;
  lastSeen: number | null;
  now: number;
}

interface BannerState {
  tone: "warn" | "bad";
  title: string;
  detail?: string;
}

export default function OfflineBanner({
  conn,
  online,
  radioOff,
  stale,
  lastSeen,
  now,
}: OfflineBannerProps) {
  let state: BannerState | null = null;

  if (conn === "connecting") {
    state = {
      tone: "warn",
      title: "Menghubungkan ke broker MQTT…",
      detail: "Menyiapkan kanal aman WSS.",
    };
  } else if (conn === "reconnecting") {
    state = {
      tone: "warn",
      title: "Koneksi broker terputus.",
      detail: "Mencoba menyambung ulang otomatis.",
    };
  } else if (conn === "disconnected" || conn === "error") {
    state = {
      tone: "bad",
      title: "Broker terputus.",
      detail: "Periksa jaringan atau kredensial broker. Kendali dinonaktifkan.",
    };
  } else if (conn === "connected" && radioOff) {
    state = {
      tone: "bad",
      title: "Radio WiFi perangkat sudah mati.",
      detail:
        "Jendela 10 menit habis. Perintah web tidak akan sampai — nyalakan ulang board untuk membuka jendela baru.",
    };
  } else if (conn === "connected" && online === false) {
    state = {
      tone: "bad",
      title: "Perangkat offline.",
      detail: "Broker terhubung, tetapi perangkat tidak mengirim status online.",
    };
  } else if (conn === "connected" && online === null) {
    state = {
      tone: "warn",
      title: "Menunggu status perangkat…",
      detail: "Broker terhubung; status retained belum diterima.",
    };
  } else if (conn === "connected" && online === true && stale) {
    state = {
      tone: "warn",
      title: `Data terakhir ${relativeTime(lastSeen, now)}.`,
      detail: "Perangkat online tetapi tidak ada pembaruan. Data mungkin sudah basi.",
    };
  }

  if (!state) return null;

  return (
    <div
      role="status"
      className={cn(
        "animate-rise mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-3",
        state.tone === "bad"
          ? "border-bad/30 bg-bad/10 text-bad"
          : "border-warn/30 bg-warn/10 text-warn",
      )}
    >
      <WifiOffIcon className="mt-[1px] h-4 w-4 shrink-0" />
      <div className="min-w-0">
        <p className="text-xs font-semibold">{state.title}</p>
        {state.detail ? (
          <p className="mt-0.5 text-[11px] leading-snug opacity-80">
            {state.detail}
          </p>
        ) : null}
      </div>
    </div>
  );
}
