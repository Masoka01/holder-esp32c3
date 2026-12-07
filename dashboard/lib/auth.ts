import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "dash";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;

/**
 * Atribut cookie sesi. `secure` mengikuti skema request: Vercel selalu HTTPS,
 * sedangkan `next dev` di http://localhost tetap bisa menyimpan cookie.
 */
export function cookieOptions(isHttps: boolean) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: isHttps,
    path: "/",
  };
}

function secret(): string | null {
  const value = process.env.DASH_SECRET;
  return value && value.length > 0 ? value : null;
}

/** Bandingkan dua string dengan waktu konstan (panjang disamakan via hash). */
export function safeCompare(input: string, expected: string): boolean {
  const a = createHash("sha256").update(input).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Buat nilai cookie: exp.<epoch-ms>.<hmac-sha256 dari "exp.<epoch-ms>"> */
export function signSession(): string {
  const key = secret();
  if (!key) throw new Error("DASH_SECRET belum diset");
  const exp = Date.now() + SESSION_MAX_AGE_MS;
  const payload = `exp.${exp}`;
  const signature = createHmac("sha256", key).update(payload).digest("hex");
  return `${payload}.${signature}`;
}

/** Verifikasi tanda tangan dan masa berlaku cookie. */
export function verifySession(value: string | undefined | null): boolean {
  if (!value) return false;
  const key = secret();
  if (!key) return false;

  const parts = value.split(".");
  if (parts.length !== 3) return false;
  const [prefix, expRaw, signature] = parts;
  if (prefix !== "exp" || !expRaw || !signature) return false;

  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;

  const expected = createHmac("sha256", key)
    .update(`exp.${exp}`)
    .digest("hex");

  if (signature.length !== expected.length) return false;
  return timingSafeEqual(
    Buffer.from(signature, "utf8"),
    Buffer.from(expected, "utf8"),
  );
}
