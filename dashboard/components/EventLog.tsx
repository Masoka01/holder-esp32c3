"use client";

import type { LogEvent, LogKind } from "@/lib/log";
import { clockTime, cn } from "@/lib/format";
import { TrashIcon } from "./icons";

interface EventLogProps {
  events: LogEvent[];
  onClear: () => void;
}

const KIND_DOT: Record<LogKind, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad",
  info: "bg-mute",
};

const KIND_TEXT: Record<LogKind, string> = {
  ok: "text-ink",
  warn: "text-warn",
  bad: "text-bad",
  info: "text-mute",
};

export default function EventLog({ events, onClear }: EventLogProps) {
  return (
    <section className="card flex h-full flex-col p-4 sm:p-5" aria-labelledby="log-title">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="log-title" className="text-sm font-semibold tracking-tight">
            Log peristiwa
          </h2>
          <p className="mt-0.5 text-xs text-mute">20 kejadian terakhir</p>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={events.length === 0}
          className="btn-ghost h-11 px-3 text-xs"
          aria-label="Bersihkan log peristiwa"
        >
          <TrashIcon className="h-4 w-4" />
          Bersihkan
        </button>
      </div>

      <div className="mt-3 min-h-[180px] flex-1 overflow-y-auto pr-1">
        {events.length === 0 ? (
          <div className="flex h-full min-h-[160px] items-center justify-center rounded-xl border border-dashed border-line/80 px-4 text-center">
            <p className="text-xs leading-relaxed text-mute">
              Belum ada peristiwa.
              <br />
              Aktivitas koneksi dan perintah akan tampil di sini.
            </p>
          </div>
        ) : (
          <ul className="list-none space-y-0">
            {events.map((event) => (
              <li
                key={event.id}
                className="flex items-start gap-2.5 border-b border-line/50 py-2 last:border-b-0"
              >
                <span
                  aria-hidden
                  className={cn("mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full", KIND_DOT[event.kind])}
                />
                <span className="w-[58px] shrink-0 font-mono text-[10px] leading-5 text-mute tabular-nums">
                  {clockTime(event.ts)}
                </span>
                <span className={cn("min-w-0 flex-1 text-[11px] leading-5", KIND_TEXT[event.kind])}>
                  {event.text}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
