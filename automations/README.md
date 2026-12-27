# Automations

`automations.yaml` is a complete `!include` target for Home Assistant. It is
sanitized on sync: phone notify targets become `notify.mobile_app_phone_1/2/3`,
personal names are replaced, IANA timezones are removed, and driveway gate
coordinates become `0.0` placeholders.

## Groups of behavior

- **Lighting / occupancy**
  - Gaming Room and Living Room occupancy lights use LWR02 radar, Fregata
    person/audio, and manual-off latches (`input_boolean.*_light_manual_off`).
  - A manual off while occupied stays off until the room clears; automation
    resets the latch on clear.
  - Living Room combined occupancy uses a 2-minute `delay_off`.
  - GRILLPLATS always-on guard restarts its plug.
- **Buttons / adaptive lighting**
  - Master-bedroom dual button: Button 1 single press turns the Govee LED
    strip on at 100% warm orange-white for everyday light; double press sets
    25% amber-orange for bedtime browsing. Button 2 turns off every light and
    sets the occupancy manual-off latches.
  - Office dual button: Button 1 turns on the IKEA lamp and MS01 light;
    Button 2 turns both off. Office Lamp follows a 2200–5200 K adaptive color
    temperature curve while it is on.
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
  - Auto-open arms after >300m from home for 1 minute, then opens only after
    crossing the approach gate line in either direction within 20m of the
    approach pin. The gate latitude is `0.0` in Veda; replace it with your
    line latitude.
  - Auto-close uses safety-beam clearance (1s trigger + 1s verify delay),
    equipment/distance checks, obstruction recheck, retry, and verification.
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
