import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { BOOLEAN_FIELDS, NUMERIC_FIELDS } from "@/lib/device";
import {
  publishConfig,
  publishLamp,
  publishMode,
  publishWifi,
  type WriteAuth,
} from "@/lib/mqtt-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

function badRequest(error: string) {
  return NextResponse.json({ ok: false, error }, { status: 400 });
}

function writeAuth(): WriteAuth | null {
  const username = process.env.MQTT_WRITE_USER?.trim();
  const password = process.env.MQTT_WRITE_PASS?.trim();
  if (!username || !password) return null;
  return { username, password };
}

export async function POST(request: NextRequest) {
  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  if (!verifySession(cookie)) {
    return NextResponse.json({ ok: false, error: "Tidak terautentikasi" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badRequest("Body JSON tidak valid");
  }
  if (!body || typeof body !== "object" || !("type" in body)) {
    return badRequest("Permintaan tidak valid");
  }

  const type = (body as { type?: unknown }).type;
  const auth = writeAuth();
  if (!auth) {
    return NextResponse.json(
      { ok: false, error: "Kredensial tulis broker belum dikonfigurasi" },
      { status: 500 },
    );
  }

  try {
    if (type === "cmd") {
      const { cmd, value } = body as { cmd?: unknown; value?: unknown };
      if (cmd === "mode") {
        if (value !== 0 && value !== 1 && value !== 2) {
          return badRequest("Nilai mode harus 0, 1, atau 2");
        }
        const result = await publishMode(value, auth);
        return NextResponse.json({ ok: true, rid: result.rid, ack: null });
      }
      if (
        cmd === "kota" ||
        cmd === "dekat" ||
        cmd === "jauh" ||
        cmd === "pass"
      ) {
        if (value !== 0 && value !== 1) {
          return badRequest(`Nilai ${cmd} harus 0 atau 1`);
        }
        const result = await publishLamp(cmd, value, auth);
        return NextResponse.json({ ok: true, rid: result.rid, ack: null });
      }
      if (cmd === "wifi") {        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < 0 ||
          value > 60
        ) {
          return badRequest("Nilai WiFi harus bilangan bulat 0–60");
        }
        const result = await publishWifi(value, auth);
        return NextResponse.json({ ok: true, rid: result.rid, ack: null });
      }
      return badRequest("Perintah tidak didukung");
    }

    if (type === "config") {
      const configRaw = (body as { config?: unknown }).config;
      if (!configRaw || typeof configRaw !== "object" || Array.isArray(configRaw)) {
        return badRequest("Objek config tidak valid");
      }
      const source = configRaw as Record<string, unknown>;
      const patch: Record<string, unknown> = {};
      let recognized = 0;

      for (const field of NUMERIC_FIELDS) {
        if (!(field.key in source)) continue;
        const value = source[field.key];
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < field.min ||
          value > field.max
        ) {
          return badRequest(
            `${field.label} harus bilangan bulat ${field.min}–${field.max}`,
          );
        }
        patch[field.key] = value;
        recognized += 1;
      }

      for (const field of BOOLEAN_FIELDS) {
        if (!(field.key in source)) continue;
        const value = source[field.key];
        if (typeof value !== "boolean") {
          return badRequest(`${field.label} harus boolean`);
        }
        patch[field.key] = value;
        recognized += 1;
      }

      if (recognized === 0) return badRequest("Tidak ada field config yang dikenal");

      const result = await publishConfig(patch, auth);
      if (!result.ack) {
        return NextResponse.json({
          ok: true,
          rid: result.rid,
          ack: null,
          warning: "Terkirim, tetapi perangkat belum mengonfirmasi (mungkin offline).",
        });
      }
      if (!result.ack.ok) {
        return NextResponse.json(
          {
            ok: false,
            rid: result.rid,
            ack: result.ack.raw ?? null,
            error: result.ack.error ?? "Perangkat menolak konfigurasi",
          },
          { status: 502 },
        );
      }

      return NextResponse.json({
        ok: true,
        rid: result.rid,
        ack: result.ack.raw ?? result.ack,
      });
    }

    return badRequest("Tipe permintaan tidak dikenal");
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal berkomunikasi dengan broker";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
