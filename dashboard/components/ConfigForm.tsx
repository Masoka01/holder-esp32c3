"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  BOOLEAN_FIELDS,
  DEFAULT_CONFIG,
  NUMERIC_FIELDS,
  validateConfigForm,
  type DeviceConfig,
  type NumericConfigKey,
} from "@/lib/device";
import { cn } from "@/lib/format";
import { CheckIcon, ResetIcon, SaveIcon, XIcon } from "./icons";

export interface SaveResult {
  ok: boolean;
  message: string;
}

interface ConfigFormProps {
  config: DeviceConfig | null;
  disabled: boolean;
  onSave: (config: DeviceConfig) => Promise<SaveResult>;
  /** Vixion: sembunyikan toggle khusus Ninja + default tahan 600 ms. */
  variant?: "ninja" | "vixion";
}

type FormValues = Record<NumericConfigKey, string>;
type BoolValues = Record<"highOverrideBeam" | "jokBlockDuringStarter", boolean>;

function toForm(config: DeviceConfig): FormValues {
  return {
    holdStarterMs: String(config.holdStarterMs),
    starterCooldownMs: String(config.starterCooldownMs),
    blinkMs: String(config.blinkMs),
  };
}

function toBooleans(config: DeviceConfig): BoolValues {
  return {
    highOverrideBeam: config.highOverrideBeam,
    jokBlockDuringStarter: config.jokBlockDuringStarter,
  };
}

export default function ConfigForm({
  config,
  disabled,
  onSave,
  variant = "ninja",
}: ConfigFormProps) {
  const baseConfig =
    variant === "vixion"
      ? { ...DEFAULT_CONFIG, holdStarterMs: 600 }
      : DEFAULT_CONFIG;
  const [form, setForm] = useState<FormValues>(() => toForm(baseConfig));
  const [booleans, setBooleans] = useState<BoolValues>(() => toBooleans(DEFAULT_CONFIG));
  const [errors, setErrors] = useState<Partial<Record<NumericConfigKey, string>>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState<{ ok: boolean; message: string } | null>(null);

  const lastConfigRef = useRef<string>("");
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  useEffect(() => {
    if (!config || dirtyRef.current) return;
    const serialized = JSON.stringify(config);
    if (serialized === lastConfigRef.current) return;
    lastConfigRef.current = serialized;
    setForm(toForm(config));
    setBooleans(toBooleans(config));
    setErrors({});
  }, [config]);

  function changeNumber(key: NumericConfigKey, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setDirty(true);
    setAck(null);
  }

  function toggle(key: keyof BoolValues) {
    setBooleans((prev) => ({ ...prev, [key]: !prev[key] }));
    setDirty(true);
    setAck(null);
  }

  async function persist(values: DeviceConfig) {
    setBusy(true);
    setAck(null);
    try {
      const result = await onSave(values);
      setAck({ ok: result.ok, message: result.message });
      if (result.ok) {
        setForm(toForm(values));
        setBooleans(toBooleans(values));
        setErrors({});
        setDirty(false);
        lastConfigRef.current = config ? JSON.stringify(config) : JSON.stringify(values);
      }
    } catch {
      setAck({ ok: false, message: "Gagal mengirim konfigurasi." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disabled) return;
    const validation = validateConfigForm(form, booleans);
    if (!validation.values) {
      setErrors(validation.errors);
      setAck({ ok: false, message: "Periksa kembali nilai yang ditandai." });
      return;
    }
    await persist(validation.values);
  }

  async function handleReset() {
    if (busy || disabled) return;
    const defaults: DeviceConfig = { ...DEFAULT_CONFIG };
    setForm(toForm(defaults));
    setBooleans(toBooleans(defaults));
    setErrors({});
    await persist(defaults);
  }

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="config-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="config-title" className="text-sm font-semibold tracking-tight">
            Konfigurasi perangkat
          </h2>
          <p className="mt-0.5 text-xs text-mute">
            Disimpan ke perangkat dan diterapkan seketika.
          </p>
        </div>
        {dirty ? (
          <span className="rounded-full border border-warn/35 bg-warn/10 px-2.5 py-1 text-[10px] font-semibold text-warn">
            belum disimpan
          </span>
        ) : null}
      </div>

      <form className="mt-4 space-y-4" onSubmit={handleSubmit} noValidate>
        <div
          className={cn(
            "grid grid-cols-1 gap-3",
            variant === "vixion" ? "sm:grid-cols-2" : "sm:grid-cols-3",
          )}
        >
          {NUMERIC_FIELDS.map((field) => {
            const error = errors[field.key];
            const inputId = `cfg-${field.key}`;
            const errorId = `${inputId}-error`;
            const isVixionHold =
              variant === "vixion" && field.key === "holdStarterMs";
            const isVixionBlink =
              variant === "vixion" && field.key === "blinkMs";
            const label = isVixionHold
              ? "Tahan tombol jauh (starter)"
              : isVixionBlink
                ? "Interval kedip jauh"
                : field.label;
            const hint = isVixionHold
              ? "jok < ini · starter ≥ ini"
              : isVixionBlink
                ? "pass beam saat dekat nyala"
                : field.hint;
            return (
              <div key={field.key} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor={inputId} className="text-xs font-medium text-ink">
                    {label}
                  </label>
                  <span className="text-[10px] text-mute">{hint}</span>
                </div>
                <div className="relative">
                  <input
                    id={inputId}
                    name={field.key}
                    type="number"
                    inputMode="numeric"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={form[field.key]}
                    onChange={(event) => changeNumber(field.key, event.target.value)}
                    disabled={disabled || busy}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    className={cn("field pr-10 tabular-nums", error && "border-bad/60 focus:border-bad")}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-mute">
                    {field.unit}
                  </span>
                </div>
                <div className="min-h-[16px]">
                  {error ? (
                    <p id={errorId} className="text-[11px] font-medium text-bad">
                      {error}
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-mute/70">
          Debounce input tetap 30 ms dan tidak dapat diubah.
        </p>

        {variant === "ninja" ? (
        <div className="space-y-2 border-t border-line pt-4">
          {BOOLEAN_FIELDS.map((field) => {
            const checked = booleans[field.key];
            return (
              <button
                key={field.key}
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={() => toggle(field.key)}
                disabled={disabled || busy}
                className={cn(
                  "flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                  checked
                    ? "border-ok/30 bg-ok/[0.06]"
                    : "border-line bg-panel2/60 hover:border-mute/35",
                )}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-medium text-ink">{field.label}</span>
                  <span className="mt-0.5 block text-[10px] leading-snug text-mute">
                    {field.hint}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "relative h-6 w-11 shrink-0 rounded-full border transition-colors",
                    checked ? "border-ok/50 bg-ok/30" : "border-line bg-panel2",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full transition-transform",
                      checked ? "left-[2px] translate-x-[22px] bg-ok" : "left-[2px] bg-mute",
                    )}
                  />
                </span>
              </button>
            );
          })}
        </div>
        ) : null}

        <div className="min-h-[20px]" aria-live="polite">
          {ack ? (
            <p
              className={cn(
                "inline-flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium",
                ack.ok
                  ? "border-ok/30 bg-ok/10 text-ok"
                  : "border-bad/30 bg-bad/10 text-bad",
              )}
            >
              {ack.ok ? (
                <CheckIcon className="mt-[1px] h-3.5 w-3.5 shrink-0" />
              ) : (
                <XIcon className="mt-[1px] h-3.5 w-3.5 shrink-0" />
              )}
              {ack.message}
            </p>
          ) : (
            <p className="text-[11px] text-mute/70">
              {variant === "vixion"
                ? "Default Vixion: 600 ms tahan starter, 1500 ms jeda; debounce 30 ms tetap."
                : "Default firmware: 500 / 1500 / 120 ms; debounce 30 ms tetap."}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" className="btn-primary flex-1" disabled={disabled || busy}>
            {busy ? (
              <>
                <span className="spinner h-4 w-4 rounded-full border-2 border-current border-t-transparent" />
                Mengirim…
              </>
            ) : (
              <>
                <SaveIcon className="h-4 w-4" />
                Simpan
              </>
            )}
          </button>
          <button
            type="button"
            className="btn-ghost flex-1"
            onClick={handleReset}
            disabled={disabled || busy}
          >
            <ResetIcon className="h-4 w-4" />
            Kembalikan bawaan
          </button>
        </div>
      </form>
    </section>
  );
}
