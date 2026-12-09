/** Kontrak data yang dibagikan antara server dan browser. */

export type ModeValue = 0 | 1 | 2;

export type Bit = 0 | 1;

export interface DeviceInputs {
  fuel: Bit;
  high: Bit;
  beam: Bit;
  /** High switch terpisah (GPIO3 lewat resistor). Firmware baru. */
  far?: Bit;
}

export interface DeviceOutputs {
  kota: Bit;
  dekat: Bit;
  jauh: Bit;
  jok: Bit;
  starter: Bit;
}

export interface DeviceState {
  v: number;
  up: number;
  rssi: number;
  mode: ModeValue;
  start: number;
  /** Detik tersisa jendela WiFi; 0 = radio mati. Hilang di firmware lama. */
  wifiS?: number;
  /** Tegangan GPIO3 dalam mV untuk kalibrasi pass beam vs high switch. */
  adc?: number;
  in: DeviceInputs;
  out: DeviceOutputs;
  /** Saklar yang diperintahkan dashboard (firmware Vixion). */
  sw?: { kota: 0 | 1; dekat: 0 | 1; jauh: 0 | 1 };
}

export interface DeviceConfig {
  v: number;
  holdStarterMs: number;
  starterCooldownMs: number;
  blinkMs: number;
  highOverrideBeam: boolean;
  jokBlockDuringStarter: boolean;
}

export const DEFAULT_CONFIG: DeviceConfig = {
  v: 1,
  holdStarterMs: 500,
  starterCooldownMs: 1500,
  blinkMs: 1000,
  highOverrideBeam: true,
  jokBlockDuringStarter: true,
};

export const MODE_LABELS: Record<ModeValue, string> = {
  0: "MATI",
  1: "KOTA",
  2: "KOTA + DEKAT",
};

export const MODE_SHORT: Record<ModeValue, string> = {
  0: "MATI",
  1: "KOTA",
  2: "KOTA+DEKAT",
};

export interface NumericFieldSpec {
  key: NumericConfigKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  def: number;
  hint: string;
}

export type NumericConfigKey =
  | "holdStarterMs"
  | "starterCooldownMs"
  | "blinkMs";

export const NUMERIC_FIELDS: NumericFieldSpec[] = [
  {
    key: "holdStarterMs",
    label: "Tahan starter",
    unit: "ms",
    min: 200,
    max: 2000,
    step: 50,
    def: DEFAULT_CONFIG.holdStarterMs,
    hint: "200–2000 ms",
  },
  {
    key: "starterCooldownMs",
    label: "Jeda antar-starter",
    unit: "ms",
    min: 0,
    max: 5000,
    step: 100,
    def: DEFAULT_CONFIG.starterCooldownMs,
    hint: "0–5000 ms",
  },
  {
    key: "blinkMs",
    label: "Interval kedip",
    unit: "ms",
    min: 40,
    max: 1000,
    step: 10,
    def: DEFAULT_CONFIG.blinkMs,
    hint: "40–1000 ms",
  },
];

export const BOOLEAN_FIELDS: {
  key: "highOverrideBeam" | "jokBlockDuringStarter";
  label: string;
  hint: string;
}[] = [
  {
    key: "highOverrideBeam",
    label: "High ON menimpa Beam",
    hint: "Saat lampu jauh aktif, sinyal beam diabaikan.",
  },
  {
    key: "jokBlockDuringStarter",
    label: "Kunci jok saat starter",
    hint: "Jok tidak dapat dibuka selama starter berjalan.",
  },
];

function asBit(value: unknown): Bit {
  return value === 1 || value === true ? 1 : 0;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asMode(value: unknown): ModeValue {
  return value === 1 || value === 2 ? value : 0;
}

/** Validasi longgar untuk payload state dari perangkat. */
export function parseDeviceState(raw: unknown): DeviceState | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const input = (src.in ?? {}) as Record<string, unknown>;
  const output = (src.out ?? {}) as Record<string, unknown>;
  if (typeof src.v !== "number") return null;

  return {
    v: asNumber(src.v, 1),
    up: Math.max(0, asNumber(src.up)),
    rssi: asNumber(src.rssi, -127),
    mode: asMode(src.mode),
    start: asNumber(src.start),
    wifiS:
      typeof src.wifiS === "number" && Number.isFinite(src.wifiS)
        ? Math.max(0, Math.floor(src.wifiS))
        : undefined,
    adc:
      typeof src.adc === "number" && Number.isFinite(src.adc)
        ? Math.max(0, Math.round(src.adc))
        : undefined,
    in: {
      fuel: asBit(input.fuel),
      high: asBit(input.high),
      beam: asBit(input.beam),
      far: asBit(input.far),
    },
    out: {
      kota: asBit(output.kota),
      dekat: asBit(output.dekat),
      jauh: asBit(output.jauh),
      jok: asBit(output.jok),
      starter: asBit(output.starter),
    },
  };
}

/** Validasi longgar untuk payload config dari perangkat. */
export function parseDeviceConfig(raw: unknown): DeviceConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const result: DeviceConfig = {
    v: asNumber(src.v, 1),
    holdStarterMs: asNumber(src.holdStarterMs, DEFAULT_CONFIG.holdStarterMs),
    starterCooldownMs: asNumber(
      src.starterCooldownMs,
      DEFAULT_CONFIG.starterCooldownMs,
    ),
    blinkMs: asNumber(src.blinkMs, DEFAULT_CONFIG.blinkMs),
    highOverrideBeam:
      typeof src.highOverrideBeam === "boolean"
        ? src.highOverrideBeam
        : DEFAULT_CONFIG.highOverrideBeam,
    jokBlockDuringStarter:
      typeof src.jokBlockDuringStarter === "boolean"
        ? src.jokBlockDuringStarter
        : DEFAULT_CONFIG.jokBlockDuringStarter,
  };
  return result;
}

export function isOnlineStatus(raw: string): boolean | null {
  const value = raw.trim().toLowerCase();
  if (value === "online") return true;
  if (value === "offline") return false;
  return null;
}

export interface ConfigValidation {
  values: DeviceConfig | null;
  errors: Partial<Record<NumericConfigKey, string>>;
}

/** Validasi nilai form (string) terhadap batas firmware. */
export function validateConfigForm(
  form: Record<NumericConfigKey, string>,
  booleans: Record<"highOverrideBeam" | "jokBlockDuringStarter", boolean>,
): ConfigValidation {
  const errors: Partial<Record<NumericConfigKey, string>> = {};
  const values: DeviceConfig = { ...DEFAULT_CONFIG };

  for (const field of NUMERIC_FIELDS) {
    const raw = form[field.key].trim();
    const parsed = Number(raw);
    if (raw === "" || !Number.isFinite(parsed) || !Number.isInteger(parsed)) {
      errors[field.key] = "Harus bilangan bulat.";
      continue;
    }
    if (parsed < field.min || parsed > field.max) {
      errors[field.key] = `Rentang ${field.min}–${field.max} ms.`;
      continue;
    }
    values[field.key] = parsed;
  }

  values.highOverrideBeam = booleans.highOverrideBeam;
  values.jokBlockDuringStarter = booleans.jokBlockDuringStarter;

  return {
    values: Object.keys(errors).length === 0 ? values : null,
    errors,
  };
}
