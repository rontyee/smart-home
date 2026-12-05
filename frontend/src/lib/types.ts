export type DeviceKind = "light" | "fan" | "ac";

export interface User {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
}

export interface Device {
  id: string;
  name: string;
  kind: DeviceKind;
  kind_display: string;
  room: string;
  is_on: boolean;
  fan_speed: number;
  ac_temperature: number;
  power_watts: number;
  is_online: boolean;
  last_seen: string | null;
  created_at: string;
}

/** The settings a command can change. Which ones apply depends on the kind. */
export interface DeviceParams {
  is_on?: boolean;
  fan_speed?: number;
  ac_temperature?: number;
}

export interface TemperatureReading {
  id: number;
  sensor_id: string;
  room: string;
  temperature: number;
  humidity: number;
  recorded_at: string;
}

export interface TemperatureSummary {
  latest: TemperatureReading | null;
  last_hour: { min: number | null; max: number | null; avg: number | null };
}

export interface MqttConfig {
  ws_url: string;
  topic_prefix: string;
  offline_after_seconds: number;
}

/** Published by the command_handler service on <prefix>/devices/<id>/ack */
export interface CommandAck {
  command_id: string;
  device_id: string;
  status: "success" | "failed";
  message: string;
  state: DeviceParams | null;
  timestamp: string;
}
