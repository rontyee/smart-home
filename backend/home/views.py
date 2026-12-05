from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate
from django.db.models import Avg, Max, Min
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from .models import CommandLog, Device, TemperatureReading
from .serializers import (
    CommandLogSerializer,
    DeviceSerializer,
    LoginSerializer,
    TemperatureReadingSerializer,
    UserSerializer,
)

# --- Auth -----------------------------------------------------------------------


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes([AnonRateThrottle])
def login(request: Request) -> Response:
    """POST {username, password} -> {token, user}. Send the token as
    `Authorization: Token <token>` on every other request."""
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = authenticate(request, **serializer.validated_data)
    if user is None:
        return Response({"detail": "Invalid username or password."}, status=status.HTTP_400_BAD_REQUEST)
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "user": UserSerializer(user).data})


@api_view(["POST"])
def logout(request: Request) -> Response:
    Token.objects.filter(user=request.user).delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET"])
def me(request: Request) -> Response:
    return Response(UserSerializer(request.user).data)


# --- MQTT config ----------------------------------------------------------------


@api_view(["GET"])
def mqtt_config(request: Request) -> Response:
    """Tells the browser where the broker is and which topic prefix to use,
    so the prefix is configured in exactly one place (the backend .env)."""
    return Response(
        {
            "ws_url": settings.MQTT_WS_URL,
            "topic_prefix": settings.MQTT_TOPIC_PREFIX,
            "offline_after_seconds": settings.DEVICE_OFFLINE_AFTER_SECONDS,
        }
    )


# --- Devices --------------------------------------------------------------------


class DeviceViewSet(viewsets.ModelViewSet):
    """
    GET    /api/devices/        list my devices
    POST   /api/devices/        register {name, kind: light|fan|ac, room}
    GET    /api/devices/<id>/   one device
    PATCH  /api/devices/<id>/   rename / move room
    DELETE /api/devices/<id>/   remove
    """

    serializer_class = DeviceSerializer

    def get_queryset(self):
        # Always filter by owner here: users must never see each other's devices.
        return Device.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


# --- Temperature ----------------------------------------------------------------

MAX_HISTORY_MINUTES = 24 * 60
MAX_HISTORY_POINTS = 720


@api_view(["GET"])
def temperature_history(request: Request) -> Response:
    """GET ?minutes=30 -> readings from the last N minutes, oldest first."""
    try:
        minutes = int(request.query_params.get("minutes", 30))
    except ValueError:
        return Response({"detail": "minutes must be a number."}, status=status.HTTP_400_BAD_REQUEST)
    minutes = max(1, min(minutes, MAX_HISTORY_MINUTES))

    since = timezone.now() - timedelta(minutes=minutes)
    newest_first = TemperatureReading.objects.filter(recorded_at__gte=since).order_by("-recorded_at")
    readings = list(newest_first[:MAX_HISTORY_POINTS])
    readings.reverse()
    return Response(TemperatureReadingSerializer(readings, many=True).data)


@api_view(["GET"])
def temperature_latest(request: Request) -> Response:
    """Latest reading plus min / max / average over the last hour."""
    latest = TemperatureReading.objects.order_by("-recorded_at").first()
    stats = TemperatureReading.objects.filter(recorded_at__gte=timezone.now() - timedelta(hours=1)).aggregate(
        min=Min("temperature"), max=Max("temperature"), avg=Avg("temperature")
    )
    return Response(
        {
            "latest": TemperatureReadingSerializer(latest).data if latest else None,
            "last_hour": {key: round(value, 1) if value is not None else None for key, value in stats.items()},
        }
    )


# --- Command history -------------------------------------------------------------


@api_view(["GET"])
def command_history(request: Request) -> Response:
    """GET ?device=<id> -> the 20 most recent commands for my devices."""
    commands = CommandLog.objects.filter(device__owner=request.user).select_related("device")
    device_id = request.query_params.get("device")
    if device_id:
        commands = commands.filter(device_id=device_id)
    return Response(CommandLogSerializer(commands[:20], many=True).data)
