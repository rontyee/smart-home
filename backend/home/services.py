"""
Business logic shared by the REST API and the MQTT services.

Keeping it here (instead of inside views or MQTT callbacks) means every
service applies the same rules, and each rule can be tested on its own.
"""

import logging
import random
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone as dt_timezone

from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from .models import CommandLog, Device, TemperatureReading

logger = logging.getLogger(__name__)


class InvalidMessage(ValueError):
    """Raised when an MQTT payload is missing fields or has bad values."""


# --- Commands -------------------------------------------------------------------

# Which settings each kind of device understands.
ALLOWED_PARAMS: dict[str, set[str]] = {
    Device.Kind.LIGHT: {"is_on"},
    Device.Kind.FAN: {"is_on", "fan_speed"},
    Device.Kind.AC: {"is_on", "ac_temperature"},
}


def _int_in_range(name: str, value, low: int, high: int) -> int:
    # bool is a subclass of int in Python, so reject it explicitly.
    if isinstance(value, bool) or not isinstance(value, int):
        raise InvalidMessage(f"{name} must be a whole number")
    if not low <= value <= high:
        raise InvalidMessage(f"{name} must be between {low} and {high}")
    return value


def clean_command_params(kind: str, params) -> dict:
    """Validate the `params` of a command for a device of the given kind."""
    if not isinstance(params, dict) or not params:
        raise InvalidMessage("params must be a non-empty object")

    unknown = set(params) - ALLOWED_PARAMS[kind]
    if unknown:
        raise InvalidMessage(f"unsupported setting(s) for a {kind}: {', '.join(sorted(unknown))}")

    cleaned: dict = {}
    if "is_on" in params:
        if not isinstance(params["is_on"], bool):
            raise InvalidMessage("is_on must be true or false")
        cleaned["is_on"] = params["is_on"]
    if "fan_speed" in params:
        cleaned["fan_speed"] = _int_in_range("fan_speed", params["fan_speed"], *Device.FAN_SPEED_RANGE)
    if "ac_temperature" in params:
        cleaned["ac_temperature"] = _int_in_range(
            "ac_temperature", params["ac_temperature"], *Device.AC_TEMPERATURE_RANGE
        )
    return cleaned


@dataclass
class CommandResult:
    command_id: str
    device_id: str
    status: str
    message: str
    state: dict | None

    def as_ack(self) -> dict:
        return {
            "command_id": self.command_id,
            "device_id": self.device_id,
            "status": self.status,
            "message": self.message,
            "state": self.state,
            "timestamp": timezone.localtime().isoformat(),
        }


def apply_command(device_id: str, payload) -> CommandResult:
    """Apply a command received over MQTT and return what to acknowledge.

    Expected payload: {"command_id": "<unique id>", "params": {"is_on": true}}
    """
    if not isinstance(payload, dict):
        raise InvalidMessage("payload must be a JSON object")
    command_id = str(payload.get("command_id") or "").strip()
    if not command_id or len(command_id) > 64:
        raise InvalidMessage("command_id is required (max 64 characters)")

    def failed(message: str, state: dict | None = None) -> CommandResult:
        return CommandResult(command_id, device_id, CommandLog.Status.FAILED, message, state)

    try:
        uuid.UUID(device_id)
    except ValueError:
        return failed("unknown device")

    # MQTT QoS 1 can deliver the same message twice. Answer a repeat with the
    # original outcome instead of applying it again (idempotency).
    previous = CommandLog.objects.filter(command_id=command_id).select_related("device").first()
    if previous is not None:
        return CommandResult(command_id, device_id, previous.status, previous.message, previous.device.state())

    with transaction.atomic():
        device = Device.objects.select_for_update().filter(pk=device_id).first()
        if device is None:
            return failed("unknown device")

        try:
            changes = clean_command_params(device.kind, payload.get("params"))
        except InvalidMessage as exc:
            CommandLog.objects.create(
                command_id=command_id,
                device=device,
                params=payload.get("params") if isinstance(payload.get("params"), dict) else {},
                status=CommandLog.Status.FAILED,
                message=str(exc),
            )
            return failed(str(exc), device.state())

        for field, value in changes.items():
            setattr(device, field, value)
        device.save(update_fields=[*changes.keys(), "updated_at"])

        CommandLog.objects.create(
            command_id=command_id,
            device=device,
            params=changes,
            status=CommandLog.Status.SUCCESS,
            message="ok",
        )

    return CommandResult(command_id, device_id, CommandLog.Status.SUCCESS, "ok", device.state())


# --- Heartbeats -----------------------------------------------------------------


def estimate_power_watts(device: Device) -> float:
    """Rough, made-up power draw so the heartbeat has some live telemetry."""
    if not device.is_on:
        return 0.5  # standby
    if device.kind == Device.Kind.LIGHT:
        base = 9.0
    elif device.kind == Device.Kind.FAN:
        base = 15.0 + device.fan_speed * 10.0
    else:  # AC: a colder set point makes the compressor work harder
        base = 600.0 + (30 - device.ac_temperature) * 60.0
    return round(base * random.uniform(0.97, 1.03), 1)


def build_heartbeat(device: Device) -> dict:
    return {
        "device_id": str(device.id),
        "name": device.name,
        "kind": device.kind,
        "room": device.room,
        "state": device.state(),
        "power_watts": estimate_power_watts(device),
        "timestamp": timezone.localtime().isoformat(),
    }


def record_heartbeat(device_id: str, payload) -> bool:
    """Mark the device as seen. Returns False if the device is not registered."""
    if not isinstance(payload, dict):
        raise InvalidMessage("payload must be a JSON object")
    try:
        uuid.UUID(device_id)
    except ValueError:
        return False

    power = payload.get("power_watts", 0)
    if isinstance(power, bool) or not isinstance(power, (int, float)) or power < 0:
        raise InvalidMessage("power_watts must be a non-negative number")

    # Use the server clock for last_seen so a device with a wrong clock still
    # shows up as online.
    updated = Device.objects.filter(pk=device_id).update(last_seen=timezone.now(), power_watts=float(power))
    return updated == 1


# --- Temperature ----------------------------------------------------------------


def _parse_timestamp(value) -> datetime:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return datetime.fromtimestamp(value, tz=dt_timezone.utc)
    if isinstance(value, str):
        parsed = parse_datetime(value)
        if parsed is not None:
            return parsed if timezone.is_aware(parsed) else timezone.make_aware(parsed, dt_timezone.utc)
    raise InvalidMessage("timestamp must be an ISO 8601 string or a Unix time")


def _number_in_range(name: str, value, low: float, high: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InvalidMessage(f"{name} must be a number")
    if not low <= value <= high:
        raise InvalidMessage(f"{name} must be between {low} and {high}")
    return float(value)


def record_temperature(payload) -> TemperatureReading:
    """Store one sensor reading.

    Expected payload:
    {"sensor_id": "temp-1", "room": "Living Room", "temperature": 27.4,
     "humidity": 61.0, "timestamp": "2026-01-01T10:00:00+00:00"}
    """
    if not isinstance(payload, dict):
        raise InvalidMessage("payload must be a JSON object")

    sensor_id = str(payload.get("sensor_id") or "").strip()[:60]
    if not sensor_id:
        raise InvalidMessage("sensor_id is required")

    return TemperatureReading.objects.create(
        sensor_id=sensor_id,
        room=str(payload.get("room") or "Unknown").strip()[:60],
        temperature=_number_in_range("temperature", payload.get("temperature"), -40, 85),
        humidity=_number_in_range("humidity", payload.get("humidity", 0), 0, 100),
        recorded_at=_parse_timestamp(payload.get("timestamp", timezone.now().timestamp())),
    )
