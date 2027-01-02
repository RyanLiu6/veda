# Automations

`automations.yaml` is a complete `!include` target for Home Assistant. It is
sanitized on sync: phone notify targets become `notify.mobile_app_phone_1/2/3`,
personal names are replaced, IANA timezones are removed, and driveway gate
coordinates become `0.0` placeholders.

## Groups of behavior

- **Frontend theme**
  - `Frontend — Glass Theme (Day/Night)` sets `Glass Day` from sunrise to
    sunset and `Glass Night` otherwise, keeping Glass Cards, custom cards, and
    native HA surfaces on one theme. Catppuccin Latte/Mocha remain installed as
    preview alternatives.
- **Lighting / occupancy**
  - Dining Room and Living Room occupancy automations use the
    `light.living_dining_lights` light group (Dining Room Lights + Living Room
    Lights as one entity) for on/off: occupancy or motion in either area turns
    both on, clearing both areas turns both off, and the individual lights
    remain directly controllable outside these automations.
  - Dining Room uses the moved LWR02 (Dining Room Occupancy Sensor) at <120 lx
    with a 60s clear; Living Room uses its LWR02 + Fregata combined occupancy
    at <250 lx with a 2-minute `delay_off`.
  - A manual off while either area is occupied stays off until both clear;
    automation resets `input_boolean.living_dining_lights_manual_off` on clear.
  - The old Office adaptive-lighting automation is removed; Keyframe Lights
    stays installed for light discovery/control with a Buffet Lights schedule
    only (07:00–sunrise and sunset–00:00).
  - GRILLPLATS always-on guard restarts the garage mini freezer plug.
- **Buttons / lighting**
  - Master-bedroom dual button: Button 1 single press turns the Master Bedroom
    Ceiling Lights on at 100% rich orange for everyday light; double press sets
    1% dark purple for bedtime browsing. Button 2 runs the Bedtime scene and
    sets the shared occupancy manual-off latch when either living/dining area
    is occupied.
  - Office dual button: Button 1 turns on the IKEA Office Lamp and Office
    Lights; Button 2 turns both off.
- **Vacation mode**
  - Sun-relative schedule for vacation lights uses `group.vacation_lights`
    and role groups (`group.vacation_*`) instead of hard-coded light lists.
  - Cleanup and nightly safety-off target the light group via template
    expansion.
- **Water leak safety**
  - `binary_sensor.water_leak_active` watches all moisture device-class
    sensors dynamically (no hard-coded sensor list).
  - Alerts immediately on leak start, checks at HA startup, reminds every 15
    minutes while active, and clears after all sensors are dry for 1 minute.
  - Notifications include sensor name/area and send to all configured phones.
- **Garage + Tesla**
  - Auto-open arms after >300m from home for 1 minute, then opens after
    crossing the approach gate line in either direction within 20m of the
    approach pin, or when the approach-distance sensor drops below 20m as a
    fallback. Veda keeps `0.0` gate-latitude and `zone.home` pins; live HA uses
    the private coordinates.
  - Tesla departure auto-close uses safety-beam clearance (1s trigger + 1s
    verify delay), equipment/distance checks, obstruction recheck, retry, and
    verification.
  - Idle auto-close closes the door after 2 minutes open with no garage motion
    for 1 minute, checking the safety beam before closing.
  - Distance fallbacks are 20m and 70m; arrival cooldown prevents closing on
    arrival.
- **Cameras**
  - Both Living Room cameras record, snapshot, and keep review alerts and
    detections enabled continuously.
  - Tapo clock sync runs the external ONVIF script at startup and on a
    schedule; camera secrets and inventory live in `/config/scripts/`.
- **Alarm / safety / maintenance**
  - Alarmo lock control, Discord logging, auto-disarm at 7:00 AM, air-quality
    high-CO2 reminder, daily low-battery digest, front-doorbell dummy reset and
    notification.
  - Secrets use `!secret alarm_auto_disarm_pin` and
    `!secret discord_webhook_url`.

## Placeholders to replace after import

- `notify.mobile_app_phone_1/2/3` → your notify services.
- `event.master_bedroom_button_1/2` and `event.office_button_1/2` → your button
  event entities.
- Gate latitude `0.0` in Tesla arrival triggers → your gate-line latitude.
- `scripts/tapo_cameras.json` → your camera inventory (see
  `configuration/tapo_cameras.example.json`).

## Safety invariants

Never weaken: alarm disarmed check before auto-open, anti-arrival cooldown,
obstruction beam checks, close retry/verification, water leak all-sensor
coverage, or manual-off latches. Run Home Assistant **Check configuration**
after merging.
