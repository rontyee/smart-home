"""
SERVICE 2 — Temperature listener.

Subscribes to the sensor topic and saves every reading into the database
(TemperatureReading). The REST API then serves this history to the dashboard.

    subscribes: <prefix>/sensors/temperature

Run:  python manage.py temperature_listener
"""

import logging

from django.core.management.base import BaseCommand

from home.mqtt import create_client, temperature_topic
from home.services import InvalidMessage, record_temperature

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Service 2: save temperature readings from MQTT into the database."

    def handle(self, *args, **options):
        def on_reading(topic: str, payload) -> None:
            try:
                reading = record_temperature(payload)
            except InvalidMessage as exc:
                logger.warning("rejected reading: %s", exc)
                return
            logger.info("saved %s", reading)

        client = create_client("temperature-listener", [temperature_topic()], on_reading)
        try:
            client.loop_forever(retry_first_connection=True)
        except KeyboardInterrupt:
            client.disconnect()
