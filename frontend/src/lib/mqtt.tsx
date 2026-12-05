"use client";

/**
 * MQTT in the browser.
 *
 * Browsers cannot open raw TCP sockets, so mqtt.js talks to the broker over
 * secure WebSockets (wss://). The broker URL and topic prefix come from the
 * Django API (/api/config/mqtt/), so they are configured in one place.
 *
 * Control flow for a command:
 *   1. sendCommand() publishes  <prefix>/devices/<id>/command  {command_id, params}
 *   2. the command_handler service applies it and publishes  <prefix>/devices/<id>/ack
 *   3. we match the ack by command_id and resolve the promise -> UI updates
 */

import mqtt, { type MqttClient } from "mqtt";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { useAuth } from "./auth";
import type { CommandAck, DeviceParams, MqttConfig } from "./types";

export type MqttStatus = "connecting" | "connected" | "reconnecting" | "offline";

export interface MqttLogEntry {
  id: number;
  direction: "in" | "out";
  topic: string; // without the prefix, e.g. devices/<id>/ack
  payload: string;
  at: Date;
}

interface MqttContextValue {
  status: MqttStatus;
  config: MqttConfig | null;
  log: MqttLogEntry[];
  sendCommand: (deviceId: string, params: DeviceParams) => Promise<CommandAck>;
}

const ACK_TIMEOUT_MS = 8000;
const MAX_LOG_ENTRIES = 40;

const MqttContext = createContext<MqttContextValue | null>(null);

interface PendingCommand {
  resolve: (ack: CommandAck) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export function MqttProvider({ children }: { children: React.ReactNode }) {
  const { status: authStatus } = useAuth();
  const [status, setStatus] = useState<MqttStatus>("connecting");
  const [config, setConfig] = useState<MqttConfig | null>(null);
  const [log, setLog] = useState<MqttLogEntry[]>([]);

  const clientRef = useRef<MqttClient | null>(null);
  const pendingRef = useRef(new Map<string, PendingCommand>());
  const logIdRef = useRef(0);

  const addLog = useCallback((direction: "in" | "out", topic: string, payload: string) => {
    const entry: MqttLogEntry = { id: ++logIdRef.current, direction, topic, payload, at: new Date() };
    setLog((current) => [entry, ...current].slice(0, MAX_LOG_ENTRIES));
  }, []);

  // 1. Once logged in, ask the backend where the broker is.
  useEffect(() => {
    if (authStatus !== "authenticated") return;
    api<MqttConfig>("/config/mqtt/")
      .then(setConfig)
      .catch(() => setStatus("offline"));
  }, [authStatus]);

  // 2. Connect and listen to everything under our prefix (for the live log).
  //    Disconnects again on logout.
  useEffect(() => {
    if (!config || authStatus !== "authenticated") return;
    const prefix = config.topic_prefix;
    const pending = pendingRef.current;

    const client = mqtt.connect(config.ws_url, {
      clientId: `web-${Math.random().toString(16).slice(2, 10)}`,
      clean: true,
      reconnectPeriod: 2000,
      connectTimeout: 10_000,
    });
    clientRef.current = client;

    client.on("connect", () => {
      setStatus("connected");
      client.subscribe(`${prefix}/#`, { qos: 1 });
    });
    client.on("reconnect", () => setStatus("reconnecting"));
    client.on("offline", () => setStatus("offline"));

    client.on("message", (topic, buffer) => {
      const text = buffer.toString();
      const shortTopic = topic.slice(prefix.length + 1);

      let message: unknown = null;
      try {
        message = JSON.parse(text);
      } catch {
        /* not JSON — still show it in the log */
      }

      // Our own commands echo back because we subscribe to `#`; they are
      // already in the log as "out", so skip the duplicate.
      if (topic.endsWith("/command") && pending.has((message as { command_id?: string })?.command_id ?? "")) {
        return;
      }
      addLog("in", shortTopic, text);

      if (topic.endsWith("/ack") && message && typeof message === "object") {
        const ack = message as CommandAck;
        const waiting = pending.get(ack.command_id);
        if (waiting) {
          clearTimeout(waiting.timer);
          pending.delete(ack.command_id);
          waiting.resolve(ack);
        }
      }
    });

    return () => {
      pending.forEach(({ reject, timer }) => {
        clearTimeout(timer);
        reject(new Error("Disconnected"));
      });
      pending.clear();
      client.end(true);
      clientRef.current = null;
    };
  }, [config, authStatus, addLog]);

  const sendCommand = useCallback(
    (deviceId: string, params: DeviceParams) =>
      new Promise<CommandAck>((resolve, reject) => {
        const client = clientRef.current;
        if (!client || !client.connected || !config) {
          reject(new Error("Not connected to the MQTT broker"));
          return;
        }
        const commandId = crypto.randomUUID();
        const topic = `${config.topic_prefix}/devices/${deviceId}/command`;
        const payload = JSON.stringify({ command_id: commandId, params });

        const timer = setTimeout(() => {
          pendingRef.current.delete(commandId);
          reject(new Error("No acknowledgement received. Is the command_handler service running?"));
        }, ACK_TIMEOUT_MS);
        pendingRef.current.set(commandId, { resolve, reject, timer });

        client.publish(topic, payload, { qos: 1 });
        addLog("out", topic.slice(config.topic_prefix.length + 1), payload);
      }),
    [config, addLog],
  );

  const value = useMemo(() => ({ status, config, log, sendCommand }), [status, config, log, sendCommand]);
  return <MqttContext.Provider value={value}>{children}</MqttContext.Provider>;
}

export function useMqtt() {
  const context = useContext(MqttContext);
  if (!context) throw new Error("useMqtt must be used inside <MqttProvider>");
  return context;
}
