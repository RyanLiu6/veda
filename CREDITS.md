# Credits

Original work in this repository (HomeKit room/board and companion cards,
outlined energy/weather cards, Thread Mesh card, dashboard layouts) is MIT
licensed with Veda.

Third-party work referenced or adapted:

- **rodion981/ha-dashboard-cards** — inspiration/upstream for the
  Dreame/GoVac robot-vacuum card
  (`cards/origami-vacuum/origami-vacuum-card.js` is derived from the Dreame
  card in that repo).
  <https://github.com/rodion981/ha-dashboard-cards>
- **hazymorning/origami_weather** — Origami Weather card (diorama, sun/moon
  sky) used by the dashboards but not vendored here; locally patched to always
  format times in Home Assistant's configured timezone
  (`patches/origami-weather-timezone.patch`).
  <https://github.com/hazymorning/origami_Weather>
- **headtr1ck/homeslice** — HomeSlice integration and `custom:homeslice-card`
  used by the 3D Home dashboard; not vendored here.
  <https://github.com/headtr1ck/homeslice>
- **Tasshack/dreame-vacuum** — Dreame Vacuum integration + frontend and
  services used by the vacuum dashboard.
  <https://github.com/Tasshack/dreame-vacuum>
- **UI-X / Catppuccin themes** — theme and UI-X layout used by the Nexus HA
  instance; not redistributed here.
- **martinargalas/glass-cards** — Glass Cards loader/cards and dashboard
  design language used by the Nexus HA instance; not redistributed here.
  <https://github.com/martinargalas/glass-cards>
