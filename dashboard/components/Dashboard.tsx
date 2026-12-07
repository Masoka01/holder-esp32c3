"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DeviceConfig, ModeValue } from "@/lib/device";
import { MODE_SHORT } from "@/lib/device";
import { type LogEvent, type LogKind, type Toast } from "@/lib/log";
import { useMqttDevice, type MqttInfo } from "@/lib/use-mqtt-device";
import Header from "./Header";
import LoginScreen from "./LoginScreen";
import LivePanel from "./LivePanel";
import WifiCard from "./WifiCard";
import ConfigForm, { type SaveResult } from "./ConfigForm";
import EventLog from "./EventLog";
import OfflineBanner from "./OfflineBanner";
import Toasts from "./Toasts";
import DeviceTabs, { type DeviceId } from "./DeviceTabs";
import VixionPanel, { type LampCmd } from "./VixionPanel";
import WiringCard from "./WiringCard";

type AuthState = "checking" | "login" | "ready";

interface CmdResponse {
  ok?: boolean;
  rid?: string | null;
  ack?: unknown;
  warning?: string;
  error?: string;
}

type CmdResult =
  | { ok: true; rid: string | null; ack: unknown; warning?: string }
  | { ok: false; error: string };

const STALE_AFTER_MS = 120_000;

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

async function fetchSession(): Promise<MqttInfo | null> {
  try {
    const response = await fetch("/api/session", { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json().catch(() => null)) as
      | { ok?: boolean; mqtt?: MqttInfo }
      | null;
    return data?.ok === true && data.mqtt ? data.mqtt : null;
  } catch {
    return null;
  }
}

async function postCmd(payload: unknown): Promise<CmdResult> {
  try {
    const response = await fetch("/api/cmd", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => null)) as CmdResponse | null;
    if (!response.ok || !data || data.ok !== true) {
      return {
        ok: false,
        error: data?.error ?? `Permintaan gagal (${response.status}).`,
      };
    }
    return {
      ok: true,
      rid: data.rid ?? null,
      ack: data.ack ?? null,
      warning: data.warning,
    };
  } catch {
    return { ok: false, error: "Tidak dapat menghubungi server." };
  }
}

export default function Dashboard() {
  const [auth, setAuth] = useState<AuthState>("checking");
  const [info, setInfo] = useState<MqttInfo | null>(null);
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sendingMode, setSendingMode] = useState<ModeValue | null>(null);
  const [optimisticMode, setOptimisticMode] = useState<ModeValue | null>(null);
  const [sendingWifi, setSendingWifi] = useState<0 | 10 | null>(null);
  const [activeDevice, setActiveDevice] = useState<DeviceId>("ninja");
  const [now, setNow] = useState<number>(() => Date.now());
  const toastTimers = useRef<Map<string, number>>(new Map());

  const addEvent = useCallback((kind: LogKind, text: string) => {
    setEvents((prev) =>
      [{ id: makeId(), ts: Date.now(), kind, text }, ...prev].slice(0, 20),
    );
  }, []);

  const pushToast = useCallback((kind: LogKind, text: string) => {
    const id = makeId();
    setToasts((prev) => [...prev, { id, kind, text }].slice(-4));
    if (typeof window !== "undefined") {
      const timer = window.setTimeout(() => {
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
        toastTimers.current.delete(id);
      }, 4000);
      toastTimers.current.set(id, timer);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
    const timer = toastTimers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimers.current.delete(id);
    }
  }, []);

  // Jam internal untuk label relatif; tidak memicu layout shift.
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(interval);
  }, []);

  // Bersihkan timer toast saat unmount.
  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  // Pulihkan pilihan perangkat setelah mount agar tidak terjadi hydration mismatch.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("vega.device");
      if (stored === "ninja" || stored === "vixion") setActiveDevice(stored);
    } catch {
      // Abaikan storage yang tidak tersedia (mode privat, dsb.).
    }
  }, []);

  const chooseDevice = useCallback((next: DeviceId) => {
    setActiveDevice(next);
    try {
      window.localStorage.setItem("vega.device", next);
    } catch {
      // Tidak fatal kalau storage diblokir.
    }
  }, []);

  // Pulihkan sesi saat halaman dimuat.
  useEffect(() => {
    let alive = true;
    (async () => {
      const session = await fetchSession();
      if (!alive) return;
      if (session) {
        setInfo(session);
        setAuth("ready");
        addEvent("info", "Sesi dipulihkan");
      } else {
        setAuth("login");
      }
    })();
    return () => {
      alive = false;
    };
  }, [addEvent]);

  const device = useMqttDevice(auth === "ready" ? info : null, addEvent);

  const deviceId = useMemo(() => {
    const parts = info?.topics.state.split("/") ?? [];
    return parts[1] && parts[1].length > 0 ? parts[1] : "esp32";
  }, [info]);

  const ready = auth === "ready";

  // Jendela WiFi 10 menit: kalau sisa detik terakhir + grace sudah lewat,
  // radio board pasti mati walau status retained masih "online". Perintah
  // yang dikirim setelah ini tidak akan pernah sampai ke board.
  const radioOff = useMemo(() => {
    const wifiS = device.state?.wifiS;
    if (typeof wifiS !== "number" || !Number.isFinite(wifiS)) return false;
    if (device.lastSeen === null) return false;
    return now > device.lastSeen + wifiS * 1000 + 5000;
  }, [device.state?.wifiS, device.lastSeen, now]);

  const effectiveOnline = device.online === true && !radioOff;

  const canControl =
    ready &&
    device.conn === "connected" &&
    effectiveOnline &&
    !(device.lastSeen !== null && now - device.lastSeen > STALE_AFTER_MS);

  const stale =
    effectiveOnline &&
    device.lastSeen !== null &&
    now - device.lastSeen > STALE_AFTER_MS;

  const mode: ModeValue | null = optimisticMode ?? device.state?.mode ?? null;

  // Lepaskan nilai optimistis setelah perangkat mengonfirmasi, atau batalkan
  // setelah 6 detik bila status tidak berubah.
  useEffect(() => {
    if (optimisticMode === null) return;
    if (device.state?.mode === optimisticMode) {
      setOptimisticMode(null);
      return;
    }
    const timer = window.setTimeout(() => setOptimisticMode(null), 10000);
    return () => window.clearTimeout(timer);
  }, [optimisticMode, device.state?.mode]);

  async function handleLogin(
    password: string,
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        return {
          ok: false,
          error:
            response.status === 401
              ? "Kata sandi salah."
              : "Permintaan masuk ditolak.",
        };
      }
      const session = await fetchSession();
      if (!session) {
        return {
          ok: false,
          error: "Sesi tidak dapat dibuat. Akses dashboard melalui HTTPS.",
        };
      }
      setInfo(session);
      setAuth("ready");
      setNow(Date.now());
      addEvent("info", "Sesi dibuka");
      return { ok: true };
    } catch {
      return { ok: false, error: "Tidak dapat menghubungi server." };
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/session", { method: "DELETE" });
    } catch {
      // Tetap bersihkan state lokal.
    }
    setInfo(null);
    setAuth("login");
    setEvents([]);
    setToasts([]);
    setSendingMode(null);
    setOptimisticMode(null);
    setSendingWifi(null);
  }

  const handleMode = useCallback(
    async (value: ModeValue) => {
      if (!canControl || sendingMode !== null) return;
      setSendingMode(value);
      setOptimisticMode(value);
      addEvent("info", `Perintah mode → ${MODE_SHORT[value]}`);
      const result = await postCmd({ type: "cmd", cmd: "mode", value });
      if (result.ok) {
        addEvent("ok", `Mode ${MODE_SHORT[value]} terkirim (rid ${result.rid?.slice(0, 8) ?? "—"})`);
        pushToast("ok", `Mode ${MODE_SHORT[value]} terkirim`);
      } else {
        setOptimisticMode(null);
        addEvent("bad", `Perintah mode gagal: ${result.error}`);
        pushToast("bad", result.error);
      }
      setSendingMode(null);
    },
    [canControl, sendingMode, addEvent, pushToast],
  );

  const handleWifi = useCallback(
    async (value: 0 | 10) => {
      if (!canControl || sendingWifi !== null) return;
      setSendingWifi(value);
      addEvent("info", value === 0 ? "Perintah WiFi → mati" : "Perintah WiFi → +10 menit");
      const result = await postCmd({ type: "cmd", cmd: "wifi", value });
      if (result.ok) {
        addEvent(
          "ok",
          value === 0
            ? "WiFi dimatikan (perintah terkirim)"
            : "Jendela WiFi diperpanjang 10 menit",
        );
        pushToast("ok", value === 0 ? "WiFi dimatikan" : "WiFi diperpanjang 10 menit");
      } else {
        addEvent("bad", `Perintah WiFi gagal: ${result.error}`);
        pushToast("bad", result.error);
      }
      setSendingWifi(null);
    },
    [canControl, sendingWifi, addEvent, pushToast],
  );

  const handleLamp = useCallback(
    async (cmd: LampCmd, value: 0 | 1) => {
      if (!canControl) {
        pushToast("bad", "Perangkat belum siap menerima perintah.");
        return false;
      }
      const labels: Record<LampCmd, string> = {
        kota: "Kota",
        dekat: "Dekat",
        jauh: "Jauh",
        pass: "Pass beam",
      };
      try {
        const res = await fetch("/api/cmd", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "cmd", cmd, value }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };
        if (!res.ok || data.ok !== true) {
          const message = data.error ?? "Gagal mengirim perintah lampu.";
          addEvent("bad", message);
          pushToast("bad", message);
          return false;
        }
        addEvent(
          "info",
          cmd === "pass"
            ? `Pass beam ${value ? "ditekan" : "dilepas"}`
            : `${labels[cmd]} ${value ? "ON" : "OFF"}`,
        );
        return true;
      } catch {
        const message = "Jaringan bermasalah saat mengirim perintah lampu.";
        addEvent("bad", message);
        pushToast("bad", message);
        return false;
      }
    },
    [canControl, addEvent, pushToast],
  );

  const handleSaveConfig = useCallback(
    async (config: DeviceConfig): Promise<SaveResult> => {
      if (!canControl) {
        return { ok: false, message: "Perangkat sedang offline. Coba lagi nanti." };
      }
      const result = await postCmd({ type: "config", config });
      if (result.ok) {
        const rid = result.rid?.slice(0, 8) ?? "—";
        if (result.ack === null) {
          addEvent("warn", `Konfigurasi terkirim, belum dikonfirmasi · rid ${rid}`);
          pushToast("warn", "Terkirim. Perangkat belum mengonfirmasi.");
          return { ok: true, message: `Terkirim (rid ${rid}); perangkat belum mengonfirmasi.` };
        }
        addEvent("ok", `Konfigurasi disimpan · ack rid ${rid}`);
        pushToast("ok", "Konfigurasi diterima perangkat.");
        return { ok: true, message: `Ack diterima dari perangkat (rid ${rid}).` };
      }
      addEvent("bad", `Simpan konfigurasi gagal: ${result.error}`);
      pushToast("bad", result.error);
      return { ok: false, message: result.error };
    },
    [canControl, addEvent, pushToast],
  );

  if (auth === "checking") {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="flex items-center gap-2.5 text-sm text-mute" role="status">
          <span className="spinner h-4 w-4 rounded-full border-2 border-mute border-t-transparent" />
          Memeriksa sesi…
        </div>
      </main>
    );
  }

  if (auth === "login") {
    return <LoginScreen onLogin={handleLogin} />;
  }

  return (
    <main className="min-h-screen">
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6">
        <Header
          deviceId={deviceId}
          conn={device.conn}
          online={effectiveOnline}
          lastSeen={device.lastSeen}
          now={now}
          uptime={device.state?.up ?? null}
          rssi={device.state?.rssi ?? null}
          mode={mode}
          stale={stale}
          onLogout={handleLogout}
        />

        <OfflineBanner
          conn={device.conn}
          online={effectiveOnline}
          radioOff={radioOff}
          stale={stale}
          lastSeen={device.lastSeen}
          now={now}
        />

        <DeviceTabs device={activeDevice} onChange={chooseDevice} />

        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-3">
            <WifiCard
              state={device.state}
              disabled={!canControl}
              pending={sendingWifi}
              onWifi={handleWifi}
            />
            {activeDevice === "vixion" ? (
              <VixionPanel
                state={device.state}
                disabled={!canControl}
                onLamp={handleLamp}
              />
            ) : (
              <LivePanel
                state={device.state}
                mode={mode}
                pendingMode={sendingMode}
                disabled={!canControl}
                onMode={handleMode}
              />
            )}
            <ConfigForm
              key={activeDevice}
              variant={activeDevice}
              config={device.config}
              disabled={!canControl}
              onSave={handleSaveConfig}
            />
          </div>

          <div className="lg:sticky lg:top-4 lg:self-start">
            <EventLog events={events} onClear={() => setEvents([])} />
          </div>
        </div>

        <div className="mt-3">
          <WiringCard variant={activeDevice} />
        </div>
      </div>

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </main>
  );
}
