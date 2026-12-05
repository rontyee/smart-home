import uuid
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Device(TimeStampedModel):
    """A registered light, fan or AC.

    The UUID primary key doubles as the device id in MQTT topics, e.g.
    `<prefix>/devices/<id>/command`. A UUID is hard to guess, which matters a
    little on a public broker.
    """

    class Kind(models.TextChoices):
        LIGHT = "light", "Light"
        FAN = "fan", "Fan"
        AC = "ac", "Air Conditioner"

    FAN_SPEED_RANGE = (1, 5)
    AC_TEMPERATURE_RANGE = (16, 30)

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="devices")
    name = models.CharField(max_length=60)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    room = models.CharField(max_length=60, default="Living Room")

    # Current state. Only the command_handler service changes these.
    is_on = models.BooleanField(default=False)
    fan_speed = models.PositiveSmallIntegerField(default=3)  # used by fans
    ac_temperature = models.PositiveSmallIntegerField(default=24)  # used by ACs, in °C

    # Telemetry. Only the heartbeat_listener service changes these.
    power_watts = models.FloatField(default=0)
    last_seen = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["kind", "name"]
        constraints = [
            models.UniqueConstraint(fields=["owner", "name"], name="unique_device_name_per_owner"),
            models.CheckConstraint(
                condition=models.Q(fan_speed__gte=1, fan_speed__lte=5),
                name="fan_speed_between_1_and_5",
            ),
            models.CheckConstraint(
                condition=models.Q(ac_temperature__gte=16, ac_temperature__lte=30),
                name="ac_temperature_between_16_and_30",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} · {self.name}"

    @property
    def is_online(self) -> bool:
        if self.last_seen is None:
            return False
        return timezone.now() - self.last_seen < timedelta(seconds=settings.DEVICE_OFFLINE_AFTER_SECONDS)

    def state(self) -> dict:
        """The state shape shared by heartbeats, acks and the REST API."""
        state: dict = {"is_on": self.is_on}
        if self.kind == self.Kind.FAN:
            state["fan_speed"] = self.fan_speed
        elif self.kind == self.Kind.AC:
            state["ac_temperature"] = self.ac_temperature
        return state


class TemperatureReading(models.Model):
    """One reading published by the (simulated) temperature sensor."""

    sensor_id = models.CharField(max_length=60)
    room = models.CharField(max_length=60)
    temperature = models.FloatField(help_text="°C")
    humidity = models.FloatField(help_text="% relative humidity")
    recorded_at = models.DateTimeField(help_text="Time the sensor took the reading")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-recorded_at"]
        indexes = [models.Index(fields=["-recorded_at"])]

    def __str__(self) -> str:
        return f"{self.room}: {self.temperature:.1f}°C at {self.recorded_at:%H:%M:%S}"


class CommandLog(models.Model):
    """Audit trail of every command the command_handler received."""

    class Status(models.TextChoices):
        SUCCESS = "success", "Success"
        FAILED = "failed", "Failed"

    command_id = models.CharField(max_length=64, unique=True)
    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="commands")
    params = models.JSONField(default=dict)
    status = models.CharField(max_length=10, choices=Status.choices)
    message = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["device", "-created_at"])]

    def __str__(self) -> str:
        return f"{self.command_id} → {self.device_id}: {self.status}"
