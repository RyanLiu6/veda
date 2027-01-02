# Configuration

Reference configuration files for the HA setup. Only the files listed below
are synced automatically; snippets and examples are maintained manually.

| File | Sync | Purpose |
|---|---|---|
| `helpers.yaml` | automatic | `input_boolean` helpers, the `light` group for combined Living & Dining Lights, and vacation light `group` definitions used by automations. Merge into `/config/configuration.yaml`. |
| `templates.yaml` | automatic | Complete `template: !include` target: vacation schedule, room averages, occupancy/audio logic, Tesla distance sensors, power/energy aggregation, Thread mesh summary, AQI/CO2, and water leak aggregate sensor. |
| `scenes.yaml` | automatic | Complete `scene: !include` target: Bedtime and Leaving Home scenes. |
| `mqtt.yaml` | automatic | TeslaMate MQTT sensors. |
| `scripts.yaml` | automatic | `thermostat_step` script. |
| `snippets.yaml` | manual | Supporting `default_config`, frontend theme includes, includes, command_line, HomeKit, shell_command, and rest_command snippets. Merge, do not overwrite. |
| `secrets.example.yaml` | manual | Required secret placeholders. Copy to `/config/secrets.yaml`; never commit the populated file. |
| `tapo_cameras.example.json` | manual | Shape of `/config/scripts/tapo_cameras.json`: `timezone` plus camera entries naming `ip`, `user_secret`, and `pass_secret` keys from `secrets.yaml`. |
| `tapo_cameras.json` | not committed | Private runtime inventory; mode `0600`; replace example addresses and secret keys. |

## Template and helper notes

- Home/approach coordinates are sanitized to `zone.home` in this repo; live HA
  keeps the actual driveway/approach pin. Restore the pin after importing
  `templates.yaml`, and do not copy the sanitized template back over HA.
  `tools/sync-from-ha.py` sanitizes the live pin to `zone.home` on sync.
- Water leak support uses all `binary_sensor` entities with
  `attributes.device_class == "moisture"`, not hard-coded entity IDs.
- Vacation schedule role lights resolve through `group.vacation_*` with
  fallbacks; keep the group names if you edit the schedule.
- The Dining Room and Living Room occupancy automations target the
  `light.living_dining_lights` light group (Dining Room Lights + Living Room
  Lights) as one entity and share the single
  `input_boolean.living_dining_lights_manual_off` latch. Individual lights remain
  directly controllable; the combined group is hidden from dashboards and
  Keyframe Lights so it does not duplicate them.
- The ESPHome garage light is `light.garage_light`; its friendly name is
   pinned to `Garage Light` with `homeassistant.customize` (the device name
   would otherwise repeat as `Garage Door Opener Garage Light`).
- Light wrappers are UI **Switch as X** helpers
  (`light.office_lights`, `light.gaming_room_lights`,
  `light.dining_room_buffet_lights`,
  `light.dining_room_island_lights`) over the existing switches. The
  original switches remain for plug/energy reporting and are hidden from
  light discovery. Keyframe Lights has one schedule group for
  `light.dining_room_buffet_lights`: on 07:00–sunrise (morning on
  clamped to 07:01 minimum) and sunset–00:00. The combined Living & Dining
  group is hidden from Keyframe Lights to avoid duplicates. The local Keyframe
  Lights patch at `patches/keyframe-lights-hidden-entities.patch` keeps
  registry-hidden lights out of its panel.
- `tapo_cameras.json` keys map to entries in `secrets.yaml`; credentials are
  read from there and never placed on the command line. `timezone` is an IANA
  timezone name; the runtime falls back to `TAPO_CAMERA_TZ` or `UTC`.

## Merge order

1. Add `configuration/snippets.yaml` keys and `configuration/helpers.yaml`
   (`input_boolean`, `group`, and `light`) to `/config/configuration.yaml`.
2. Copy `templates.yaml`, `scenes.yaml`, `mqtt.yaml`, and `scripts.yaml` as include targets.
3. Copy `scripts/*.py` to `/config/scripts/`.
4. Create `/config/secrets.yaml` from `secrets.example.yaml` and create
   `/config/scripts/tapo_cameras.json` from the example.
5. Run Home Assistant **Developer Tools → YAML → Check configuration**.
