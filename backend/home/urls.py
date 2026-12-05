from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("devices", views.DeviceViewSet, basename="device")

urlpatterns = [
    path("auth/login/", views.login, name="login"),
    path("auth/logout/", views.logout, name="logout"),
    path("auth/me/", views.me, name="me"),
    path("config/mqtt/", views.mqtt_config, name="mqtt-config"),
    path("temperature/", views.temperature_history, name="temperature-history"),
    path("temperature/latest/", views.temperature_latest, name="temperature-latest"),
    path("commands/", views.command_history, name="command-history"),
    path("", include(router.urls)),
]
