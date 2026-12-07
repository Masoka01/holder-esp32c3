"use client";

import { useEffect, useRef, useState } from "react";
import type { MqttClient } from "mqtt";
import {
  isOnlineStatus,
  parseDeviceConfig,
  parseDeviceState,
  type DeviceConfig,
  type DeviceState,
} from "./device";
import type { LogKind } from "./log";

export interface MqttInfo {
  url: string;
  user: string;
  pass: string;
  topics: {
    state: string;
    config: string;
    status: string;
  };
}

export type ConnStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "error";

export interface DeviceSnapshot {
  conn: ConnStatus;
  state: DeviceState | null;
  config: DeviceConfig | null;
  statusText: "online" | "offline" | null;
  online: boolean | null;
  lastSeen: number | null;
  error: string | null;
}

const INITIAL: DeviceSnapshot = {
  conn: "idle",
  state: null,
  config: null,
  statusText: null,
  online: null,
  lastSeen: null,
  error: null,
};

/**
 * Sambungkan browser ke broker via WSS memakai kredensial read-only.
 * Menangani pesan retained, reconnect, dan membedakan broker putus
 * dari perangkat offline.
 */
export function useMqttDevice(
  info: MqttInfo | null,
  onEvent: (kind: LogKind, text: string) => void,
): DeviceSnapshot {
  const [snapshot, setSnapshot] = useState<DeviceSnapshot>(INITIAL);
  const eventRef = useRef(onEvent);

  useEffect(() => {
    eventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!info) {
      setSnapshot(INITIAL);
      return;
    }

    let cancelled = false;
    let client: MqttClient | null = null;
    let hasConnected = false;
    let previousStatus: "online" | "offline" | null = null;

    const emit = (kind: LogKind, text: string) => {
      if (!cancelled) eventRef.current(kind, text);
    };

    setSnapshot({ ...INITIAL, conn: "connecting" });

    const start = async () => {
      let mqttLib: typeof import("mqtt").default;
      try {
        mqttLib = (await import("mqtt")).default;
      } catch {
        if (!cancelled) {
          setSnapshot((prev) => ({
            ...prev,
            conn: "error",
            error: "Gagal memuat pustaka MQTT di browser",
          }));
        }
        return;
      }
      if (cancelled) return;

      const connection = mqttLib.connect(info.url, {
        username: info.user,
        password: info.pass,
        clientId: `dash-${Math.random().toString(16).slice(2, 10)}`,
        clean: true,
        reconnectPeriod: 4000,
        connectTimeout: 8000,
        keepalive: 30,
        protocolVersion: 4,
      });
      client = connection;

      connection.on("connect", () => {
        if (cancelled) return;
        const reconnected = hasConnected;
        hasConnected = true;
        setSnapshot((prev) => ({
          ...prev,
          conn: "connected",
          error: null,
        }));
        emit("ok", reconnected ? "Broker tersambung kembali" : "Broker tersambung");
        connection.subscribe(
          [info.topics.state, info.topics.config, info.topics.status],
          { qos: 1 },
          (error) => {
            if (error) emit("bad", `Gagal berlangganan: ${error.message}`);
          },
        );
      });

      connection.on("reconnect", () => {
        if (!cancelled) {
          setSnapshot((prev) => ({ ...prev, conn: "reconnecting" }));
        }
      });

      connection.on("close", () => {
        if (!cancelled) {
          setSnapshot((prev) =>
            prev.conn === "connected" || prev.conn === "connecting"
              ? { ...prev, conn: "disconnected" }
              : prev,
          );
        }
      });

      connection.on("offline", () => {
        if (!cancelled) {
          setSnapshot((prev) => ({ ...prev, conn: "disconnected" }));
        }
      });

      connection.on("error", (error) => {
        if (!cancelled) {
          setSnapshot((prev) => ({
            ...prev,
            conn: "error",
            error: error.message,
          }));
          emit("bad", `Error broker: ${error.message}`);
        }
      });

      connection.on("message", (topic, payload) => {
        if (cancelled) return;
        const text = payload.toString();

        if (topic === info.topics.status) {
          const online = isOnlineStatus(text);
          if (online === null) return;
          const nextStatus = online ? "online" : "offline";
          setSnapshot((prev) => ({
            ...prev,
            statusText: nextStatus,
            online,
            lastSeen: online ? Date.now() : prev.lastSeen,
          }));
          if (previousStatus !== nextStatus) {
            previousStatus = nextStatus;
            emit(online ? "ok" : "warn", online ? "Perangkat online" : "Perangkat offline");
          }
          return;
        }

        if (topic === info.topics.state) {
          try {
            const parsed = parseDeviceState(JSON.parse(text));
            if (parsed) {
              setSnapshot((prev) => ({
                ...prev,
                state: parsed,
                lastSeen: Date.now(),
              }));
            }
          } catch {
            emit("bad", "Payload state bukan JSON valid");
          }
          return;
        }

        if (topic === info.topics.config) {
          try {
            const parsed = parseDeviceConfig(JSON.parse(text));
            if (parsed) {
              setSnapshot((prev) => ({ ...prev, config: parsed }));
            }
          } catch {
            emit("bad", "Payload config bukan JSON valid");
          }
        }
      });
    };

    void start();

    return () => {
      cancelled = true;
      client?.removeAllListeners();
      client?.end(true);
      client = null;
    };
  }, [info]);

  return snapshot;
}
