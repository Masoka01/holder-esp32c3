export type LogKind = "ok" | "warn" | "bad" | "info";

export interface LogEvent {
  id: string;
  ts: number;
  kind: LogKind;
  text: string;
}

export interface Toast {
  id: string;
  kind: LogKind;
  text: string;
}
