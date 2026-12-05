"""
SERVICE 4 — Heartbeat listener.

Subscribes to every device's heartbeat and updates the database: `last_seen`
(which decides online/offline on the dashboard) and the live `power_watts`.

    subscribes: <prefix>/devices/+/heartbeat     (+ matches any device id)

Run:  python manage.py heartbeat_listener
"""

import logging

from django.core.management.base import BaseCommand

from home.mqtt import all_devices_topic, create_client, device_id_from_topic
from home.services import InvalidMessage, record_heartbeat

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Service 4: update device last_seen and power from MQTT heartbeats."

    def handle(self, *args, **options):
        def on_heartbeat(topic: str, payload) -> None:
            device_id = device_id_from_topic(topic)
            try:
                known = record_heartbeat(device_id, payload)
            except InvalidMessage as exc:
                logger.warning("rejected heartbeat from %s: %s", device_id, exc)
                return
            if known:
                logger.info("heartbeat from %s (%s)", payload.get("name", device_id), payload.get("state"))
            else:
                logger.warning("heartbeat from unregistered device %s ignored", device_id)

        client = create_client("heartbeat-listener", [all_devices_topic("heartbeat")], on_heartbeat)
        try:
            client.loop_forever(retry_first_connection=True)
        except KeyboardInterrupt:
            client.disconnect()
