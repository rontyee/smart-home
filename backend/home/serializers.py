from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import CommandLog, Device, TemperatureReading


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = get_user_model()
        fields = ["id", "username", "first_name", "last_name"]


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=128, write_only=True, trim_whitespace=False)


class DeviceSerializer(serializers.ModelSerializer):
    """Register, rename and list devices.

    Device *state* (is_on, fan_speed, ac_temperature) is read-only here on
    purpose: state changes travel over MQTT (frontend -> command_handler).
    """

    kind_display = serializers.CharField(source="get_kind_display", read_only=True)
    is_online = serializers.BooleanField(read_only=True)

    class Meta:
        model = Device
        fields = [
            "id",
            "name",
            "kind",
            "kind_display",
            "room",
            "is_on",
            "fan_speed",
            "ac_temperature",
            "power_watts",
            "is_online",
            "last_seen",
            "created_at",
        ]
        read_only_fields = ["is_on", "fan_speed", "ac_temperature", "power_watts", "last_seen", "created_at"]

    def validate_name(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Name cannot be blank.")
        owner = self.context["request"].user
        clash = Device.objects.filter(owner=owner, name__iexact=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError("You already have a device with this name.")
        return value

    def validate_room(self, value: str) -> str:
        return value.strip() or "Living Room"

    def validate_kind(self, value: str) -> str:
        if self.instance is not None and value != self.instance.kind:
            raise serializers.ValidationError("A device's type cannot be changed. Register a new device instead.")
        return value


class TemperatureReadingSerializer(serializers.ModelSerializer):
    class Meta:
        model = TemperatureReading
        fields = ["id", "sensor_id", "room", "temperature", "humidity", "recorded_at"]


class CommandLogSerializer(serializers.ModelSerializer):
    device_name = serializers.CharField(source="device.name", read_only=True)

    class Meta:
        model = CommandLog
        fields = ["command_id", "device", "device_name", "params", "status", "message", "created_at"]
