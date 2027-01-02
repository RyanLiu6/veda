# Scripts

Runtime helper scripts copied to `/config/scripts/`.

| Script | Purpose | External inputs |
|---|---|---|
| `alarmo_sensors.py` | Reads Alarmo's storage and emits enabled sensor entity IDs/types as JSON for the `command_line` sensor `sensor.alarmo_configured_sensors`. | `/config/.storage/alarmo.storage` (read-only). |
| `sync_tapo_time.py` | ONVIF `SetSystemDateAndTime` sync for Tapo cameras; fixes clock drift while keeping the camera's local timezone/DST. | `/config/secrets.yaml`, `/config/scripts/tapo_cameras.json`, network cameras. |
| `thread_mesh.py` | Reads the OpenThread border router topology and Matter Server cache, maps nodes to Matter identities, and adds registered HA Thread devices missing from the live topology as offline nodes for `sensor.thread_mesh_topology`. Keeps the last complete topology in `/config/.storage/thread_mesh_last_good.json` so incomplete/partial scans do not replace a good mesh snapshot. | `/config/.storage/core.*`, Matter Server WebSocket, OpenThread border router HTTP API, `/config/.storage/thread_mesh_last_good.json`. |
| `display_labels.py` | Builds the short display-label map used by Veda cards: strips floor/area prefixes from device/entity names without changing real HA names. Cards opt in only in room-specific contexts. Writes `/config/www/community/shared/display_labels.json`; re-run after adding rooms or devices. | `/config/.storage/core.*_registry`; output under `/config/www/community/shared/`. |

## Display labels

Run inside the Home Assistant container after changing areas, floors, or device names:

```bash
ssh ha 'docker exec homeassistant python3 /config/scripts/display_labels.py'
```

The card-facing mapping lives at `/local/community/shared/display_labels.json`
and is loaded by the shared `display-labels.js` module imported by the Veda
cards. The script never edits Home Assistant registries or entity names. Use
`--check` to verify the served JSON is up to date.

## Tapo camera inventory

`sync_tapo_time.py` no longer embeds camera IPs, credential keys, or a
timezone. Create `/config/scripts/tapo_cameras.json` from
`configuration/tapo_cameras.example.json`:

```json
{
  "timezone": "UTC",
  "cameras": [
    {"ip": "192.0.2.10", "user_secret": "camera_1_user", "pass_secret": "camera_1_pass"}
  ]
}
```

- `user_secret` / `pass_secret` are keys in `/config/secrets.yaml`.
- `timezone` is an IANA timezone name. The script falls back to
  `TAPO_CAMERA_TZ`, then `UTC`.
- Store the inventory with mode `0600`; never commit the populated file.
- The script reports missing/invalid inventory clearly and exits non-zero on
  camera sync failures.

`alarmo_sensors.py` is read-only and safe to run on demand; Home Assistant's
`command_line` sensor runs it every 30 seconds.
