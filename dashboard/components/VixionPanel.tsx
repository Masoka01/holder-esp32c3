"use client";

import { useEffect, useRef, useState } from "react";
import type { DeviceState } from "@/lib/device";
import { cn } from "@/lib/format";
import { BulbIcon, DoorIcon, HighBeamIcon, StarterIcon } from "./icons";

export type LampCmd = "kota" | "dekat" | "jauh" | "pass";

interface VixionPanelProps {
  state: DeviceState | null;
  disabled: boolean;
  /** Kirim perintah; resolve false kalau gagal. */
  onLamp: (cmd: LampCmd, value: 0 | 1) => Promise<boolean>;
}

function StateChip({
  label,
  active,
  blink = false,
}: {
  label: string;
  active: boolean;
  blink?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-bold tracking-wide",
        active
          ? "border-ok/35 bg-ok/10 text-ok"
          : "border-line bg-panel2 text-mute",
        active && blink && "animate-[passBlink_0.5s_steps(1,end)_infinite]",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", active ? "bg-ok" : "bg-mute/50")} />
      {label} {active ? "ON" : "OFF"}
    </span>
  );
}

type SwitchCmd = "kota" | "dekat" | "jauh";

export default function VixionPanel({
  state,
  disabled,
  onLamp,
}: VixionPanelProps) {
  const [optKota, setOptKota] = useState<boolean | null>(null);
  const [optDekat, setOptDekat] = useState<boolean | null>(null);
  const [optJauh, setOptJauh] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<SwitchCmd | null>(null);
  const [held, setHeld] = useState(false);
  const pressRef = useRef<Promise<boolean> | null>(null);
  const optTimer = useRef<number | null>(null);

  const swKota = state?.sw?.kota ?? state?.out.kota ?? 0;
  const swDekat = state?.sw?.dekat ?? state?.out.dekat ?? 0;
  const swJauh = state?.sw?.jauh ?? state?.out.jauh ?? 0;

  const kotaOn = optKota ?? swKota === 1;
  const dekatOn = optDekat ?? swDekat === 1;
  const jauhOn = optJauh ?? swJauh === 1;
  const jokOn = state?.out.jok === 1;
  const starterOn = state?.out.starter === 1;

  // State baru dari perangkat menggantikan nilai optimistis.
  useEffect(() => {
    setOptKota(null);
    setOptDekat(null);
    setOptJauh(null);
  }, [state?.sw?.kota, state?.sw?.dekat, state?.sw?.jauh]);

  useEffect(() => {
    return () => {
      if (optTimer.current !== null) window.clearTimeout(optTimer.current);
    };
  }, []);

  const clearOptimistic = () => {
    setOptKota(null);
    setOptDekat(null);
    setOptJauh(null);
  };

  const armTimeout = () => {
    if (optTimer.current !== null) window.clearTimeout(optTimer.current);
    // Nilai optimistis kedaluwarsa kalau perangkat tidak mengirim state baru.
    optTimer.current = window.setTimeout(clearOptimistic, 4000);
  };

  const toggle = async (cmd: SwitchCmd) => {
    if (disabled || busy) return;
    const next =
      cmd === "kota" ? !kotaOn : cmd === "dekat" ? !dekatOn : !jauhOn;

    if (cmd === "kota") {
      setOptKota(next);
      if (!next) setOptDekat(false);
    } else if (cmd === "dekat") {
      setOptDekat(next);
      if (next) setOptKota(true);
    } else {
      setOptJauh(next);
    }
    armTimeout();

    setBusy(cmd);
    const ok = await onLamp(cmd, next ? 1 : 0);
    if (!ok) clearOptimistic();
    setBusy(null);
  };

  const pressDown = () => {
    if (disabled || held) return;
    setHeld(true);
    pressRef.current = onLamp("pass", 1);
  };

  const pressUp = async () => {
    if (!held) return;
    setHeld(false);
    // Pastikan pesan "tekan" terkirim lebih dulu supaya urutan MQTT benar.
    if (pressRef.current) await pressRef.current;
    pressRef.current = null;
    await onLamp("pass", 0);
  };

  const switchClass = (on: boolean) =>
    cn(
      "flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50",
      on
        ? "border-warn/40 bg-warn/10 text-warn"
        : "border-line bg-panel2/60 text-mute hover:border-mute/35",
    );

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

      <div className="mt-4 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => toggle("kota")}
          aria-pressed={kotaOn}
          disabled={disabled || busy !== null}
          className={switchClass(kotaOn)}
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
          className={switchClass(dekatOn)}
        >
          <BulbIcon className="h-5 w-5" />
          <span className="text-xs font-semibold text-ink">Dekat</span>
          <span className="text-[10px] font-bold tracking-wide">
            {dekatOn ? "ON" : "OFF"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => toggle("jauh")}
          aria-pressed={jauhOn}
          disabled={disabled || busy !== null}
          className={switchClass(jauhOn)}
        >
          <HighBeamIcon className="h-5 w-5" />
          <span className="text-xs font-semibold text-ink">Jauh</span>
          <span className="text-[10px] font-bold tracking-wide">
            {jauhOn ? "ON" : "OFF"}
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
        aria-label="Pass beam — tekan & tahan"
        className={cn(
          "mt-2 flex min-h-[56px] w-full touch-none select-none items-center justify-center gap-2 rounded-xl border px-3 py-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          held
            ? "border-warn bg-warn text-[#1a1503] shadow-sm shadow-black/30"
            : "border-line bg-panel2/60 text-ink hover:border-mute/35",
        )}
      >
        <HighBeamIcon className={cn("h-5 w-5", held ? "" : "text-mute")} />
        <span className="text-sm font-semibold">Pass beam</span>
        <span className="text-[10px] font-medium opacity-80">
          {held ? "ditahan" : "tap jok · tahan starter"}
        </span>
      </button>

      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
        <StateChip label="Pass beam" active={held || state?.in.beam === 1} />
        <StateChip label="High" active={state?.in.far === 1} />
        {typeof state?.adc === "number" && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2 py-1 text-[10px] font-bold tracking-wide text-mute">
            ADC {state.adc} mV
          </span>
        )}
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
