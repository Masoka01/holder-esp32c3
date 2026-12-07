"use client";

import type { Toast } from "@/lib/log";
import { cn } from "@/lib/format";
import { CheckIcon, XIcon } from "./icons";

interface ToastsProps {
  toasts: Toast[];
  onDismiss: (id: string) => void;
}

const TONE: Record<Toast["kind"], string> = {
  ok: "border-ok/35 bg-ok/10 text-ok",
  warn: "border-warn/35 bg-warn/10 text-warn",
  bad: "border-bad/35 bg-bad/10 text-bad",
  info: "border-line bg-panel text-ink",
};

export default function Toasts({ toasts, onDismiss }: ToastsProps) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            "animate-rise pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium shadow-lg shadow-black/40 backdrop-blur",
            TONE[toast.kind],
          )}
          role="status"
        >
          {toast.kind === "ok" ? (
            <CheckIcon className="mt-[1px] h-4 w-4 shrink-0" />
          ) : toast.kind === "bad" ? (
            <XIcon className="mt-[1px] h-4 w-4 shrink-0" />
          ) : (
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
          )}
          <span className="flex-1 leading-snug">{toast.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg opacity-70 transition-opacity hover:opacity-100"
            aria-label="Tutup notifikasi"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
