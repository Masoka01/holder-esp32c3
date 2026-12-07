"use client";

import type { ReactNode } from "react";
import type { ConnStatus } from "@/lib/use-mqtt-device";
import type { ModeValue } from "@/lib/device";
import { cn, formatUptime, modeLabel, relativeTime, rssiBars } from "@/lib/format";
import { BulbIcon, LogOutIcon, SignalIcon } from "./icons";
import InstallPrompt from "./InstallPrompt";

interface HeaderProps {
  deviceId: string;
  conn: ConnStatus;
  online: boolean | null;
  lastSeen: number | null;
  now: number;
  uptime: number | null;
  rssi: number | null;
  mode: ModeValue | null;
  stale: boolean;
  onLogout: () => void;
}

type Tone = "ok" | "warn" | "bad" | "mute";

const DOT_CLASS: Record<Tone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad",
  mute: "bg-mute",
};

function StatusDot({ tone, pulse }: { tone: Tone; pulse?: boolean }) {
  return (
    <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
      {pulse ? (
        <span className={cn("absolute inline-flex h-full w-full rounded-full opacity-40", DOT_CLASS[tone], "animate-blinkSoft")} />
      ) : null}
      <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", DOT_CLASS[tone])} />
    </span>
  );
}

function statusPresentation(conn: ConnStatus, online: boolean | null): {
  tone: Tone;
  label: string;
  pulse: boolean;
} {
  if (conn === "connecting") return { tone: "warn", label: "Menghubungkan…", pulse: true };
  if (conn === "reconnecting") return { tone: "warn", label: "Menyambung ulang…", pulse: true };
  if (conn === "disconnected" || conn === "error") {
    return { tone: "bad", label: "Broker terputus", pulse: false };
  }
  if (conn !== "connected") return { tone: "mute", label: "Belum terhubung", pulse: false };
  if (online === true) return { tone: "ok", label: "Online", pulse: true };
  if (online === false) return { tone: "bad", label: "Perangkat offline", pulse: false };
  return { tone: "warn", label: "Menunggu status", pulse: true };
}

function Metric({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div className="card-inset px-3 py-2.5">
      <p className="eyebrow text-[10px]">{label}</p>
      <div className="mt-1 flex min-h-[22px] items-baseline gap-1.5 text-sm font-semibold tabular-nums">
        {children}
      </div>
      {hint ? <p className="mt-0.5 text-[10px] text-mute/80">{hint}</p> : null}
    </div>
  );
}

function RssiBars({ rssi }: { rssi: number | null }) {
  const level = rssiBars(rssi);
  return (
    <span className="flex items-end gap-[3px]" aria-hidden>
      {[1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          className={cn(
            "w-[3px] rounded-sm transition-colors",
            bar <= level ? (level >= 3 ? "bg-ok" : level >= 2 ? "bg-warn" : "bg-bad") : "bg-line",
          )}
          style={{ height: `${5 + bar * 3}px` }}
        />
      ))}
    </span>
  );
}

export default function Header({
  deviceId,
  conn,
  online,
  lastSeen,
  now,
  uptime,
  rssi,
  mode,
  stale,
  onLogout,
}: HeaderProps) {
  const status = statusPresentation(conn, online);
  const activeMode = mode !== null && mode > 0;

  return (
    <header className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors",
              activeMode
                ? "border-warn/40 bg-warn/10 text-warn"
                : "border-line bg-panel2 text-mute",
            )}
          >
            <BulbIcon className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-tight sm:text-lg">
              Vega Controller
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-mute">
              <span className="inline-flex items-center gap-1.5">
                <StatusDot tone={status.tone} pulse={status.pulse} />
                <span className={cn(status.tone === "bad" && "text-bad", status.tone === "ok" && "text-ok")}>
                  {status.label}
                </span>
              </span>
              <span aria-hidden className="text-line">•</span>
              <span className="truncate font-mono text-[11px] text-mute/90">{deviceId}</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <InstallPrompt />
          <button
            type="button"
            onClick={onLogout}
            className="btn-ghost h-11 w-11 shrink-0 px-0 sm:w-auto sm:px-3"
            aria-label="Keluar dari dashboard"
            title="Keluar"
          >
            <LogOutIcon className="h-[18px] w-[18px]" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric
          label="Terakhir terlihat"
          hint={stale && online ? "data mungkin basi" : online === false ? "menunggu perangkat" : undefined}
        >
          <span className={cn(stale && online && "text-warn")}>
            {relativeTime(lastSeen, now)}
          </span>
        </Metric>

        <Metric label="Uptime perangkat">
          <span>{formatUptime(uptime)}</span>
        </Metric>

        <Metric label="Sinyal Wi-Fi" hint={rssi === null ? "belum ada data" : `${rssi} dBm`}>
          <RssiBars rssi={rssi} />
          <span className="text-mute">/4</span>
        </Metric>

        <Metric label="Mode lampu">
          <span
            className={cn(
              "inline-flex items-center gap-1.5",
              activeMode ? "text-warn" : "text-mute",
            )}
          >
            <BulbIcon className="h-4 w-4" />
            {modeLabel(mode)}
          </span>
        </Metric>
      </div>
    </header>
  );
}
