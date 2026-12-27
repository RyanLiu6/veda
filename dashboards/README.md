# Dashboards

YAML snapshots of the home dashboards, intended for **storage-mode**
dashboards. Import/restore into `.storage/lovelace.dashboard_*` or use them as
reference layouts. `resources.yaml` lists the resource URLs the layouts expect.

| File | Dashboard title / URL | Views |
|---|---|---|
| `home.yaml` | Home `/dashboard-home` | `overview`, `rooms`, `home-3d`, `climate`, `modes`, and room subviews (`room-living-u`, `room-office`, `room-master-bedroom`, `room-gaming-room`, `room-living-g`, `room-entrance`, `room-guest-washroom`, `room-garage`, `room-guest-bedroom-g`, `room-master-washroom`, `room-kitchen`, `room-guest-washroom-l`, `room-hobby-room`, `room-guest-bedroom-u`) |
| `security.yaml` | Security `/dashboard-security` | `map` (Map + Tesla), `camera` (Cameras), `alarm` (Alarm, floor-grouped leak/contact sensors, locks, automations) |
| `energy.yaml` | Energy `/dashboard-energy` | `energy` (usage history), `batteries` (floor-grouped batteries + smart plugs) |
| `system-monitoring.yaml` | System `/system-monitoring` | `mesh` (Thread Mesh), `non-thread-devices` (floor/type/protocol groups), `havm` (HAVM System Monitoring) |
| `vacuum.yaml` | Vacuum `/vacuum` | `first-floor`, `second-floor` (Er Qiao) |

## Layout and responsive notes

- Views use the HomeKit-inspired card family (`homekit-room`,
  `homekit-board`, rooms, cameras, alarm, markdown, and history cards) and
  Catppuccin Mocha design tokens. Grids are tuned for 14" laptops, 27"
  monitors, and 6–7" phones.
- Room pages use `custom:homekit-room-card`, which discovers entities by area
  automatically. The same card is embedded in the Homeslice 3D room popups;
  the room index uses `custom:homekit-rooms-card`.
- Floor-grouped dashboard sections follow the room order on the Rooms tab:
  `Upper` then `Ground`. The Home Overview splits lights and security into
  floor sections; Batteries & Plugs splits batteries and smart plugs by floor;
  Security Alarm splits water-leak and contact sensors by floor; Climate & Air
  splits both `MYSA` and `A/C` into floor sections. A `floor_id` filter in a
  `homekit-board-card` section drives the filter-based groups.
- `non-thread-devices` orders floors as on the Rooms tab (`Upper`, then
  `Ground`), then groups by device type, and sorts Matter over Wi-Fi before
  Wi-Fi within each type.
- Origami Weather supplies the animated weather card on Overview and Climate &
  Air; Origami Vacuum supplies the vacuum scene cards; Outlined Weather and
  Outlined Energy provide the AQI and energy charts.
- The Security Map view uses conditional desktop/mobile map cards with
  `auto_fit` and aspect ratios; person tiles and personal `device_tracker`
  entities are stripped by the Veda sanitizer while preserving the Tesla map
  card and Tesla battery/status tiles.
- The Home `home-3d` tab uses `custom:homeslice-card` with `house: home`; the
  house geometry lives on the HA host, not in this repo.
- `overview` links to the Security Alarm tab; room subviews link back to the
  Rooms tab.

## Required custom cards and integrations

See `cards/README.md` and `resources.yaml` for custom cards. External
integrations referenced by the dashboards include Homeslice, Tasshack Dreame
Vacuum, UI-X/theme resources, and the Alarmo panel. The retained WebRTC
resource entry is registered by the WebRTC Camera component even though no
dashboard card references it directly.

## Sanitization

The sync removes `person.*` and `device_tracker.*` entries, cards, badges, and
map entities. It keeps generic signed-in user badges only if they are not
person entities. The Security `map` view is intentionally retained; older
versions dropped the entire view. Coordinates, addresses, and personal names
are not committed.
