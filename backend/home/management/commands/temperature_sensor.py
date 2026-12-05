"""
SERVICE 1 — Temperature sensor simulator.

Pretends to be a physical temperature/humidity sensor in a room and publishes
a reading to MQTT every few seconds:

    topic:   <prefix>/sensors/temperature
    payload: {"sensor_id": "temp-sensor-1", "room": "Living Room",
              "temperature": 27.4, "humidity": 61.2, "timestamp": "..."}

To make the demo feel alive, the sensor also listens to device heartbeats:
when an AC in the same room is ON, the room cools towards the AC's set point;
when it is OFF, the room warms back up towards the ambient temperature.

Run:  python manage.py temperature_sensor
"""

import logging
import random
import time

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from home.mqtt import all_devices_topic, create_client, device_id_from_topic, publish_json, temperature_topic

logger = logging.getLogger(__name__)

# Forget an AC that has not sent a heartbeat for this long.
AC_STALE_AFTER_SECONDS = 30


class Command(BaseCommand):
    help = "Service 1: imitate a temperature sensor that publishes readings to MQTT."

    def add_arguments(self, parser):
        parser.add_argument("--sensor-id", default="temp-sensor-1")
        parser.add_argument("--room", default="Living Room")
        parser.add_argument("--interval", type=float, default=settings.SENSOR_INTERVAL_SECONDS)
        parser.add_argument(
            "--ambient", type=float, default=31.0, help="Temperature (°C) the room drifts to when no AC runs."
        )

    def handle(self, *args, **options):
        room: str = options["room"]
        interval: float = options["interval"]
        ambient: float = options["ambient"]

        # device_id -> (is_on, set point, time of last heartbeat)
        acs: dict[str, tuple[bool, float, float]] = {}

        def on_heartbeat(topic: str, payload) -> None:
            if not isinstance(payload, dict) or payload.get("kind") != "ac":
                return
            if str(payload.get("room", "")).lower() != room.lower():
                return
            state = payload.get("state") or {}
            acs[device_id_from_topic(topic)] = (
                bool(state.get("is_on")),
                float(state.get("ac_temperature", 24)),
                time.monotonic(),
            )

        client = create_client("temperature-sensor", [all_devices_topic("heartbeat")], on_heartbeat)
        client.loop_start()  # network traffic runs in a background thread

        temperature = ambient - 1.0
        humidity = 65.0
        logger.info("Sensor '%s' in '%s' publishing every %ss", options["sensor_id"], room, interval)

        try:
            while True:
                now = time.monotonic()
                running_set_points = [
                    set_point
                    for is_on, set_point, seen in list(acs.values())
                    if is_on and now - seen < AC_STALE_AFTER_SECONDS
                ]

                if running_set_points:  # AC on: cool down towards the coldest set point
                    temperature += (min(running_set_points) - temperature) * 0.12
                    humidity += (50.0 - humidity) * 0.05
                else:  # AC off: warm back up towards ambient
                    temperature += (ambient - temperature) * 0.04
                    humidity += (68.0 - humidity) * 0.03

                reading = {
                    "sensor_id": options["sensor_id"],
                    "room": room,
                    "temperature": round(temperature + random.gauss(0, 0.08), 2),
                    "humidity": round(min(100.0, max(0.0, humidity + random.gauss(0, 0.3))), 1),
                    "timestamp": timezone.localtime().isoformat(),
                }
                publish_json(client, temperature_topic(), reading)
                logger.info(
                    "published %.2f°C, %.1f%% (AC %s)",
                    reading["temperature"],
                    reading["humidity"],
                    "ON" if running_set_points else "off",
                )
                time.sleep(interval)
        except KeyboardInterrupt:
            pass
        finally:
            client.loop_stop()
            client.disconnect()
