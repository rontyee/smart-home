"""
SERVICE 6 — Command handler (step 5 is the frontend, which sends the commands).

Receives control commands that the frontend publishes over MQTT, applies them
to the device, and publishes an acknowledgement. The frontend waits for the
ack (matched by command_id) before it shows the new state.

    subscribes: <prefix>/devices/+/command
        {"command_id": "c-123", "params": {"is_on": true, "fan_speed": 4}}

    publishes:  <prefix>/devices/<device_id>/ack
        {"command_id": "c-123", "device_id": "...", "status": "success",
         "message": "ok", "state": {"is_on": true, "fan_speed": 4}, "timestamp": "..."}

Allowed params:  light -> is_on
                 fan   -> is_on, fan_speed (1-5)
                 ac    -> is_on, ac_temperature (16-30)

Run:  python manage.py command_handler
"""

import logging

from django.core.management.base import BaseCommand

from home.mqtt import all_devices_topic, create_client, device_id_from_topic, device_topic, publish_json
from home.services import InvalidMessage, apply_command

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Service 6: apply device commands from MQTT and publish acknowledgements."

    def handle(self, *args, **options):
        client = None

        def on_command(topic: str, payload) -> None:
            device_id = device_id_from_topic(topic)
            try:
                result = apply_command(device_id, payload)
            except InvalidMessage as exc:
                # Without a command_id nobody could match the ack, so just log it.
                logger.warning("rejected command for %s: %s", device_id, exc)
                return

            publish_json(client, device_topic(device_id, "ack"), result.as_ack())
            logger.info(
                "command %s for %s -> %s (%s) state=%s",
                result.command_id,
                device_id,
                result.status,
                result.message,
                result.state,
            )

        client = create_client("command-handler", [all_devices_topic("command")], on_command)
        try:
            client.loop_forever(retry_first_connection=True)
        except KeyboardInterrupt:
            client.disconnect()
