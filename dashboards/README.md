# Dashboards

YAML snapshots of the home dashboards, intended for **storage-mode**
dashboards. Import/restore into `.storage/lovelace.dashboard_*` or use them as
reference layouts. `resources.yaml` lists the resource URLs the layouts expect.

| File | Dashboard title / URL | Views |
|---|---|---|
| `home.yaml` | Home `/dashboard-home` | `overview`, `rooms`, `home-3d`, `climate`, `modes`, and room subviews (`room-living-u`, `room-office`, `room-master-bedroom`, `room-gaming-room`, `room-living-g`, `room-entrance`, `room-guest-washroom`, `room-garage`, `room-guest-bedroom-g`, `room-master-washroom`, `room-kitchen-dining`, `room-guest-washroom-l`, `room-hobby-room`, `room-guest-bedroom-u`) |
| `security.yaml` | Security `/dashboard-security` | `overview` (Security Overview), `camera` (Cameras), `map` (Map + Tesla) |
| `energy.yaml` | Energy `/dashboard-energy` | `energy` (usage history), `batteries` (floor/room-grouped batteries + smart plugs) |
| `system-monitoring.yaml` | System `/system-monitoring` | `mesh` (Thread Mesh), `non-thread-devices` (floor/room device panels), `havm` (HAVM System Monitoring), `ecoflow` (EcoFlow River 3 Plus) |
| `vacuum.yaml` | Vacuum `/vacuum` | `first-floor`, `second-floor` (Er Qiao) |
| `activity.yaml` | Activity `/dashboard-activity` | `overview` (room activity timeline + numeric history) |
| `alarm.yaml` | Alarm `/alarm` (sidebar after System) | `control` (Alarmo control, modes, sensors, settings), `e1001` (800x480 Seeed reTerminal E1001 e-paper display) |

## Layout and responsive notes

- Glass Cards remains installed through the `glass_cards_loader` resource for
  future view migration. Existing dashboards are untouched.
- Views use the HomeKit-inspired card family (`homekit-room`,
  `homekit-board`, rooms, cameras, alarm, markdown, and history cards) rebuilt
  with translucent Glass Cards-inspired materials. Cards follow the active HA
  theme (`Glass Day` / `Glass Night` by default, with Catppuccin Latte/Mocha
  also available). The room index shows each room's weighted average
  temperature and humidity instead of active-device counts. Desk/nightstand/
  shelf sensors (IKEA ALPSTUGA/TIMMERFLOTE, MikroTik CLAIRÉ) are weighted 2x,
  head-height Mysa/LWR02 sensors 1x, and high-mounted A/C readings are used
  only when no better sensor is available; rooms without sensors show
  `No sensor`.
  Full-page custom cards use frameless outer shells so
  their inner panels blend into the wallpaper instead of drawing a second
  section border. Grids are tuned for 14" laptops, 27" monitors, and 6–7"
  phones; custom cards use container queries and compact tile widths so narrow
  dashboard columns reflow without horizontal scrolling, and phone-width
  views use two-column device/room grids.
- Room pages use `custom:homekit-room-card`, which discovers entities by area
  automatically. The same card is embedded in the Homeslice 3D room popups;
  the room index uses `custom:homekit-rooms-card`. Floor-room panels pack in
  the defined Ground-then-Upper room order with a shared responsive tile width,
  so the same room groups stay together on laptop and monitor widths instead
  of leaving ragged gaps; phone widths use two-column panels.
- Floor-grouped dashboard sections follow the room order on the Rooms tab:
  `Ground` then `Upper`, with rooms in the defined order. The Home Overview
  splits lights into floor sections
  grouped by room and shows a compact Security section; Security Alarm embeds
  the Security Overview card, which groups contacts, water leaks, locks, and
  covers by floor and room with clickable status/type filters; Climate & Air
  splits both `MYSA` and `A/C` into floor sections. A `floor_id` filter in a
  `homekit-board-card` section drives the filter-based groups.
- The Security Overview, Batteries & Plugs, Non-Thread Devices, and Activity
  overviews share the full-width frameless glass surface and compact chip
  styling. Security Overview, Batteries & Plugs, and Non-Thread Devices use
  the matching top bar, clickable status/type legends, and frosted floor/room
  panels with device tiles; Activity uses the same surface for its room/range
  controls and timeline/history panels. Batteries & Plugs uses
  `custom:batteries-overview-card` to discover battery sensors and `*plug*`
  switches plus the configured GRILLPLATS plugs, grouped by floor and room.
- The Home `lights` view has been removed; lights live in the Home `overview`
  section with the same Ground-then-Upper order and room-grouped tile sizes.
  No Keyframe Lights cards are embedded on the Home dashboard; the Keyframe
  panel remains available for configuration.
- Display labels are shortened only inside room-specific contexts (room
  panels, area-grouped board sections, room cards, and the Activity room view);
  generic lists and headers keep full Home Assistant names.
- Filterable overview tiles (Security Overview, Batteries & Plugs, and
  Non-Thread Devices) keep fixed tile sizes when status/type/protocol filters
  are applied.
- `non-thread-devices` groups devices into frosted room panels ordered as on
  the Rooms tab (`Ground`, then `Upper`), with custom glass tiles showing the
  device icon, two-line name, state/temperature, and a protocol dot. Wrapped
  light plugs appear once as lights; virtual Keyframe Lights group helpers are
  skipped.
- `mesh` uses the same sections-view card alignment as `non-thread-devices` and
  the matching Security Overview glass design. It is a compact filterable
  room-grouped list (Ground then Upper, rooms in defined order) with clickable
  role filters and per-node signal, link rating, and battery values. Registered
  Thread devices missing from the live topology are shown as offline rows. A
  **Border Router** top-bar button opens the OTBR web UI from the URL exposed
  by the topology sensor.
- Legend entries on both `mesh` and `non-thread-devices` are clickable filters;
  use **Show all** to clear active filters.
- The Alarm dashboard's `control` view is responsive for mobile and desktop:
  alarm state and arm/disarm actions, Night/Vacation enable and delays, Alarmo
  sensor configuration, global PIN requirements, and the old alarm automations.
- Origami Weather supplies the animated weather card on Overview and Climate &
  Air; Origami Vacuum supplies the vacuum scene cards; Outlined Weather and
  Outlined Energy provide the AQI and energy charts. These interactive cards are
  retained alongside the refreshed glass-style HomeKit cards.
- Security's first tab is `overview` (Security Overview), followed by
  `camera` then `map`. Alarm control and configuration now live on the Alarm
  dashboard at `/alarm` (`control` tab) so the Security dashboard stays
  focused on cameras, contacts, leaks, locks, and the map.
- The Alarm dashboard is shown in the sidebar after System, giving the order
  Home, Security, Energy, Vacuum, System, Alarm, Activity. Its `e1001` view is
  a high-contrast monochrome 800x480 layout for the Seeed reTerminal E1001;
  point the E1001 screenshot URL at `/alarm/e1001` and use the `E1001 E-Ink`
  theme for the surrounding HA shell.
- The old Alarmo panel is hidden from the sidebar and the `glass-alarmo`
  frontend module is removed. Alarmo configuration (`Modes`, `Sensors`,
  `Settings`) is handled by `custom:alarmo-manager-card`.
- The Security Map view uses conditional desktop/mobile map cards with
  `auto_fit` and aspect ratios; Glass Day/Night supply matching `--ha-color-map-*`
  palettes through the active theme. Person tiles and personal `device_tracker`
  entities are stripped by the Veda sanitizer while preserving the Tesla map
  card and Tesla battery/status tiles.
- The Activity dashboard (`/dashboard-activity/overview`) is driven by
  `custom:homekit-activity-card`: rooms grouped by floor with Ground first,
  one filter chip per registered device (diagnostic/config entities excluded;
  duplicate device names are disambiguated by device type/model),
  `15m`/`30m`/`1h`/`1d`/`1w`/`1m` ranges, logbook events in Home Assistant's
  timezone, and unit-safe numeric history charts. The timeline uses compact
  icon rows with state pills, collapses transient lock/cover transitions, and
  shows the latest 12 events with a Show older control to keep the page
  scannable; phone views use horizontally scrollable room/device chips and a
  narrow chart viewBox. Deep links accept `?room=`, `?entity=`, and `?range=`.
  Room pages expose an Activity button and every device tile in the HomeKit
  room/board cards has a history shortcut. The built-in History and Activity
  (Logbook) sidebar panels are hidden.
- The HAVM System Monitoring view keeps the live metric tiles and adds the
  same `15m`/`30m`/`1h`/`1d`/`1w`/`1m` range controls to its history card.
- The EcoFlow River 3 Plus view uses `custom:origami-ecoflow-card`: a
  River 3 Plus illustration matching the front layout of the real unit with
  clickable leader callouts (opening entity more-info) for battery, input,
  AC/USB outputs, and temperatures, color-coded power-scaled flow animation,
  a charging/freshness/low-battery status pill, and stale dimming that pauses
  flows, plus one dual-axis `homekit-history-card` combining battery charge
  (%) with input/output power (W) and explicit `%` / `W` axis tick units for
  the USB-connected power station.
- The Home `home-3d` tab uses `custom:homeslice-card` with `house: home`; the
  house geometry lives on the HA host, not in this repo.
- `overview` links to the Security Alarm tab; room subviews link back to the
  Rooms tab.

## Required custom cards and integrations

See `cards/README.md` and `resources.yaml` for custom cards. External
integrations referenced by the dashboards include Homeslice, Tasshack Dreame
Vacuum, UI-X/theme resources, Alarmo, and the third-party EcoFlow River 3 Plus
USB integration (`makerwolf/ecoflow-river3-plus-usb`, feeding the System
`ecoflow` view). The retained WebRTC resource entry is registered by the
WebRTC Camera component even though no dashboard card references it directly.

## Sanitization

The sync removes `person.*` and `device_tracker.*` entries, cards, badges, and
map entities. It keeps generic signed-in user badges only if they are not
person entities. The Security `map` view is intentionally retained; older
versions dropped the entire view. Coordinates, addresses, and personal names
are not committed.
