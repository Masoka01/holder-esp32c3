interface WiringInput {
  label: string;
  gpio: number;
  note: string;
}

interface WiringOutput {
  label: string;
  gpio: number;
}

// Sumber: firmware/saklar_motor/src/Pins.h (pin sama untuk holder-vixion)
const INPUTS_NINJA: WiringInput[] = [
  { label: "Fuel", gpio: 0, note: "tap = ganti mode lampu, tahan 500 ms = starter" },
  { label: "High", gpio: 1, note: "saklar lampu jauh, menimpa beam" },
  { label: "Beam", gpio: 3, note: "saklar beam" },
];

const INPUTS_VIXION: WiringInput[] = [
  { label: "Kota", gpio: 0, note: "saklar senja / lampu kota" },
  { label: "Dekat", gpio: 1, note: "saklar lampu dekat (otomatis kota)" },
  {
    label: "Pass beam / High",
    gpio: 3,
    note: "satu pin, dua level: high 0 V · pass lewat resistor",
  },
];

const OUTPUTS: WiringOutput[] = [
  { label: "Kota", gpio: 4 },
  { label: "Dekat", gpio: 5 },
  { label: "Jauh", gpio: 6 },
  { label: "Jok", gpio: 7 },
  { label: "Starter", gpio: 10 },
];

function GpioBadge({ gpio }: { gpio: number }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-md border border-line bg-panel2 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-ink">
      GPIO{gpio}
    </span>
  );
}

export default function WiringCard({ variant = "ninja" }: { variant?: "ninja" | "vixion" }) {
  const inputList = variant === "vixion" ? INPUTS_VIXION : INPUTS_NINJA;
  return (
    <section className="card p-4 sm:p-5" aria-labelledby="wiring-title">
      <div>
        <h2 id="wiring-title" className="text-sm font-semibold tracking-tight">
          Wiring perangkat
        </h2>
        <p className="mt-0.5 text-xs text-mute">
          Peta pin firmware {variant === "vixion" ? "Vixion" : "Ninja"} · ESP32-C3
        </p>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="card-inset p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Input</p>
            <span className="text-[10px] font-medium text-mute">
              aktif LOW · saklar ke GND
            </span>
          </div>
          <ul className="mt-2 list-none">
            {inputList.map((item) => (
              <li
                key={item.label}
                className="border-b border-line/60 py-2 last:border-b-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink">{item.label}</span>
                  <GpioBadge gpio={item.gpio} />
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-mute">
                  {item.note}
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div className="card-inset p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Output relay</p>
            <span className="text-[10px] font-medium text-mute">aktif HIGH</span>
          </div>
          <ul className="mt-2 list-none">
            {OUTPUTS.map((item) => (
              <li
                key={item.label}
                className="flex min-h-[36px] items-center justify-between gap-2 border-b border-line/60 py-1.5 last:border-b-0"
              >
                <span className="text-sm font-medium text-ink">{item.label}</span>
                <GpioBadge gpio={item.gpio} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-3 space-y-1 border-t border-line/60 pt-3">
        <p className="text-[10.5px] leading-relaxed text-mute">
          GPIO2/8/9 tidak dipakai (strapping + LED onboard); 18/19 USB; 20/21
          UART.
        </p>
        <p className="text-[10.5px] leading-relaxed text-mute">
          Input pull-up, relay aktif HIGH. Debounce input tetap 30 ms.
        </p>
        {variant === "vixion" ? (
          <p className="text-[10.5px] leading-relaxed text-mute">
            GPIO3 dibaca ADC: high switch langsung ke GND (±0 V) dan pass beam
            lewat resistor (±0,6 V). Pass beam = jok 1 detik / starter; high
            switch = lampu jauh konstan saat Kota/Dekat nyala. Keduanya tidak
            saling memicu (pass beam tidak terbaca saat high switch menyatu ke GND).
          </p>
        ) : null}
      </div>
    </section>
  );
}
