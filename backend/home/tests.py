from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .models import CommandLog, Device, TemperatureReading
from .services import InvalidMessage, apply_command, record_heartbeat, record_temperature


class CommandTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user("alice", password="pw-123456")
        self.fan = Device.objects.create(owner=self.user, name="Fan", kind=Device.Kind.FAN)

    def test_valid_command_updates_state_and_logs(self):
        result = apply_command(str(self.fan.id), {"command_id": "c1", "params": {"is_on": True, "fan_speed": 5}})
        self.assertEqual(result.status, "success")
        self.assertEqual(result.state, {"is_on": True, "fan_speed": 5})
        self.fan.refresh_from_db()
        self.assertTrue(self.fan.is_on)
        self.assertEqual(CommandLog.objects.get(command_id="c1").status, "success")

    def test_duplicate_command_is_not_applied_twice(self):
        apply_command(str(self.fan.id), {"command_id": "c1", "params": {"is_on": True}})
        self.fan.is_on = False
        self.fan.save()
        result = apply_command(str(self.fan.id), {"command_id": "c1", "params": {"is_on": True}})
        self.assertEqual(result.status, "success")
        self.fan.refresh_from_db()
        self.assertFalse(self.fan.is_on)
        self.assertEqual(CommandLog.objects.count(), 1)

    def test_out_of_range_value_fails(self):
        result = apply_command(str(self.fan.id), {"command_id": "c2", "params": {"fan_speed": 9}})
        self.assertEqual(result.status, "failed")
        self.assertIn("fan_speed", result.message)

    def test_setting_not_supported_by_kind_fails(self):
        result = apply_command(str(self.fan.id), {"command_id": "c3", "params": {"ac_temperature": 20}})
        self.assertEqual(result.status, "failed")

    def test_unknown_device_fails(self):
        result = apply_command("00000000-0000-0000-0000-000000000000", {"command_id": "c4", "params": {"is_on": True}})
        self.assertEqual(result.status, "failed")

    def test_missing_command_id_is_rejected(self):
        with self.assertRaises(InvalidMessage):
            apply_command(str(self.fan.id), {"params": {"is_on": True}})


class TelemetryTests(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_user("bob", password="pw-123456")
        self.light = Device.objects.create(owner=user, name="Lamp", kind=Device.Kind.LIGHT)

    def test_heartbeat_marks_device_online(self):
        self.assertFalse(self.light.is_online)
        self.assertTrue(record_heartbeat(str(self.light.id), {"power_watts": 9.1}))
        self.light.refresh_from_db()
        self.assertTrue(self.light.is_online)
        self.assertEqual(self.light.power_watts, 9.1)

    def test_heartbeat_from_unknown_device_is_ignored(self):
        self.assertFalse(record_heartbeat("not-a-uuid", {"power_watts": 1}))

    def test_temperature_reading_is_saved(self):
        record_temperature({"sensor_id": "t1", "room": "Lab", "temperature": 25.5, "humidity": 60, "timestamp": timezone.now().isoformat()})
        self.assertEqual(TemperatureReading.objects.get().temperature, 25.5)

    def test_bad_temperature_is_rejected(self):
        with self.assertRaises(InvalidMessage):
            record_temperature({"sensor_id": "t1", "temperature": "hot"})


class ApiTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user("carol", password="pw-123456")
        self.other = get_user_model().objects.create_user("dave", password="pw-123456")
        self.client = APIClient()

    def login(self):
        response = self.client.post("/api/auth/login/", {"username": "carol", "password": "pw-123456"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {response.data['token']}")

    def test_requires_login(self):
        self.assertEqual(self.client.get("/api/devices/").status_code, 401)

    def test_wrong_password(self):
        response = self.client.post("/api/auth/login/", {"username": "carol", "password": "nope"}, format="json")
        self.assertEqual(response.status_code, 400)

    def test_register_and_list_only_own_devices(self):
        Device.objects.create(owner=self.other, name="Not mine", kind=Device.Kind.AC)
        self.login()
        response = self.client.post("/api/devices/", {"name": "Desk Lamp", "kind": "light"}, format="json")
        self.assertEqual(response.status_code, 201)
        names = [d["name"] for d in self.client.get("/api/devices/").data]
        self.assertEqual(names, ["Desk Lamp"])

    def test_state_cannot_be_changed_over_rest(self):
        self.login()
        device = Device.objects.create(owner=self.user, name="Lamp", kind=Device.Kind.LIGHT)
        self.client.patch(f"/api/devices/{device.id}/", {"is_on": True}, format="json")
        device.refresh_from_db()
        self.assertFalse(device.is_on)

    def test_duplicate_name_rejected(self):
        self.login()
        self.client.post("/api/devices/", {"name": "Lamp", "kind": "light"}, format="json")
        response = self.client.post("/api/devices/", {"name": "lamp", "kind": "light"}, format="json")
        self.assertEqual(response.status_code, 400)

    def test_temperature_history_and_latest(self):
        now = timezone.now()
        for minutes_ago, value in [(90, 20.0), (10, 24.0), (1, 26.0)]:
            TemperatureReading.objects.create(
                sensor_id="t1", room="Lab", temperature=value, humidity=50, recorded_at=now - timedelta(minutes=minutes_ago)
            )
        self.login()
        history = self.client.get("/api/temperature/?minutes=30").data
        self.assertEqual([r["temperature"] for r in history], [24.0, 26.0])
        latest = self.client.get("/api/temperature/latest/").data
        self.assertEqual(latest["latest"]["temperature"], 26.0)
        self.assertEqual(latest["last_hour"], {"min": 24.0, "max": 26.0, "avg": 25.0})
