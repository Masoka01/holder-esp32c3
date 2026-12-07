"use client";

import type { ReactNode } from "react";
import type { DeviceState, ModeValue } from "@/lib/device";
import { MODE_LABELS } from "@/lib/device";
import { cn } from "@/lib/format";
import {
  BeamIcon,
  BulbIcon,
  DoorIcon,
  FuelIcon,
  HighBeamIcon,
  StarterIcon,
} from "./icons";

interface LivePanelProps {
  state: DeviceState | null;
  mode: ModeValue | null;
  pendingMode: ModeValue | null;
  disabled: boolean;
  onMode: (mode: ModeValue) => void;
}

function InputPill({
  label,
  active,
  icon,
}: {
  label: string;
  active: boolean;
  icon: ReactNode;
}) {
  return (
    <div
      className={cn(
        "card-inset flex flex-col items-center gap-1.5 px-2 py-3 transition-colors",
        active && "border-ok/35 bg-ok/10",
      )}
    >
      <span className={cn("text-mute", active && "text-ok")}>{icon}</span>
      <span className="text-[11px] font-medium text-mute">{label}</span>
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide",
          active ? "bg-ok/15 text-ok" : "bg-line/60 text-mute",
        )}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", active ? "bg-ok" : "bg-mute/60")} />
        {active ? "ON" : "OFF"}
      </span>
    </div>
  );
}

function OutputRow({
  label,
  active,
  icon,
  tone = "ok",
}: {
  label: string;
  active: boolean;
  icon: ReactNode;
  tone?: "ok" | "warn";
}) {
  return (
    <li className="flex min-h-[44px] items-center justify-between gap-3 border-b border-line/60 px-1 py-2 last:border-b-0">
      <span className="flex items-center gap-2.5 text-sm">
        <span className={cn("text-mute", active && (tone === "warn" ? "text-warn" : "text-ok"))}>
          {icon}
        </span>
        <span className={cn("font-medium", active ? "text-ink" : "text-mute")}>{label}</span>
      </span>
      <span
        className={cn(
          "inline-flex min-w-[52px] items-center justify-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold tracking-wide tabular-nums",
          active
            ? tone === "warn"
              ? "border-warn/35 bg-warn/10 text-warn"
              : "border-ok/35 bg-ok/10 text-ok"
            : "border-line bg-panel2 text-mute",
        )}
      >
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            active ? (tone === "warn" ? "bg-warn" : "bg-ok") : "bg-mute/50",
          )}
        />
        {active ? "ON" : "OFF"}
      </span>
    </li>
  );
}

export default function LivePanel({
  state,
  mode,
  pendingMode,
  disabled,
  onMode,
}: LivePanelProps) {
  const input = state?.in;
  const output = state?.out;
  const activeMode = mode;

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="live-title">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="live-title" className="text-sm font-semibold tracking-tight">
            Panel langsung
          </h2>
          <p className="mt-0.5 text-xs text-mute">Status input &amp; keluaran perangkat</p>
        </div>
        <span className="rounded-full border border-line bg-panel2 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-mute">
          retained
        </span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <InputPill
          label="Fuel"
          active={input?.fuel === 1}
          icon={<FuelIcon className="h-5 w-5" />}
        />
        <InputPill
          label="High"
          active={input?.high === 1}
          icon={<HighBeamIcon className="h-5 w-5" />}
        />
        <InputPill
          label="Beam"
          active={input?.beam === 1}
          icon={<BeamIcon className="h-5 w-5" />}
        />
      </div>

      <div className="mt-4">
        <p className="eyebrow mb-1">Keluaran</p>
        <ul className="list-none">
          <OutputRow label="Kota" active={output?.kota === 1} icon={<BulbIcon className="h-[18px] w-[18px]" />} />
          <OutputRow label="Dekat" active={output?.dekat === 1} icon={<BeamIcon className="h-[18px] w-[18px]" />} />
          <OutputRow label="Jauh" active={output?.jauh === 1} icon={<HighBeamIcon className="h-[18px] w-[18px]" />} />
          <OutputRow label="Jok" active={output?.jok === 1} icon={<DoorIcon className="h-[18px] w-[18px]" />} />
          <OutputRow
            label="Starter"
            active={output?.starter === 1}
            tone="warn"
            icon={<StarterIcon className="h-[18px] w-[18px]" />}
          />
        </ul>
      </div>

      <div className="mt-4 border-t border-line pt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="eyebrow">Mode lampu</p>
          {pendingMode !== null ? (
            <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-warn">
              <span className="spinner h-3 w-3 rounded-full border border-current border-t-transparent" />
              mengirim…
            </span>
          ) : null}
        </div>
        <div
          role="group"
          aria-label="Pilih mode lampu"
          className="grid grid-cols-3 gap-1.5 rounded-xl border border-line bg-panel2/60 p-1"
        >
          {([0, 1, 2] as ModeValue[]).map((value) => {
            const selected = activeMode === value;
            const pending = pendingMode === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => onMode(value)}
                disabled={disabled || pendingMode !== null}
                aria-pressed={selected}
                className={cn(
                  "inline-flex min-h-[44px] items-center justify-center rounded-lg px-1 text-[11px] font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:text-xs",
                  selected
                    ? "bg-warn text-[#1a1503] shadow-sm shadow-black/30"
                    : "text-mute hover:bg-line/50 hover:text-ink",
                )}
              >
                {pending ? (
                  <span className="spinner h-4 w-4 rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  MODE_LABELS[value]
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
