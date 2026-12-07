"use client";

import { useState, type FormEvent } from "react";
import { LockIcon } from "./icons";

interface LoginScreenProps {
  onLogin: (password: string) => Promise<{ ok: boolean; error?: string }>;
}

export default function LoginScreen({ onLogin }: LoginScreenProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (password.length === 0) {
      setError("Masukkan kata sandi terlebih dahulu.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await onLogin(password);
      if (!result.ok) {
        setError(result.error ?? "Kata sandi salah.");
        setPassword("");
      }
    } catch {
      setError("Tidak dapat menghubungi server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            "radial-gradient(38rem 26rem at 50% -8%, rgba(74,222,128,0.10), transparent 60%), radial-gradient(30rem 20rem at 85% 110%, rgba(251,191,36,0.07), transparent 60%)",
        }}
      />
      <section className="card animate-rise relative w-full max-w-sm p-6 shadow-2xl shadow-black/40 sm:p-7">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-panel2 text-warn">
            <LockIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="eyebrow">Kontrol Aksesori</p>
            <h1 className="text-lg font-semibold tracking-tight">Ninja Controller</h1>
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-mute">
          Masuk untuk memantau dan mengatur lampu serta aksesori motor.
          Perangkat terhubung melalui broker MQTT.
        </p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="space-y-1.5">
            <label htmlFor="dash-password" className="eyebrow block">
              Kata sandi
            </label>
            <input
              id="dash-password"
              name="password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError(null);
              }}
              disabled={busy}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "dash-login-error" : undefined}
              className="field"
              placeholder="••••••••"
            />
          </div>

          <div aria-live="polite" className="min-h-[20px]">
            {error ? (
              <p
                id="dash-login-error"
                className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-xs font-medium text-bad"
              >
                {error}
              </p>
            ) : null}
          </div>

          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? (
              <>
                <span className="spinner h-4 w-4 rounded-full border-2 border-current border-t-transparent" />
                Memeriksa…
              </>
            ) : (
              "Masuk"
            )}
          </button>
        </form>

        <p className="mt-6 border-t border-line pt-4 text-[11px] leading-relaxed text-mute/80">
          Kredensial tulis broker tidak pernah dikirim ke browser. Semua perintah
          melewati server dashboard.
        </p>
      </section>
    </main>
  );
}
