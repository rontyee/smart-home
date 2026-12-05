"""
Create a demo login (and optionally a few sample devices).

Run:  python manage.py seed_demo
      python manage.py seed_demo --with-devices
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from home.models import Device


class Command(BaseCommand):
    help = "Create the demo user (default demo / demo1234) and optionally sample devices."

    def add_arguments(self, parser):
        parser.add_argument("--username", default="demo")
        parser.add_argument("--password", default="demo1234")
        parser.add_argument("--with-devices", action="store_true", help="Also register a light, a fan and an AC.")

    def handle(self, *args, **options):
        User = get_user_model()
        user, created = User.objects.get_or_create(
            username=options["username"], defaults={"first_name": options["username"].title()}
        )
        if created:
            user.set_password(options["password"])
            user.save()
            self.stdout.write(self.style.SUCCESS(f"Created user {user.username} / {options['password']}"))
        else:
            self.stdout.write(f"User {user.username} already exists (password unchanged)")

        if options["with_devices"]:
            samples = [
                ("Ceiling Light", Device.Kind.LIGHT),
                ("Ceiling Fan", Device.Kind.FAN),
                ("Split AC", Device.Kind.AC),
            ]
            for name, kind in samples:
                _, made = Device.objects.get_or_create(owner=user, name=name, defaults={"kind": kind})
                self.stdout.write(f"{'Registered' if made else 'Already registered'}: {name}")
