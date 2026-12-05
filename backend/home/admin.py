from django.contrib import admin

from .models import CommandLog, Device, TemperatureReading


@admin.register(Device)
class DeviceAdmin(admin.ModelAdmin):
    list_display = ["name", "kind", "room", "owner", "is_on", "fan_speed", "ac_temperature", "power_watts", "last_seen"]
    list_filter = ["kind", "room", "is_on"]
    search_fields = ["name", "owner__username"]


@admin.register(TemperatureReading)
class TemperatureReadingAdmin(admin.ModelAdmin):
    list_display = ["recorded_at", "room", "sensor_id", "temperature", "humidity"]
    list_filter = ["room", "sensor_id"]
    date_hierarchy = "recorded_at"


@admin.register(CommandLog)
class CommandLogAdmin(admin.ModelAdmin):
    list_display = ["created_at", "device", "command_id", "params", "status", "message"]
    list_filter = ["status"]
    list_select_related = ["device"]
