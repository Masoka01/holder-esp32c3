import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  cookieOptions,
  safeCompare,
  signSession,
  verifySession,
} from "@/lib/auth";
import { getDeviceId, topicsFor } from "@/lib/topics";

export const runtime = "nodejs";

function isHttps(request: NextRequest): boolean {
  return (
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https"
  );
}
export const dynamic = "force-dynamic";

function requiredEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : null;
}

export async function POST(request: NextRequest) {
  const password = requiredEnv("DASH_PASSWORD");
  const secret = requiredEnv("DASH_SECRET");
  if (!password || !secret) {
    return NextResponse.json(
      { ok: false, error: "Konfigurasi server belum lengkap" },
      { status: 500 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Permintaan tidak valid" },
      { status: 400 },
    );
  }

  const candidate =
    body && typeof body === "object" && "password" in body
      ? (body as { password?: unknown }).password
      : undefined;

  if (typeof candidate !== "string" || candidate.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Kata sandi wajib diisi" },
      { status: 400 },
    );
  }

  if (!safeCompare(candidate, password)) {
    // Jeda kecil untuk memperlambat percobaan brute force.
    await new Promise((resolve) => setTimeout(resolve, 250));
    return NextResponse.json(
      { ok: false, error: "Kata sandi salah" },
      { status: 401 },
    );
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, signSession(), {
    ...cookieOptions(isHttps(request)),
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}

export async function GET(request: NextRequest) {
  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  if (!verifySession(cookie)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const host = requiredEnv("MQTT_HOST");
  const port = requiredEnv("MQTT_PORT");
  const url = requiredEnv("MQTT_WSS_URL");
  const user = requiredEnv("MQTT_READ_USER");
  const pass = requiredEnv("MQTT_READ_PASS");
  if (!host || !port || !url || !user || !pass) {
    return NextResponse.json(
      { ok: false, error: "Konfigurasi MQTT server belum lengkap" },
      { status: 500 },
    );
  }

  const topics = topicsFor(getDeviceId());

  return NextResponse.json({
    ok: true,
    mqtt: {
      url,
      user,
      pass,
      topics: {
        state: topics.state,
        config: topics.config,
        status: topics.status,
      },
    },
  });
}

export async function DELETE(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", {
    ...cookieOptions(isHttps(request)),
    maxAge: 0,
  });
  return response;
}
