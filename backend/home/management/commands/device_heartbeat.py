"""
SERVICE 3 — Virtual devices (heartbeat).

Pretends to be every registered light, fan and AC. Every few seconds each
device publishes a heartbeat with its current state and power draw:

    topic:   <prefix>/devices/<device_id>/heartbeat
    payload: {"device_id": "...", "name": "Ceiling Fan", "kind": "fan",
              "room": "Living Room", "state": {"is_on": true, "fan_speed": 3},
              "power_watts": 45.2, "timestamp": "..."}

In this simulation the database stands in for each device's memory: the
command_handler service writes a new state there, and this service reads it
back and reports it. If a device stops sending heartbeats (stop this
service!), the dashboard shows it as offline.

Run:  python manage.py device_heartbeat
"""

import logging
import time

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import close_old_connections

from home.models import Device
from home.mqtt import create_client, device_topic, publish_json
from home.services import build_heartbeat

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Service 3: publish a heartbeat with the current state of every registered device."

    def add_arguments(self, parser):
        parser.add_argument("--interval", type=float, default=settings.HEARTBEAT_INTERVAL_SECONDS)

    def handle(self, *args, **options):
        interval: float = options["interval"]
        client = create_client("device-heartbeat")
        client.loop_start()
        logger.info("Publishing heartbeats every %ss", interval)

        try:
            while True:
                close_old_connections()
                devices = list(Device.objects.all())
                for device in devices:
                    publish_json(client, device_topic(device.id, "heartbeat"), build_heartbeat(device), qos=0)
                logger.info("heartbeat sent for %d device(s)", len(devices))
                time.sleep(interval)
        except KeyboardInterrupt:
            pass
        finally:
            client.loop_stop()
            client.disconnect()
