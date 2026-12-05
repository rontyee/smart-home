"""
Small helpers around paho-mqtt so every service connects the same way.

Topic map (PREFIX comes from MQTT_TOPIC_PREFIX in settings):

    PREFIX/sensors/temperature        sensor   -> temperature_listener
    PREFIX/devices/<id>/heartbeat     devices  -> heartbeat_listener (+ sensor)
    PREFIX/devices/<id>/command       frontend -> command_handler
    PREFIX/devices/<id>/ack           command_handler -> frontend
"""

import json
import logging
import uuid
from collections.abc import Callable, Iterable

import paho.mqtt.client as mqtt
from django.conf import settings
from django.db import close_old_connections

logger = logging.getLogger(__name__)

MessageHandler = Callable[[str, object], None]


def topic(*parts: str) -> str:
    return "/".join([settings.MQTT_TOPIC_PREFIX, *parts])


def temperature_topic() -> str:
    return topic("sensors", "temperature")


def device_topic(device_id: str, channel: str) -> str:
    """channel is one of: heartbeat, command, ack."""
    return topic("devices", str(device_id), channel)


def all_devices_topic(channel: str) -> str:
    # `+` is the MQTT single-level wildcard: it matches any device id.
    return topic("devices", "+", channel)


def device_id_from_topic(full_topic: str) -> str:
    # PREFIX/devices/<id>/<channel>  ->  <id>
    return full_topic.split("/")[-2]


def create_client(
    service_name: str,
    subscriptions: Iterable[str] = (),
    on_message: MessageHandler | None = None,
) -> mqtt.Client:
    """Create a client that (re)subscribes on every connect.

    `on_message(topic, payload)` receives the payload already decoded from JSON.
    Call `client.loop_forever()` or `client.loop_start()` afterwards.
    """
    subscriptions = list(subscriptions)
    # A unique client id: two clients with the same id kick each other off the broker.
    client = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"{settings.MQTT_TOPIC_PREFIX.replace('/', '-')}-{service_name}-{uuid.uuid4().hex[:6]}",
    )
    client.reconnect_delay_set(min_delay=1, max_delay=30)

    def handle_connect(client, userdata, flags, reason_code, properties):
        if reason_code.is_failure:
            logger.error("[%s] connection refused: %s", service_name, reason_code)
            return
        logger.info("[%s] connected to %s:%s", service_name, settings.MQTT_HOST, settings.MQTT_PORT)
        for sub in subscriptions:
            client.subscribe(sub, qos=1)
            logger.info("[%s] subscribed to %s", service_name, sub)

    def handle_disconnect(client, userdata, flags, reason_code, properties):
        if reason_code != 0:
            logger.warning("[%s] disconnected (%s), reconnecting...", service_name, reason_code)

    def handle_message(client, userdata, message: mqtt.MQTTMessage):
        try:
            payload = json.loads(message.payload.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            logger.warning("[%s] ignored non-JSON message on %s", service_name, message.topic)
            return
        # Long-running processes must drop stale DB connections themselves;
        # Django normally does this at the end of each HTTP request.
        close_old_connections()
        try:
            on_message(message.topic, payload)
        except Exception:  # keep the service alive whatever one message contains
            logger.exception("[%s] failed to handle message on %s", service_name, message.topic)

    client.on_connect = handle_connect
    client.on_disconnect = handle_disconnect
    if on_message is not None:
        client.on_message = handle_message

    client.connect_async(settings.MQTT_HOST, settings.MQTT_PORT, keepalive=30)
    return client


def publish_json(client: mqtt.Client, full_topic: str, payload: dict, qos: int = 1) -> None:
    client.publish(full_topic, json.dumps(payload), qos=qos)
