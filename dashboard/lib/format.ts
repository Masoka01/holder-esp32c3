import type { ModeValue } from "./device";

/** Format uptime detik dari perangkat menjadi teks ringkas. */
export function formatUptime(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (days > 0) return `${days}h ${hours}j ${minutes}m`;
  if (hours > 0) return `${hours}j ${minutes}m ${secs}d`;
  if (minutes > 0) return `${minutes}m ${secs}d`;
  return `${secs} dtk`;
}

/** Waktu relatif dalam bahasa Indonesia. */
export function relativeTime(ts: number | null, now: number): string {
  if (ts == null) return "—";
  const diff = Math.max(0, Math.floor((now - ts) / 1000));
  if (diff < 5) return "baru saja";
  if (diff < 60) return `${diff} dtk lalu`;
  const minutes = Math.floor(diff / 60);
  if (minutes < 60) return `${minutes} mnt lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return `${Math.floor(hours / 24)} hari lalu`;
}

/** Jam lokal HH:MM:SS untuk log. */
export function clockTime(ts: number): string {
  const date = new Date(ts);
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

/** Perkiraan bar RSSI 0–4 dari dBm. */
export function rssiBars(rssi: number | null | undefined): number {
  if (rssi == null || !Number.isFinite(rssi)) return 0;
  if (rssi >= -55) return 4;
  if (rssi >= -65) return 3;
  if (rssi >= -75) return 2;
  if (rssi >= -85) return 1;
  return 0;
}

export function modeLabel(mode: ModeValue | null | undefined): string {
  if (mode === 2) return "KOTA + DEKAT";
  if (mode === 1) return "KOTA";
  return "MATI";
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
