import mqtt, { type MqttClient } from "mqtt";
import { randomUUID } from "node:crypto";
import type { DeviceConfig } from "./device";
import { getDeviceId, topicsFor } from "./topics";

export interface AckResult {
  ok: boolean;
  config?: DeviceConfig;
  error?: string;
  raw?: unknown;
}

export interface WriteAuth {
  username: string;
  password: string;
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Env ${name} belum diset`);
  return value;
}

/** Buka koneksi MQTT baru (sekali pakai, tidak ada client persisten). */
function connectWrite(auth: WriteAuth): Promise<MqttClient> {
  const host = requireEnv("MQTT_HOST");
  const port = requireEnv("MQTT_PORT");

  const url = `mqtts://${host}:${port}`;

  return new Promise((resolve, reject) => {
    let settled = false;
    const client = mqtt.connect(url, {
      username: auth.username,
      password: auth.password,
      clientId: `dash-srv-${randomUUID().slice(0, 8)}`,
      clean: true,
      reconnectPeriod: 0,
      connectTimeout: 5000,
      protocolVersion: 4,
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      client.end(true);
      reject(new Error("Koneksi ke broker melewati batas waktu"));
    }, 6000);

    const cleanup = () => {
      clearTimeout(timer);
      client.removeListener("connect", onConnect);
      client.removeListener("error", onError);
    };

    const onConnect = () => {
      if (settled) return;
      settled = true;
      cleanup();
      // Jangan biarkan error pasca-koneksi menjadi unhandled.
      client.on("error", () => {});
      resolve(client);
    };

    const onError = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      client.end(true);
      reject(error);
    };

    client.once("connect", onConnect);
    client.once("error", onError);
  });
}

function subscribe(client: MqttClient, topic: string): Promise<void> {
  return new Promise((resolve, reject) => {
    client.subscribe(topic, { qos: 1 }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function publish(
  client: MqttClient,
  topic: string,
  payload: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    client.publish(topic, payload, { qos: 1 }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

/** Tunggu ack dengan rid yang cocok, maksimal timeoutMs. */
function waitForAck(
  client: MqttClient,
  topic: string,
  rid: string,
  timeoutMs: number,
): Promise<AckResult> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Tidak ada ack dari perangkat"));
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      client.removeListener("message", onMessage);
    };

    const onMessage = (incoming: string, payload: Buffer) => {
      if (incoming !== topic) return;
      let data: unknown;
      try {
        data = JSON.parse(payload.toString());
      } catch {
        return;
      }
      if (!data || typeof data !== "object") return;
      const ack = data as Record<string, unknown>;
      // Firmware lama memotong rid (24 char); terima prefix yang cukup panjang.
      const ackRid = typeof ack.rid === "string" ? ack.rid : "";
      const ridMatches = ackRid === rid || (ackRid.length >= 16 && rid.startsWith(ackRid));
      if (!ridMatches) return;

      cleanup();
      resolve({
        ok: ack.ok === true,
        config:
          ack.config && typeof ack.config === "object"
            ? (ack.config as DeviceConfig)
            : undefined,
        error: typeof ack.error === "string" ? ack.error : undefined,
        raw: ack,
      });
    };

    client.on("message", onMessage);
  });
}

export interface PublishConfigResult {
  rid: string;
  /** null = perintah terkirim tapi perangkat tidak mengonfirmasi dalam batas waktu. */
  ack: AckResult | null;
}

/**
 * Kirim config/set parsial + rid, tunggu ack perangkat.
 * ESP32 bisa lambat meng-ack (TLS + loop tombol), jadi beri 6 detik.
 * Kalau tetap tidak ada ack, jangan dianggap gagal: perintah sudah dikirim
 * (perangkat mungkin offline / ack hilang), hasilkan ack=null.
 */
export async function publishConfig(
  patch: Record<string, unknown>,
  auth: WriteAuth,
): Promise<PublishConfigResult> {
  const topics = topicsFor(getDeviceId());
  const client = await connectWrite(auth);

  try {
    await subscribe(client, topics.ack);
    const rid = randomUUID();
    const payload = JSON.stringify({ v: 1, ...patch, rid });
    // Pasang listener ack sebelum publish agar tidak ada balapan.
    const ackPromise = waitForAck(client, topics.ack, rid, 6000);
    try {
      await publish(client, topics.configSet, payload);
      const ack = await ackPromise;
      return { rid, ack };
    } catch (error) {
      // Cegah unhandled rejection bila publish gagal lebih dulu.
      ackPromise.catch(() => {});
      if (error instanceof Error && error.message === "Tidak ada ack dari perangkat") {
        return { rid, ack: null };
      }
      throw error;
    }
  } finally {
    client.end(true);
  }
}

export interface PublishCmdResult {
  rid: string;
  ack: null;
}

/** Kirim perintah mode. Payload tetap persis {cmd:"mode",value}. */
export async function publishMode(
  value: 0 | 1 | 2,
  auth: WriteAuth,
): Promise<PublishCmdResult> {
  const topics = topicsFor(getDeviceId());
  const client = await connectWrite(auth);

  try {
    const rid = randomUUID();
    await publish(
      client,
      topics.cmd,
      JSON.stringify({ cmd: "mode", value }),
    );
    return { rid, ack: null };
  } finally {
    client.end(true);
  }
}

/** Kirim perintah lampu Vixion (kota/dekat/jauh, 1 = tekan/nyala). */
export async function publishLamp(
  cmd: "kota" | "dekat" | "jauh" | "pass",
  value: 0 | 1,
  auth: WriteAuth,
): Promise<PublishCmdResult> {
  const topics = topicsFor(getDeviceId());
  const client = await connectWrite(auth);

  try {
    const rid = randomUUID();
    await publish(client, topics.cmd, JSON.stringify({ cmd, value }));
    return { rid, ack: null };
  } finally {
    client.end(true);
  }
}

/** Kirim perintah WiFi. `value` = detik perpanjangan, 0 = matikan radio. */
export async function publishWifi(
  value: number,
  auth: WriteAuth,
): Promise<PublishCmdResult> {
  const topics = topicsFor(getDeviceId());
  const client = await connectWrite(auth);

  try {
    const rid = randomUUID();
    await publish(
      client,
      topics.cmd,
      JSON.stringify({ cmd: "wifi", value }),
    );
    return { rid, ack: null };
  } finally {
    client.end(true);
  }
}
