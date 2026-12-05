#!/usr/bin/env bash
# Start the 5 MQTT services together, each line prefixed with its name.
# Press Ctrl+C to stop them all.
#
# For class you can instead open one terminal per service and run, e.g.:
#   python manage.py temperature_sensor
#
# Run it as ./run_services.sh, NOT `source ./run_services.sh`. Sourcing runs it
# inside your terminal's own shell, where Ctrl+C, `exit` and `kill` would act on
# that shell instead of on the services. (No need to activate the venv first:
# the script uses .venv/bin/python directly.)

# `return` only works when the file is sourced, so this detects sourcing in
# both bash and zsh and stops before anything touches your shell.
if (return 0 2>/dev/null); then
  echo "Please run this script directly:  ./run_services.sh   (not 'source')" >&2
  return 1
fi

set -euo pipefail
cd "$(dirname "$0")"

PYTHON="${PYTHON:-.venv/bin/python}"
SERVICES=(temperature_sensor temperature_listener device_heartbeat heartbeat_listener command_handler)

cleanup() {
  # Remove the traps first so this runs only once, and ignore TERM in this
  # script: `kill 0` signals the whole process group, including the script
  # itself, which would otherwise call cleanup again in an endless loop.
  trap - INT EXIT
  trap '' TERM
  echo
  echo "Stopping services..."
  kill -TERM 0 2>/dev/null
  wait 2>/dev/null
  echo "All services stopped."
  exit 0
}
trap cleanup INT TERM EXIT

for service in "${SERVICES[@]}"; do
  # -u: unbuffered output, so log lines show up immediately
  "$PYTHON" -u manage.py "$service" 2>&1 | sed -u "s/^/[$service] /" &
done

wait
