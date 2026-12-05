# Smart Home Demo — Django + MQTT + Next.js

A classroom project that simulates a smart home: monitor a room's temperature and
control a **light**, a **fan** and an **AC** from a web dashboard.

```
                         ┌───────────────── public MQTT broker (broker.emqx.io) ─────────────────┐
                         │                                                                       │
 [1] temperature_sensor ─┼─► sensors/temperature ───────────────► [2] temperature_listener ──┐  │
                         │                                                                    │  │
 [3] device_heartbeat ───┼─► devices/<id>/heartbeat ────────────► [4] heartbeat_listener ────┤  │
                         │                                                                    ▼  │
 [5] Next.js browser ────┼─► devices/<id>/command ──────────────► [6] command_handler ──► SQLite │
          ▲              │                                                │                  │   │
          └──────────────┼──── devices/<id>/ack ◄─────────────────────────┘                  │   │
                         └───────────────────────────────────────────────────────────────────┼───┘
 Next.js ◄──── REST API (Django REST Framework, token auth) ◄────────────────────────────────┘
```

* **MQTT** carries live device traffic: sensor readings, heartbeats, commands and acks.
* **REST API** serves stored data to the frontend: login, device registration, temperature history.
* The browser speaks MQTT directly over secure WebSockets (`wss://`) to send commands and receive acks.

## What's inside

```
smart-home/
├── backend/                      Django project
│   ├── config/settings.py        settings (reads .env)
│   ├── home/
│   │   ├── models.py             Device, TemperatureReading, CommandLog
│   │   ├── services.py           business rules shared by API + MQTT services
│   │   ├── mqtt.py               topic names + paho-mqtt client helper
│   │   ├── views.py / urls.py    REST API
│   │   ├── tests.py              unit + API tests
│   │   └── management/commands/  ← the MQTT services
│   └── run_services.sh           start all MQTT services at once
└── frontend/                     Next.js (App Router) + Tailwind
    └── src/
        ├── app/login             login page
        ├── app/(app)/dashboard   monitoring + control
        ├── app/(app)/devices     register / remove devices
        ├── lib/api.ts            REST client
        └── lib/mqtt.tsx          browser MQTT client (send command, wait for ack)
```

### The services (project brief → code)

| # | Brief | Command | Subscribes | Publishes |
|---|-------|---------|-----------|-----------|
| 1 | Imitate a temperature sensor | `python manage.py temperature_sensor` | `devices/+/heartbeat` (to know if the AC is on) | `sensors/temperature` |
| 2 | Save temperature to the DB | `python manage.py temperature_listener` | `sensors/temperature` | – |
| 3 | Devices send heartbeat with state | `python manage.py device_heartbeat` | – | `devices/<id>/heartbeat` |
| 4 | Save heartbeats to the DB | `python manage.py heartbeat_listener` | `devices/+/heartbeat` | – |
| 5 | Frontend sends commands | browser (`src/lib/mqtt.tsx`) | `#` (everything, for the live log) | `devices/<id>/command` |
| 6 | Apply command and acknowledge | `python manage.py command_handler` | `devices/+/command` | `devices/<id>/ack` |

All topics start with your `MQTT_TOPIC_PREFIX`, for example `dma-smarthome/alice-7f3a/devices/<id>/ack`.

### Message formats

```jsonc
// sensors/temperature
{"sensor_id": "temp-sensor-1", "room": "Living Room", "temperature": 27.41, "humidity": 61.2, "timestamp": "2026-12-05T10:48:17+06:00"}

// devices/<id>/heartbeat
{"device_id": "…", "name": "Ceiling Fan", "kind": "fan", "room": "Living Room",
 "state": {"is_on": true, "fan_speed": 3}, "power_watts": 45.2, "timestamp": "…"}

// devices/<id>/command        (published by the browser)
{"command_id": "3f0c…", "params": {"is_on": true, "fan_speed": 4}}

// devices/<id>/ack            (published by command_handler)
{"command_id": "3f0c…", "device_id": "…", "status": "success", "message": "ok",
 "state": {"is_on": true, "fan_speed": 4}, "timestamp": "…"}
```

Allowed `params`: light → `is_on` · fan → `is_on`, `fan_speed` (1–5) · AC → `is_on`, `ac_temperature` (16–30).
The command handler rejects anything else with `"status": "failed"` and a message.

**Fun fact for class:** the sensor listens to AC heartbeats. Turn on an AC in the *Living Room*
and watch the temperature chart fall towards its set point; turn it off and the room warms up again.

## Run it

You need **Python 3.11+** and **Node.js 20+**. Nothing else: the MQTT broker is public.

### 1. Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # then edit MQTT_TOPIC_PREFIX!
python manage.py migrate
python manage.py seed_demo --with-devices   # user demo / demo1234 + a light, a fan and an AC
python manage.py runserver                  # http://localhost:8000
```

> ⚠️ **Set a unique `MQTT_TOPIC_PREFIX` in `.env`.** The public broker is shared with everyone on the
> internet. If two students use the same prefix, they will control each other's devices.

### 2. MQTT services (new terminal)

```bash
cd backend
source .venv/bin/activate
./run_services.sh                  # starts all 5 services, Ctrl+C stops them
```

For teaching, it is often clearer to run each service in its own terminal, e.g.
`python manage.py temperature_sensor`, so students can see each one's log and stop
one to observe the effect (stop `device_heartbeat` → devices go *Offline* after 15 s;
stop `command_handler` → the dashboard shows "No acknowledgement received").

### 3. Frontend (new terminal)

```bash
cd frontend
npm install
cp .env.example .env.local         # NEXT_PUBLIC_API_URL=http://localhost:8000/api
npm run dev                        # http://localhost:3000
```

Log in with **demo / demo1234**, register devices on **Devices**, and control them on **Dashboard**.
The *Live MQTT traffic* panel at the bottom shows every message as it flows.

### Tests

```bash
cd backend && python manage.py test home
cd frontend && npm run lint && npx tsc --noEmit
```

## REST API

All endpoints except login need the header `Authorization: Token <token>`.

| Method | URL | Description |
|--------|-----|-------------|
| POST | `/api/auth/login/` | `{username, password}` → `{token, user}` |
| POST | `/api/auth/logout/` | delete the token |
| GET | `/api/auth/me/` | current user |
| GET | `/api/config/mqtt/` | broker WebSocket URL + topic prefix for the browser |
| GET / POST | `/api/devices/` | list / register `{name, kind: light\|fan\|ac, room}` |
| GET / PATCH / DELETE | `/api/devices/<id>/` | one device (state is read-only here — change it over MQTT) |
| GET | `/api/temperature/?minutes=30` | readings from the last N minutes (oldest first) |
| GET | `/api/temperature/latest/` | latest reading + min/avg/max of the last hour |
| GET | `/api/commands/?device=<id>` | last 20 commands and their result |

Admin: `python manage.py createsuperuser`, then http://localhost:8000/admin/.

## Configuration (`backend/.env`)

| Variable | Default | Meaning |
|----------|---------|---------|
| `DJANGO_TIME_ZONE` | `Asia/Dhaka` | time zone for API responses, admin and MQTT timestamps (DB stays UTC) |
| `MQTT_HOST` / `MQTT_PORT` | `broker.emqx.io` / `1883` | broker for the Python services (TCP) |
| `MQTT_WS_URL` | `wss://broker.emqx.io:8084/mqtt` | broker for the browser (WebSockets) |
| `MQTT_TOPIC_PREFIX` | `dma-smarthome/demo` | **make it unique** |
| `SENSOR_INTERVAL_SECONDS` | `5` | how often the sensor publishes |
| `HEARTBEAT_INTERVAL_SECONDS` | `5` | how often devices publish heartbeats |
| `DEVICE_OFFLINE_AFTER_SECONDS` | `15` | no heartbeat for this long → offline |

Other public brokers work too, e.g. HiveMQ: `MQTT_HOST=broker.hivemq.com`, `MQTT_WS_URL=wss://broker.hivemq.com:8884/mqtt`.

## Design notes (good discussion points)

* **Why both REST and MQTT?** REST is request/response: good for "give me the history".
  MQTT is publish/subscribe: good for many small live messages between devices that come and go.
* **Why wait for the ack?** The UI only shows a new state after the device confirms it, so the
  screen never lies about what the device is doing. Each command has a unique `command_id` so the
  browser can match the right ack.
* **Idempotency:** MQTT QoS 1 may deliver a message twice. The command handler remembers
  `command_id`s and answers a repeat without applying it again.
* **Where does device state live?** In this simulation the database plays the role of each
  device's memory: `command_handler` writes the new state, `device_heartbeat` reads it and reports it.

## This is a demo — not production

* The public broker has **no authentication**: anyone who knows your topic prefix can read your
  messages and send commands. Real systems use a private broker with usernames/passwords or
  client certificates, TLS, and per-device topic permissions (ACLs).
* The login token is stored in `localStorage` to keep the code simple. Production apps usually
  keep it in an httpOnly cookie.
* SQLite is fine for one classroom machine; use PostgreSQL for anything bigger.
* `DJANGO_DEBUG=true` and the dev secret key are for local use only.
