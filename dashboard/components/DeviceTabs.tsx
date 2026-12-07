"use client";

import { cn } from "@/lib/format";

export type DeviceId = "ninja" | "vixion";

interface DeviceTabsProps {
  device: DeviceId;
  onChange: (device: DeviceId) => void;
}

const TABS: { id: DeviceId; label: string }[] = [
  { id: "ninja", label: "Saklar Ninja" },
  { id: "vixion", label: "Vixion" },
];

export default function DeviceTabs({ device, onChange }: DeviceTabsProps) {
  return (
    <div
      role="group"
      aria-label="Pilih perangkat"
      className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-panel2/60 p-1"
    >
      {TABS.map((tab) => {
        const selected = device === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            aria-pressed={selected}
            className={cn(
              "inline-flex min-h-[44px] items-center justify-center rounded-lg px-2 text-xs font-semibold leading-tight transition-colors sm:text-sm",
              selected
                ? "bg-warn text-[#1a1503] shadow-sm shadow-black/30"
                : "text-mute hover:bg-line/50 hover:text-ink",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
