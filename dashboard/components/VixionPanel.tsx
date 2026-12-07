"use client";

import { useEffect, useRef, useState } from "react";
import type { DeviceState } from "@/lib/device";
import { cn } from "@/lib/format";
import { BulbIcon, DoorIcon, HighBeamIcon, StarterIcon } from "./icons";

export type LampCmd = "kota" | "dekat" | "jauh";

interface VixionPanelProps {
  state: DeviceState | null;
  disabled: boolean;
  /** Kirim perintah; resolve false kalau gagal. */
  onLamp: (cmd: LampCmd, value: 0 | 1) => Promise<boolean>;
}

function StateChip({ label, active }: { label: string; active: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-bold tracking-wide",
        active
          ? "border-ok/35 bg-ok/10 text-ok"
          : "border-line bg-panel2 text-mute",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", active ? "bg-ok" : "bg-mute/50")} />
      {label} {active ? "ON" : "OFF"}
    </span>
  );
}

export default function VixionPanel({
  state,
  disabled,
  onLamp,
}: VixionPanelProps) {
  const [optKota, setOptKota] = useState<boolean | null>(null);
  const [optDekat, setOptDekat] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<LampCmd | null>(null);
  const [held, setHeld] = useState(false);
  const pressRef = useRef<Promise<boolean> | null>(null);
  const optTimer = useRef<number | null>(null);

  const kotaOn = optKota ?? state?.out.kota === 1;
  const dekatOn = optDekat ?? state?.out.dekat === 1;
  const jauhOn = state?.out.jauh === 1;
  const jokOn = state?.out.jok === 1;
  const starterOn = state?.out.starter === 1;

  // State baru dari perangkat menggantikan nilai optimistis.
  useEffect(() => {
    setOptKota(null);
    setOptDekat(null);
  }, [state?.out.kota, state?.out.dekat]);

  useEffect(() => {
    return () => {
      if (optTimer.current !== null) window.clearTimeout(optTimer.current);
    };
  }, []);

  const toggle = async (cmd: "kota" | "dekat") => {
    if (disabled || busy) return;
    const next = cmd === "kota" ? !kotaOn : !dekatOn;
    if (cmd === "kota") {
      setOptKota(next);
      if (!next) setOptDekat(false);
    } else {
      setOptDekat(next);
      if (next) setOptKota(true);
    }
    if (optTimer.current !== null) window.clearTimeout(optTimer.current);
    // Nilai optimistis kedaluwarsa kalau perangkat tidak mengirim state baru.
    optTimer.current = window.setTimeout(() => {
      setOptKota(null);
      setOptDekat(null);
    }, 4000);

    setBusy(cmd);
    const ok = await onLamp(cmd, next ? 1 : 0);
    if (!ok) {
      setOptKota(null);
      setOptDekat(null);
    }
    setBusy(null);
  };

  const pressDown = () => {
    if (disabled || held) return;
    setHeld(true);
    pressRef.current = onLamp("jauh", 1);
  };

  const pressUp = async () => {
    if (!held) return;
    setHeld(false);
    // Pastikan pesan "tekan" terkirim lebih dulu supaya urutan MQTT benar.
    if (pressRef.current) await pressRef.current;
    pressRef.current = null;
    await onLamp("jauh", 0);
  };

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="vixion-lampu-title">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="vixion-lampu-title" className="text-sm font-semibold tracking-tight">
            Kontrol lampu
          </h2>
          <p className="mt-0.5 text-xs text-mute">Kota · Dekat · Jauh</p>
        </div>
        <span className="rounded-full border border-line bg-panel2 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-mute">
          vixion
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => toggle("kota")}
          aria-pressed={kotaOn}
          disabled={disabled || busy !== null}
          className={cn(
            "flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-xl border px-3 py-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            kotaOn
              ? "border-warn/40 bg-warn/10 text-warn"
              : "border-line bg-panel2/60 text-mute hover:border-mute/35",
          )}
        >
          <BulbIcon className="h-5 w-5" />
          <span className="text-xs font-semibold text-ink">Kota</span>
          <span className="text-[10px] font-bold tracking-wide">
            {kotaOn ? "ON" : "OFF"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => toggle("dekat")}
          aria-pressed={dekatOn}
          disabled={disabled || busy !== null}
          className={cn(
            "flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-xl border px-3 py-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            dekatOn
              ? "border-warn/40 bg-warn/10 text-warn"
              : "border-line bg-panel2/60 text-mute hover:border-mute/35",
          )}
        >
          <BulbIcon className="h-5 w-5" />
          <span className="text-xs font-semibold text-ink">Dekat</span>
          <span className="text-[10px] font-bold tracking-wide">
            {dekatOn ? "ON" : "OFF"}
          </span>
        </button>
      </div>

      <button
        type="button"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          pressDown();
        }}
        onPointerUp={pressUp}
        onPointerCancel={pressUp}
        onPointerLeave={() => {
          if (held) pressUp();
        }}
        onKeyDown={(event) => {
          if (event.repeat) return;
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            pressDown();
          }
        }}
        onKeyUp={(event) => {
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            pressUp();
          }
        }}
        disabled={disabled}
        aria-label="Jauh — tahan untuk aksi"
        className={cn(
          "mt-2 flex min-h-[64px] w-full touch-none select-none items-center justify-center gap-2 rounded-xl border px-3 py-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          held
            ? "border-warn bg-warn text-[#1a1503] shadow-sm shadow-black/30"
            : "border-line bg-panel2/60 text-ink hover:border-mute/35",
        )}
      >
        <HighBeamIcon className={cn("h-5 w-5", held ? "" : "text-mute")} />
        <span className="text-sm font-semibold">Jauh</span>
        <span className="text-[10px] font-medium opacity-80">
          {held ? "ditahan" : "tekan & tahan"}
        </span>
      </button>

      <p className="mt-2 text-[11px] leading-snug text-mute">
        Dekat ON = jauh berkedip. Senja saja = dekat + jauh penuh. Semua lampu
        mati = jok (tahan pendek) atau starter (tahan lebih lama).
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
        <StateChip label="Jauh" active={jauhOn} />
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2 py-1 text-[10px] font-bold tracking-wide text-mute">
          <DoorIcon className="h-3.5 w-3.5" />
          Jok {jokOn ? "ON" : "OFF"}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-bold tracking-wide",
            starterOn
              ? "border-warn/35 bg-warn/10 text-warn"
              : "border-line bg-panel2 text-mute",
          )}
        >
          <StarterIcon className="h-3.5 w-3.5" />
          Starter {starterOn ? "ON" : "OFF"}
        </span>
      </div>
    </section>
  );
}
