/** Topik MQTT, satu sumber kebenaran. Device id dari env, default "esp32". */

export function getDeviceId(): string {
  const raw = process.env.DEVICE_ID?.trim();
  return raw && raw.length > 0 ? raw : "esp32";
}

export interface Topics {
  base: string;
  state: string;
  config: string;
  status: string;
  configSet: string;
  ack: string;
  cmd: string;
}

export function topicsFor(deviceId: string): Topics {
  const base = `ninja/${deviceId}`;
  return {
    base,
    state: `${base}/state`,
    config: `${base}/config`,
    status: `${base}/status`,
    configSet: `${base}/config/set`,
    ack: `${base}/ack`,
    cmd: `${base}/cmd`,
  };
}
