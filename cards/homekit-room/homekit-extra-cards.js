/* Apple Home-style companion cards for Home Assistant dashboards.
 *
 * homekit-rooms-card    Floor-grouped room tiles using HA area/floor registries.
 * homekit-camera-card   Responsive camera tiles with status overlays.
 * homekit-alarm-card    Alarm control with sensor readiness summary.
 * homekit-markdown-card Apple-styled Jinja markdown/info cards.
 * homekit-history-card  Interactive SVG history chart.
 */
(() => {
  const ROOMS_TAG = "homekit-rooms-card";
  const CAMERAS_TAG = "homekit-camera-card";
  const ALARM_TAG = "homekit-alarm-card";
  const MARKDOWN_TAG = "homekit-markdown-card";
  const HISTORY_TAG = "homekit-history-card";
  const ASTRO_TAG = "homekit-astro-card";

  const ROOM_ORDER = [
    // Ground
    "entrance",
    "office",
    "garage",
    "hobby_room",
    "guest_bedroom_g",
    "guest_washroom_l",
    "living_room_g",
    // Upper
    "living_room",
    "dining_room",
    "bedroom",
    "master_washroom",
    "guest_washroom",
    "guest_bedroom_u",
    "gaming_room",
  ];
  const ROOM_RANK = new Map(ROOM_ORDER.map((id, index) => [id, index]));
  const roomRank = (area) => {
    const rank = ROOM_RANK.get(area?.area_id ?? area?.id);
    return rank === undefined ? Number.MAX_SAFE_INTEGER : rank;
  };
  const compareRoomOrder = (a, b) => {
    const rankA = roomRank(a);
    const rankB = roomRank(b);
    if (rankA !== rankB) return rankA - rankB;
    return String(a?.name || "").localeCompare(String(b?.name || ""));
  };
  const HISTORY_RANGES = [
    { id: "15m", label: "15m", ms: 15 * 60 * 1000 },
    { id: "30m", label: "30m", ms: 30 * 60 * 1000 },
    { id: "1h", label: "1h", ms: 60 * 60 * 1000 },
    { id: "1d", label: "1d", ms: 24 * 60 * 60 * 1000 },
    { id: "1w", label: "1w", ms: 7 * 24 * 60 * 60 * 1000 },
    { id: "1m", label: "1m", ms: 30 * 24 * 60 * 60 * 1000 },
  ];

  const MOON_PHASES = [
    { key: "new_moon", label: "New moon", icon: "mdi:moon-new", description: "The Moon is mostly dark from Earth." },
    { key: "waxing_crescent", label: "Waxing crescent", icon: "mdi:moon-waxing-crescent", description: "The lit portion is growing." },
    { key: "first_quarter", label: "First quarter", icon: "mdi:moon-first-quarter", description: "About half of the disk is illuminated." },
    { key: "waxing_gibbous", label: "Waxing gibbous", icon: "mdi:moon-waxing-gibbous", description: "Most of the disk is illuminated." },
    { key: "full_moon", label: "Full moon", icon: "mdi:moon-full", description: "The disk is almost fully illuminated." },
    { key: "waning_gibbous", label: "Waning gibbous", icon: "mdi:moon-waning-gibbous", description: "The lit portion is shrinking." },
    { key: "last_quarter", label: "Last quarter", icon: "mdi:moon-last-quarter", description: "About half of the disk is illuminated." },
    { key: "waning_crescent", label: "Waning crescent", icon: "mdi:moon-waning-crescent", description: "Only a thin crescent remains." },
  ];

  const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[char]);

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const num = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };

  const isAvailable = (state) => !!state && state.state !== "unavailable" && state.state !== "unknown";

  const TOKENS = `
    :host {
      --hk-bg: var(--glass-base, var(--ha-card-background, var(--card-background-color, #ffffff)));
      --hk-text: var(--primary-text-color, #1c1c1e);
      --hk-muted: var(--secondary-text-color, #8e8e93);
      --hk-line: color-mix(in srgb, var(--hk-text) 10%, transparent);
      --hk-surface: color-mix(in srgb, var(--hk-text) 5%, transparent);
      --hk-surface-strong: color-mix(in srgb, var(--hk-text) 9%, transparent);
      --hk-blue: var(--primary-color, #0a84ff);
      --hk-green: var(--success-color, #34c759);
      --hk-amber: var(--amber-color, var(--warning-color, #ff9f0a));
      --hk-yellow: var(--yellow-color, #ffcc00);
      --hk-orange: var(--orange-color, #ff9500);
      --hk-red: var(--error-color, #ff453a);
      --hk-purple: var(--purple-color, #bf5af2);
      --hk-indigo: var(--indigo-color, #5e5ce6);
      --hk-cyan: var(--light-blue-color, #64d2ff);
      --hk-teal: var(--teal-color, #40c8e0);
      --hk-gray: var(--secondary-text-color, #8e8e93);
      --hk-radius: var(--ha-card-border-radius, 22px);
      --hk-font: var(
        --ha-font-family-body,
        -apple-system,
        BlinkMacSystemFont,
        "SF Pro Text",
        "SF Pro Display",
        "Helvetica Neue",
        Arial,
        sans-serif
      );
      display: block;
      min-width: 0;
      color: var(--hk-text);
      font-family: var(--hk-font);
      -webkit-tap-highlight-color: transparent;
    }

    ha-card {
      background:
        linear-gradient(155deg, var(--glass-sheen, rgba(255, 255, 255, 0.11)), transparent 42%),
        color-mix(in srgb, var(--hk-bg) 68%, transparent);
      -webkit-backdrop-filter: blur(18px) saturate(1.35);
      backdrop-filter: blur(18px) saturate(1.35);
      border: 1px solid color-mix(in srgb, var(--hk-text) 14%, transparent);
      border-radius: var(--hk-radius);
      box-shadow:
        inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
        0 12px 30px -20px rgba(0, 0, 0, 0.55);
      color: var(--hk-text);
      font-family: var(--hk-font);
      overflow: hidden;
    }

    button {
      font-family: inherit;
      -webkit-tap-highlight-color: transparent;
    }

    button:focus-visible,
    [role="button"]:focus-visible,
    a:focus-visible {
      outline: 2px solid var(--hk-blue);
      outline-offset: 2px;
    }
  `;

  /* ------------------------------------------------------------------ */
  /* Rooms                                                               */
  /* ------------------------------------------------------------------ */

  class HomekitRoomsCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._built = false;
      this._signature = "";
      this._style = document.createElement("style");
      this._style.textContent = `${TOKENS}
        :host { display: block; }
        .rooms {
          max-width: 1120px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 28px;
        }
        .floor { min-width: 0; }
        .floor-head {
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 0 4px 12px;
          color: var(--hk-text);
        }
        .floor-head ha-icon { --mdc-icon-size: 22px; color: var(--hk-muted); }
        .floor-title {
          margin: 0;
          font-size: 22px;
          line-height: 1.2;
          font-weight: 600;
          letter-spacing: -0.025em;
        }
        .floor-count {
          margin-left: auto;
          color: var(--hk-muted);
          font-size: 12px;
          font-weight: 500;
        }
        .rooms { container-type: inline-size; }
        .grid {
          display: grid;
          gap: 14px;
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        @container (min-width: 620px) {
          .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
        @container (min-width: 930px) {
          .grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
        }
        .room-tile {
          --tone: var(--hk-blue);
          text-decoration: none;
          color: var(--hk-text);
          background: var(--hk-bg);
          border-radius: var(--hk-radius);
          box-shadow: var(--ha-card-box-shadow, none);
          padding: 16px;
          min-height: 138px;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 14px;
          transition: transform 170ms ease, box-shadow 170ms ease, background-color 170ms ease;
        }
        .room-tile:hover {
          transform: translateY(-1px);
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.09);
        }
        .room-tile:active { transform: scale(0.985); }
        .room-icon {
          box-sizing: border-box;
          width: 48px;
          height: 48px;
          padding: 11px;
          display: grid;
          place-items: center;
          border-radius: 15px;
          color: var(--tone);
          background: color-mix(in srgb, var(--tone) 14%, transparent);
          --mdc-icon-size: 26px;
          flex: none;
        }
        .room-name {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 16px;
          line-height: 1.25;
          font-weight: 600;
          letter-spacing: -0.01em;
          min-width: 0;
        }
        .room-name span {
          display: -webkit-box;
          overflow: hidden;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
          line-height: 1.25;
          overflow-wrap: anywhere;
        }
        .room-name ha-icon {
          margin-left: auto;
          --mdc-icon-size: 18px;
          color: var(--hk-muted);
          flex: none;
          opacity: 0.7;
        }
        /* Apple Home / glass room tiles with room climate averages. */
        .room-tile {
          position: relative;
          isolation: isolate;
          overflow: hidden;
          min-height: 150px;
          padding: 16px;
          border: 1px solid color-mix(in srgb, var(--hk-text) 14%, transparent);
          background:
            linear-gradient(155deg, var(--glass-sheen, rgba(255, 255, 255, 0.11)), transparent 42%),
            color-mix(in srgb, var(--hk-bg) 68%, transparent);
          -webkit-backdrop-filter: blur(18px) saturate(1.35);
          backdrop-filter: blur(18px) saturate(1.35);
          box-shadow:
            inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
            0 12px 30px -20px rgba(0, 0, 0, 0.55);
          transition:
            transform 170ms ease,
            box-shadow 170ms ease,
            border-color 170ms ease,
            background 200ms ease;
        }
        .room-tile::after {
          content: "";
          position: absolute;
          right: -42px;
          bottom: -52px;
          width: 150px;
          height: 150px;
          border-radius: 50%;
          background: radial-gradient(
            circle,
            color-mix(in srgb, var(--tone) 24%, transparent) 0%,
            transparent 70%
          );
          opacity: 0.55;
          z-index: -1;
          pointer-events: none;
        }
        .room-tile:hover {
          transform: translateY(-1px);
          border-color: color-mix(in srgb, var(--tone) 42%, var(--hk-text) 10%);
          box-shadow:
            inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
            0 8px 24px -16px rgba(0, 0, 0, 0.6);
        }
        .room-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .room-icon {
          width: 46px;
          height: 46px;
          padding: 10px;
          border-radius: 14px;
          background: color-mix(in srgb, var(--tone) 17%, transparent);
          box-shadow: inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18));
          --mdc-icon-size: 25px;
        }
        .room-metrics {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          flex-wrap: wrap;
          gap: 5px;
          min-width: 0;
        }
        .room-metric {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 4px 8px;
          border-radius: 999px;
          background: color-mix(in srgb, var(--hk-text) 7%, transparent);
          color: var(--hk-muted);
          font-size: 11.5px;
          font-weight: 600;
          line-height: 1.1;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .room-metric ha-icon { --mdc-icon-size: 13px; }
        .room-metric[data-metric="temperature"] ha-icon { color: var(--hk-orange); }
        .room-metric[data-metric="humidity"] ha-icon { color: var(--hk-cyan); }
        .room-metric.empty {
          border: 1px dashed var(--hk-line);
          background: transparent;
          color: var(--hk-muted);
          font-weight: 500;
        }
        @container (max-width: 420px) {
          .grid { gap: 10px; }
          .room-tile { min-height: 122px; padding: 12px; border-radius: 18px; }
          .room-icon { width: 38px; height: 38px; padding: 8px; border-radius: 11px; --mdc-icon-size: 21px; }
          .room-name { font-size: 14px; }
          .room-metric { padding: 3px 7px; font-size: 10.5px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .room-tile { transition: none; }
        }
      `;
    }

    setConfig(config) {
      this._config = { paths: {}, ...(config || {}) };
      this._signature = "";
      if (this._built) this._render();
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._built) return;
      const sig = this._makeSignature();
      if (sig !== this._signature) this._render();
    }

    connectedCallback() {
      if (this._built) return;
      this._built = true;
      this.shadowRoot.replaceChildren(this._style, document.createElement("div"));
      this._root = this.shadowRoot.lastElementChild;
      this._render();
    }

    _areaConditions(hass) {
      const conditions = new Map();
      if (!hass) return conditions;
      const states = hass.states || {};
      for (const area of Object.values(hass.areas || {})) {
        const entry = {};
        for (const [metric, suffix, unit] of [
          ["temperature", "_avg_temperature", "°C"],
          ["humidity", "_avg_humidity", "%"],
        ]) {
          const st = states[`sensor.${area.area_id}${suffix}`];
          if (!isAvailable(st)) continue;
          const value = num(st.state);
          if (value === null) continue;
          entry[metric] = { value, unit: st.attributes?.unit_of_measurement || unit };
        }
        if (Object.keys(entry).length) conditions.set(area.area_id, entry);
      }
      return conditions;
    }

    _makeSignature() {
      const h = this._hass;
      if (!h) return "";
      const conditions = [...this._areaConditions(h).entries()].map(([id, c]) => [
        id,
        c.temperature?.value ?? null,
        c.temperature?.unit ?? null,
        c.humidity?.value ?? null,
        c.humidity?.unit ?? null,
      ]);
      return JSON.stringify({
        areas: Object.values(h.areas || {}).map((a) => [a.area_id, a.name, a.floor_id, a.icon]),
        floors: Object.values(h.floors || {}).map((f) => [f.floor_id, f.name, f.level, f.icon]),
        paths: this._config.paths,
        conditions,
      });
    }

    _pathFor(area) {
      const paths = this._config.paths || {};
      const path = paths[area.area_id] || paths[area.name] || `/dashboard-home/room-${area.area_id.replace(/_/g, "-")}`;
      return path.startsWith("/") ? path : `/${path}`;
    }

    _render() {
      if (!this._hass) return;
      this._signature = this._makeSignature();
      const areas = Object.values(this._hass.areas || {});
      const floorOrder = (floor) => {
        const id = String(floor?.floor_id || "").toLowerCase();
        const name = String(floor?.name || "").toLowerCase();
        if (id === "downstairs" || name === "ground" || name.startsWith("ground ")) return -2;
        if (id === "upstairs" || name === "upper" || name.startsWith("upper ")) return -1;
        const level = Number(floor?.level);
        return Number.isFinite(level) ? level : Number.MAX_SAFE_INTEGER;
      };
      const floors = Object.values(this._hass.floors || {}).sort((a, b) => {
        const diff = floorOrder(a) - floorOrder(b);
        if (diff) return diff;
        return String(a?.name || "").localeCompare(String(b?.name || ""));
      });
      const palette = ["--hk-blue", "--hk-amber", "--hk-green", "--hk-indigo", "--hk-purple", "--hk-orange", "--hk-cyan", "--hk-teal"];
      const conditions = this._areaConditions(this._hass);
      const configuredFloors = this._config.floors;
      const floorList = Array.isArray(configuredFloors) && configuredFloors.length
        ? configuredFloors.map((f) => ({
            id: f.id || f.floor_id,
            name: f.name || (floors.find((x) => x.floor_id === (f.id || f.floor_id))?.name) || "",
            icon: f.icon || (floors.find((x) => x.floor_id === (f.id || f.floor_id))?.icon) || "mdi:home-floor",
            areas: f.areas,
          }))
        : floors.map((f) => ({ id: f.floor_id, name: f.name, icon: f.icon || "mdi:home-floor" }));
      const knownFloors = new Set(floorList.map((f) => f.id));
      const extraAreas = areas.filter((a) => !a.floor_id || !knownFloors.has(a.floor_id));
      if (extraAreas.length) {
        floorList.push({ id: "__other", name: "Other", icon: "mdi:home-outline", areas: extraAreas.map((a) => a.area_id) });
      }

      let colorIndex = 0;
      const sections = [];
      for (const floor of floorList) {
        const floorAreas = areas
          .filter((area) => (Array.isArray(floor.areas) ? floor.areas.includes(area.area_id) : area.floor_id === floor.id))
          .sort(compareRoomOrder);
        if (!floorAreas.length) continue;
        const tiles = floorAreas.map((area) => {
          const tone = palette[colorIndex++ % palette.length];
          const climate = conditions.get(area.area_id) || {};
          const metrics = [];
          if (climate.temperature) {
            const rounded = Math.round(climate.temperature.value * 10) / 10;
            const text = `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}°`;
            metrics.push(
              `<span class="room-metric" data-metric="temperature" title="Average temperature"><ha-icon icon="mdi:thermometer"></ha-icon>${escapeHtml(text)}</span>`,
            );
          }
          if (climate.humidity) {
            const text = `${Math.round(climate.humidity.value)}%`;
            metrics.push(
              `<span class="room-metric" data-metric="humidity" title="Average humidity"><ha-icon icon="mdi:water-percent"></ha-icon>${escapeHtml(text)}</span>`,
            );
          }
          const climateHtml = metrics.length
            ? `<span class="room-metrics">${metrics.join("")}</span>`
            : `<span class="room-metric empty" title="No temperature or humidity sensor assigned"><ha-icon icon="mdi:thermometer-off"></ha-icon>No sensor</span>`;
          const temperatureText = climate.temperature ? `, ${escapeHtml(`${Math.round(climate.temperature.value * 10) / 10}°`)}` : "";
          const humidityText = climate.humidity ? `, ${escapeHtml(`${Math.round(climate.humidity.value)}% humidity`)}` : "";
          return `<a class="room-tile" href="${escapeHtml(this._pathFor(area))}" style="--tone: var(${tone})" aria-label="Open ${escapeHtml(area.name || area.area_id)}${temperatureText}${humidityText}">
            <span class="room-top">
              <span class="room-icon"><ha-icon icon="${escapeHtml(area.icon || "mdi:home-outline")}"></ha-icon></span>
              ${climateHtml}
            </span>
            <span class="room-meta">
              <span class="room-name"><span>${escapeHtml(area.name || area.area_id)}</span><ha-icon icon="mdi:chevron-right"></ha-icon></span>
            </span>
          </a>`;
        }).join("");
        sections.push(`<section class="floor" aria-label="${escapeHtml(floor.name)}">
          <div class="floor-head">
            <ha-icon icon="${escapeHtml(floor.icon || "mdi:home-floor")}"></ha-icon>
            <h2 class="floor-title">${escapeHtml(floor.name)}</h2>
            <span class="floor-count">${floorAreas.length} room${floorAreas.length === 1 ? "" : "s"}</span>
          </div>
          <div class="grid">${tiles}</div>
        </section>`);
      }
      this._root.innerHTML = `<div class="rooms">${sections.join("") || `<div class="floor"><h2 class="floor-title">No rooms configured</h2></div>`}</div>`;
    }

    getCardSize() { return 10; }
  }

  /* ------------------------------------------------------------------ */
  /* Cameras                                                             */
  /* ------------------------------------------------------------------ */

  class HomekitCameraCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = { cameras: [] };
      this._hass = null;
      this._built = false;
      this._cards = [];
      this._token = 0;
      this._style = document.createElement("style");
      this._style.textContent = `${TOKENS}
        :host { display: block; }
        .layout { display: grid; gap: 14px; min-width: 0; }
        .layout.featured { grid-template-columns: minmax(0, 1fr); }
        .featured-col, .stack { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
        @media (min-width: 820px) {
          .layout.featured { grid-template-columns: minmax(0, 0.86fr) minmax(0, 1fr); align-items: start; }
          .layout.grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); }
        }
        .camera {
          position: relative;
          display: block;
          min-width: 0;
          border-radius: var(--hk-radius);
          overflow: hidden;
          background: #1c1c1e;
          color: #fff;
          cursor: pointer;
          box-shadow: var(--ha-card-box-shadow, none);
          isolation: isolate;
          transition: transform 170ms ease, box-shadow 170ms ease;
          touch-action: manipulation;
        }
        .camera:hover { transform: translateY(-1px); }
        .camera:active { transform: scale(0.992); }
        .placeholder {
          position: absolute;
          inset: 0;
          z-index: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 20px;
          text-align: center;
          background:
            radial-gradient(circle at 30% 15%, rgba(100, 210, 255, 0.16), transparent 52%),
            linear-gradient(145deg, #2c2c2e, #141416);
          color: rgba(255, 255, 255, 0.76);
          font-size: 12px;
          font-weight: 500;
        }
        .placeholder ha-icon {
          width: 48px;
          height: 48px;
          padding: 11px;
          border-radius: 16px;
          box-sizing: border-box;
          background: rgba(255, 255, 255, 0.1);
          --mdc-icon-size: 26px;
          color: #fff;
        }
        .slot {
          position: relative;
          z-index: 1;
          display: block;
          width: 100%;
          min-width: 0;
          pointer-events: none;
          --ha-card-background: transparent;
          --ha-card-border-radius: var(--hk-radius);
          --ha-card-border-width: 0px;
          --ha-card-box-shadow: none;
        }
        .slot > * { display: block; width: 100%; }
        .overlay {
          position: absolute;
          inset: auto 0 0 0;
          z-index: 2;
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 10px;
          padding: 36px 15px 13px;
          background: linear-gradient(to top, rgba(0, 0, 0, 0.72), rgba(0, 0, 0, 0.28) 62%, transparent);
          pointer-events: none;
        }
        .cam-copy { min-width: 0; }
        .cam-name {
          font-size: 15px;
          font-weight: 600;
          line-height: 1.2;
          letter-spacing: -0.01em;
          color: #fff;
          text-shadow: 0 1px 4px rgba(0, 0, 0, 0.42);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .cam-status {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-top: 4px;
          color: rgba(255, 255, 255, 0.86);
          font-size: 12px;
          font-weight: 500;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .cam-status ha-icon { --mdc-icon-size: 14px; flex: none; }
        .dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #8e8e93;
          flex: none;
          box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.2);
        }
        .camera[data-tone="live"] .dot { background: var(--hk-red); box-shadow: 0 0 0 3px color-mix(in srgb, var(--hk-red) 24%, transparent); }
        .camera[data-tone="good"] .dot { background: var(--hk-green); }
        .camera[data-tone="warn"] .dot { background: var(--hk-amber); }
        .camera[data-tone="bad"] .dot { background: var(--hk-red); }
        .empty {
          padding: 26px 20px;
          color: var(--hk-muted);
          font-size: 13px;
          text-align: center;
          background: var(--hk-surface);
          border-radius: var(--hk-radius);
        }
        @media (prefers-reduced-motion: reduce) {
          .camera { transition: none; }
        }
      `;
      this._onClick = (event) => {
        const card = event.target.closest?.(".camera");
        if (card) this._open(card.dataset.entity);
      };
      this._onKey = (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const card = event.target.closest?.(".camera");
        if (!card) return;
        event.preventDefault();
        this._open(card.dataset.entity);
      };
    }

    setConfig(config) {
      this._config = {
        cameras: [],
        grid_columns: "auto",
        ...(config || {}),
      };
      this._saidUnavailable = false;
      if (this.isConnected) this._rebuild();
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._built) {
        if (this._hass) this._rebuild();
        return;
      }
      for (const card of this._cards) {
        if (card && "hass" in card) card.hass = hass;
      }
      this._syncStatus();
    }

    connectedCallback() {
      if (!this._built && this._hass) this._rebuild();
    }

    disconnectedCallback() {
      this._token++;
      this._cards = [];
      this._built = false;
    }

    _open(entityId) {
      if (!entityId) return;
      this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId } }));
    }

    async _rebuild() {
      const token = ++this._token;
      this._built = true;
      this._cards = [];
      const cameras = Array.isArray(this._config.cameras) ? this._config.cameras : [];
      this.shadowRoot.replaceChildren(this._style);
      const root = document.createElement("div");
      root.className = "layout";
      this._root = root;
      this.shadowRoot.appendChild(root);
      root.addEventListener("click", this._onClick);
      root.addEventListener("keydown", this._onKey);
      if (!cameras.length) {
        root.innerHTML = `<div class="empty">No cameras configured</div>`;
        return;
      }
      const entries = cameras.map((camera) => ({
        entity: camera.entity,
        name: camera.name || this._hass?.states?.[camera.entity]?.attributes?.friendly_name || camera.entity,
        aspect_ratio: camera.aspect_ratio || "16:9",
        featured: !!camera.featured,
      }));
      const hasFeatured = entries.some((item) => item.featured);
      root.className = `layout ${hasFeatured ? "featured" : "grid"}`;
      const markup = (item) => `<div class="camera" role="button" tabindex="0" data-entity="${escapeHtml(item.entity)}" aria-label="${escapeHtml(item.name)}, camera">
          <div class="placeholder"><ha-icon icon="mdi:camera-outline"></ha-icon><span data-placeholder>Connecting…</span></div>
          <div class="slot" data-slot="${escapeHtml(item.entity)}"></div>
          <div class="overlay">
            <div class="cam-copy">
              <div class="cam-name">${escapeHtml(item.name)}</div>
              <div class="cam-status"><i class="dot"></i><span data-status>Connecting…</span></div>
            </div>
          </div>
        </div>`;
      if (hasFeatured) {
        const featured = entries.filter((item) => item.featured);
        const rest = entries.filter((item) => !item.featured);
        root.innerHTML = `<div class="featured-col">${featured.map(markup).join("")}</div><div class="stack">${rest.map(markup).join("")}</div>`;
      } else {
        root.innerHTML = entries.map(markup).join("");
      }
      this._syncStatus();
      await this._mountCards(token, entries);
    }

    async _mountCards(token, entries) {
      const helpers = await window.loadCardHelpers?.();
      if (token !== this._token || !this.isConnected) return;
      if (!helpers?.createCardElement) {
        this._syncStatus("Camera helpers unavailable");
        return;
      }
      for (const item of entries) {
        if (token !== this._token) return;
        const slot = this._root.querySelector(`[data-slot="${CSS.escape(item.entity)}"]`);
        if (!slot) continue;
        try {
          const child = helpers.createCardElement({
            type: "picture-entity",
            entity: item.entity,
            camera_view: "auto",
            show_name: false,
            show_state: false,
            aspect_ratio: item.aspect_ratio,
          });
          child.hass = this._hass;
          child.style.setProperty("display", "block");
          slot.replaceChildren(child);
          this._cards.push(child);
        } catch (error) {
          console.warn("homekit-camera-card: failed to mount", item.entity, error);
        }
      }
      this._syncStatus();
    }

    _statusInfo(entityId) {
      const hass = this._hass;
      const state = hass?.states?.[entityId];
      const name = state?.attributes?.friendly_name || entityId;
      if (!state) return { name, label: "Entity not found", tone: "bad", unavailable: true };
      if (state.state === "unavailable" || state.state === "unknown") {
        return { name, label: "Unavailable", tone: "bad", unavailable: true };
      }
      if (/^\d{4}-\d{2}-\d{2}/.test(state.state)) {
        // Camera map entities expose their last map timestamp as state.
        const date = new Date(state.state.replace(" ", "T"));
        const label = Number.isFinite(date.getTime())
          ? `Updated ${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
          : "Map ready";
        return { name, label, tone: "good", unavailable: false };
      }
      if (state.state === "recording" || state.state === "streaming") return { name, label: "Live", tone: "live", unavailable: false };
      if (state.state === "idle") return { name, label: "Idle · tap to view", tone: "neutral", unavailable: false };
      return { name, label: String(state.state).replace(/_/g, " "), tone: "good", unavailable: false };
    }

    _syncStatus(forced) {
      if (!this._root) return;
      for (const card of this._root.querySelectorAll(".camera")) {
        const entityId = card.dataset.entity;
        const info = this._statusInfo(entityId);
        card.dataset.tone = info.tone;
        const status = card.querySelector("[data-status]");
        const placeholder = card.querySelector("[data-placeholder]");
        const label = forced || info.label;
        if (status) status.textContent = label;
        if (placeholder) {
          placeholder.textContent = info.unavailable
            ? "No live view available"
            : info.tone === "live"
              ? "Loading live view…"
              : info.tone === "neutral"
                ? "Tap to open camera"
                : "Waiting for snapshot…";
        }
      }
    }

    getCardSize() { return 8; }
  }

  /* ------------------------------------------------------------------ */
  /* Alarm                                                               */
  /* ------------------------------------------------------------------ */

  const ALARM_MODES = {
    arm_home: { service: "alarm_arm_home", label: "Arm Home", icon: "mdi:shield-home-outline", state: "armed_home" },
    arm_away: { service: "alarm_arm_away", label: "Arm Away", icon: "mdi:shield-lock-outline", state: "armed_away" },
    arm_night: { service: "alarm_arm_night", label: "Arm Night", icon: "mdi:shield-moon-outline", state: "armed_night" },
    arm_vacation: { service: "alarm_arm_vacation", label: "Arm Vacation", icon: "mdi:shield-airplane-outline", state: "armed_vacation" },
    arm_custom_bypass: { service: "alarm_arm_custom_bypass", label: "Arm Custom", icon: "mdi:shield-star-outline", state: "armed_custom_bypass" },
  };

  const ALARM_STATES = {
    disarmed: { label: "Disarmed", description: "Ready to arm when you are", icon: "mdi:shield-off-outline", tone: "neutral" },
    armed_home: { label: "Armed Home", description: "Home perimeter is active", icon: "mdi:shield-home", tone: "good" },
    armed_away: { label: "Armed Away", description: "Away perimeter is active", icon: "mdi:shield-lock", tone: "orange" },
    armed_night: { label: "Armed Night", description: "Night perimeter is active", icon: "mdi:shield-moon", tone: "indigo" },
    armed_vacation: { label: "Armed Vacation", description: "Vacation perimeter is active", icon: "mdi:shield-airplane", tone: "cyan" },
    armed_custom_bypass: { label: "Armed Custom", description: "Custom perimeter is active", icon: "mdi:shield-star", tone: "yellow" },
    arming: { label: "Arming", description: "Exit delay in progress", icon: "mdi:shield-sync", tone: "warn" },
    pending: { label: "Pending", description: "Entry delay in progress", icon: "mdi:shield-sync", tone: "warn" },
    triggered: { label: "Triggered", description: "Alarm is sounding", icon: "mdi:shield-alert", tone: "bad" },
    unavailable: { label: "Unavailable", description: "Alarm panel is offline", icon: "mdi:shield-off-outline", tone: "bad" },
    unknown: { label: "Unavailable", description: "Alarm panel is offline", icon: "mdi:shield-off-outline", tone: "bad" },
  };

  class HomekitAlarmCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = { entity: "", arm_modes: ["arm_home", "arm_away", "arm_night"] };
      this._hass = null;
      this._built = false;
      this._busy = false;
      this._error = "";
      this._errorTimer = 0;
      this._signature = "";
      this._style = document.createElement("style");
      this._style.textContent = `${TOKENS}
        :host { display: block; }
        .alarm {
          --tone: var(--hk-blue);
          padding: 20px;
        }
        .alarm[data-tone="good"] { --tone: var(--hk-green); }
        .alarm[data-tone="yellow"] { --tone: var(--hk-yellow); }
        .alarm[data-tone="orange"] { --tone: var(--hk-orange); }
        .alarm[data-tone="indigo"] { --tone: var(--hk-indigo); }
        .alarm[data-tone="cyan"] { --tone: var(--hk-cyan); }
        .alarm[data-tone="warn"] { --tone: var(--hk-amber); }
        .alarm[data-tone="bad"] { --tone: var(--hk-red); }
        .alarm[data-tone="neutral"] { --tone: var(--hk-muted); }
        .top { display: flex; align-items: center; gap: 14px; }
        .icon {
          box-sizing: border-box;
          width: 58px;
          height: 58px;
          padding: 14px;
          display: grid;
          place-items: center;
          flex: none;
          border-radius: 18px;
          color: var(--tone);
          background: color-mix(in srgb, var(--tone) 15%, transparent);
          --mdc-icon-size: 30px;
          transition: background-color 180ms ease, color 180ms ease;
        }
        .copy { flex: 1; min-width: 0; }
        .eyebrow {
          color: var(--hk-muted);
          font-size: 12px;
          font-weight: 600;
          line-height: 1.2;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .state {
          margin-top: 2px;
          font-size: 25px;
          line-height: 1.12;
          font-weight: 600;
          letter-spacing: -0.03em;
          color: var(--hk-text);
        }
        .desc {
          margin-top: 5px;
          color: var(--hk-muted);
          font-size: 13px;
          line-height: 1.35;
        }
        .pill {
          align-self: flex-start;
          flex: none;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 9px;
          border-radius: 999px;
          background: color-mix(in srgb, var(--tone) 13%, transparent);
          color: var(--tone);
          font-size: 11px;
          font-weight: 600;
          white-space: nowrap;
        }
        .pill i { width: 6px; height: 6px; border-radius: 50%; background: var(--tone); }
        .checks { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 16px; }
        .check {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          max-width: 100%;
          padding: 6px 10px;
          border-radius: 999px;
          background: var(--hk-surface);
          color: var(--hk-text);
          font-size: 12px;
          font-weight: 500;
          line-height: 1.25;
        }
        .check ha-icon { --mdc-icon-size: 15px; color: var(--tone); flex: none; }
        .check[data-tone="good"] { --tone: var(--hk-green); }
        .check[data-tone="yellow"] { --tone: var(--hk-yellow); }
        .check[data-tone="orange"] { --tone: var(--hk-orange); }
        .check[data-tone="indigo"] { --tone: var(--hk-indigo); }
        .check[data-tone="cyan"] { --tone: var(--hk-cyan); }
        .check[data-tone="warn"] { --tone: var(--hk-amber); }
        .check[data-tone="bad"] { --tone: var(--hk-red); }
        .check[data-tone="neutral"] { --tone: var(--hk-muted); }
        .actions { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 18px; }
        .action {
          appearance: none;
          border: 0;
          min-height: 46px;
          padding: 0 15px;
          border-radius: 15px;
          background: var(--hk-surface);
          color: var(--hk-text);
          font: inherit;
          font-size: 13px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          flex: 1 1 122px;
          cursor: pointer;
          transition: transform 150ms ease, background-color 150ms ease, opacity 150ms ease;
        }
        .action ha-icon { --mdc-icon-size: 18px; }
        .action:hover { background: var(--hk-surface-strong); }
        .action:active { transform: scale(0.98); }
        .action.primary { background: var(--hk-blue); color: #fff; }
        .action.primary:hover { background: color-mix(in srgb, var(--hk-blue) 90%, #000); }
        .action.danger { background: color-mix(in srgb, var(--hk-red) 14%, transparent); color: var(--hk-red); }
        .action.danger:hover { background: color-mix(in srgb, var(--hk-red) 20%, transparent); }
        .action:disabled { opacity: 0.45; cursor: default; transform: none; }
        .hint { margin-top: 10px; color: var(--hk-muted); font-size: 12px; line-height: 1.35; }
        .error {
          margin-top: 10px;
          padding: 9px 11px;
          border-radius: 12px;
          background: color-mix(in srgb, var(--hk-red) 12%, transparent);
          color: var(--hk-red);
          font-size: 12px;
          font-weight: 500;
        }
        .empty { padding: 24px 20px; color: var(--hk-muted); font-size: 13px; text-align: center; }
        @media (max-width: 420px) {
          .alarm { padding: 17px; }
          .state { font-size: 23px; }
          .pill { display: none; }
          .action { flex-basis: 110px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .icon, .action { transition: none; }
        }
      `;
      this._onClick = (event) => {
        const button = event.target.closest?.("button[data-action]");
        if (button && !button.disabled) this._act(button.dataset.action);
      };
    }

    setConfig(config) {
      this._config = {
        entity: "",
        arm_modes: ["arm_home", "arm_away", "arm_night"],
        ...(config || {}),
      };
      if (!this._config.entity) throw new Error("homekit-alarm-card requires an entity");
      this._signature = "";
      if (this._built) this._render();
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._built) return;
      if (this._makeSignature() !== this._signature) this._render();
    }

    connectedCallback() {
      if (this._built) return;
      this._built = true;
      this.shadowRoot.replaceChildren(this._style, document.createElement("div"));
      this._root = this.shadowRoot.lastElementChild;
      this._root.addEventListener("click", this._onClick);
      this._render();
    }

    disconnectedCallback() {
      clearTimeout(this._errorTimer);
    }

    _deviceName(entityId) {
      const state = this._hass?.states?.[entityId];
      const entity = this._hass?.entities?.[entityId];
      const device = entity?.device_id ? this._hass?.devices?.[entity.device_id] : null;
      return device?.name_by_user || device?.name || state?.attributes?.friendly_name || entityId;
    }

    _sensorSummary() {
      const hass = this._hass;
      const source = this._config.status_entity
        ? hass?.states?.[this._config.status_entity]
        : null;
      const sensors = Array.isArray(source?.attributes?.sensors) ? source.attributes.sensors : [];
      const open = [];
      const motion = [];
      const unavailable = [];
      for (const info of sensors) {
        const entityId = info?.entity_id;
        if (!entityId) continue;
        const state = hass?.states?.[entityId];
        const name = this._deviceName(entityId);
        if (!isAvailable(state)) {
          unavailable.push(name);
        } else if (state.state === "on") {
          const type = String(info.type || "").toLowerCase();
          if (type === "motion" || type === "occupancy") motion.push(name);
          else open.push(name);
        }
      }
      return { count: sensors.length, open, motion, unavailable };
    }

    _makeSignature() {
      const state = this._hass?.states?.[this._config.entity];
      const summary = this._sensorSummary();
      return JSON.stringify({
        state: state?.state,
        code: state?.attributes?.code_arm_required,
        busy: this._busy,
        error: this._error,
        summary: summary.count,
        open: summary.open,
        motion: summary.motion,
        unavailable: summary.unavailable,
      });
    }

    _render() {
      if (!this._hass) return;
      const stateObj = this._hass.states[this._config.entity];
      if (!stateObj) {
        this._root.innerHTML = `<ha-card><div class="empty">Alarm entity ${escapeHtml(this._config.entity)} was not found.</div></ha-card>`;
        this._signature = "";
        return;
      }
      const state = ALARM_STATES[stateObj.state] || {
        label: String(stateObj.state || "Unknown").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        description: "Alarm status",
        icon: "mdi:shield-outline",
        tone: "neutral",
      };
      const name = this._config.name || stateObj.attributes?.friendly_name || "Home Alarm";
      const summary = this._sensorSummary();
      const codeRequired = !!stateObj.attributes?.code_arm_required;
      const pending = ["arming", "pending"].includes(stateObj.state);
      const disabled = this._busy || pending || !isAvailable(stateObj);
      const armDisabled = disabled || stateObj.state === "triggered";
      const armModes = (this._config.arm_modes || []).filter((mode) => ALARM_MODES[mode]);

      const checks = [];
      if (this._config.status_entity) {
        checks.push({
          tone: "neutral",
          icon: "mdi:shield-check-outline",
          text: `${summary.count} sensor${summary.count === 1 ? "" : "s"}`,
        });
        if (summary.open.length) {
          checks.push({ tone: "bad", icon: "mdi:alert-circle-outline", text: `Open: ${this._shortList(summary.open)}`, title: summary.open.join(", ") });
        } else {
          checks.push({ tone: "good", icon: "mdi:check-circle-outline", text: "Perimeter ready" });
        }
        if (summary.motion.length) checks.push({ tone: "warn", icon: "mdi:motion-sensor", text: `Motion: ${this._shortList(summary.motion)}`, title: summary.motion.join(", ") });
        if (summary.unavailable.length) checks.push({ tone: "neutral", icon: "mdi:help-circle-outline", text: `Unavailable: ${this._shortList(summary.unavailable)}`, title: summary.unavailable.join(", ") });
      }

      let actions = "";
      if (!isAvailable(stateObj)) {
        actions = "";
      } else {
        if (stateObj.state !== "disarmed") {
          actions += `<button class="action ${stateObj.state === "triggered" ? "primary" : "danger"}" data-action="disarm" ${disabled && !pending ? "disabled" : ""}>
            <ha-icon icon="mdi:shield-off-outline"></ha-icon><span>${pending ? "Cancel arming" : "Disarm"}</span>
          </button>`;
        }
        for (const mode of armModes) {
          const def = ALARM_MODES[mode];
          const selected = stateObj.state === def.state;
          const primary = stateObj.state === "disarmed" && armModes.length === 1;
          actions += `<button class="action ${primary ? "primary" : ""}" data-action="${mode}" ${armDisabled || selected ? "disabled" : ""}>
            <ha-icon icon="${def.icon}"></ha-icon><span>${selected ? `${def.label.replace("Arm ", "Armed ")}` : def.label}</span>
          </button>`;
        }
      }

      const pill = stateObj.state === "triggered"
        ? `<span class="pill"><i></i>Alert</span>`
        : stateObj.state.startsWith("armed")
          ? `<span class="pill"><i></i>Armed</span>`
          : "";
      const hint = codeRequired ? `<div class="hint">A code is required to change this alarm. Tap an action to open the secure alarm panel.</div>` : "";
      const error = this._error ? `<div class="error" role="alert">${escapeHtml(this._error)}</div>` : "";

      this._root.innerHTML = `<ha-card><div class="alarm" data-tone="${state.tone}">
        <div class="top">
          <span class="icon"><ha-icon icon="${state.icon}"></ha-icon></span>
          <div class="copy">
            <div class="eyebrow">${escapeHtml(name)}</div>
            <div class="state">${escapeHtml(state.label)}</div>
            <div class="desc">${escapeHtml(state.description)}</div>
          </div>
          ${pill}
        </div>
        ${checks.length ? `<div class="checks">${checks.map((check) => `<span class="check" data-tone="${check.tone}"${check.title ? ` title="${escapeHtml(check.title)}"` : ""}><ha-icon icon="${check.icon}"></ha-icon>${escapeHtml(check.text)}</span>`).join("")}</div>` : ""}
        ${actions ? `<div class="actions">${actions}</div>` : ""}
        ${hint}${error}
      </div></ha-card>`;
      this._signature = this._makeSignature();
    }

    _shortList(items) {
      if (!items.length) return "";
      const shown = items.slice(0, 2).join(", ");
      return items.length > 2 ? `${shown} +${items.length - 2}` : shown;
    }

    async _act(action) {
      if (this._busy || !this._hass) return;
      const entityId = this._config.entity;
      const stateObj = this._hass.states[entityId];
      if (!isAvailable(stateObj)) return;
      if (stateObj.attributes?.code_arm_required) {
        this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId } }));
        return;
      }
      const service = action === "disarm" ? "alarm_disarm" : ALARM_MODES[action]?.service;
      if (!service) return;
      this._busy = true;
      this._error = "";
      this._render();
      try {
        await this._hass.callService("alarm_control_panel", service, { entity_id: entityId });
      } catch (error) {
        this._error = `Could not ${action === "disarm" ? "disarm" : "arm"} ${this._config.name || "the alarm"}. Try again.`;
        clearTimeout(this._errorTimer);
        this._errorTimer = setTimeout(() => {
          this._error = "";
          if (this.isConnected) this._render();
        }, 5000);
      } finally {
        this._busy = false;
        if (this.isConnected) this._render();
      }
    }

    getCardSize() { return 4; }
  }

  /* ------------------------------------------------------------------ */
  /* Markdown / info                                                     */
  /* ------------------------------------------------------------------ */

  class HomekitMarkdownCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = { content: "", variant: "default" };
      this._hass = null;
      this._built = false;
      this._token = 0;
      this._signature = "";
      this._html = "";
      this._loading = false;
      this._error = "";
      this._debounce = 0;
      this._timer = 0;
      this._style = document.createElement("style");
      this._style.textContent = `${TOKENS}
        :host { display: block; }
        .card { padding: 18px 20px; }
        .head {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 10px;
        }
        .head-icon {
          box-sizing: border-box;
          width: 34px;
          height: 34px;
          padding: 7px;
          flex: none;
          display: grid;
          place-items: center;
          border-radius: 11px;
          color: var(--hk-blue);
          background: color-mix(in srgb, var(--hk-blue) 13%, transparent);
          --mdc-icon-size: 20px;
        }
        .head h2 {
          margin: 0;
          font-size: 17px;
          line-height: 1.25;
          font-weight: 600;
          letter-spacing: -0.015em;
          color: var(--hk-text);
        }
        .head .sub {
          margin-left: auto;
          color: var(--hk-muted);
          font-size: 11px;
          white-space: nowrap;
        }
        .md {
          max-width: 900px;
          font-size: 14px;
          line-height: 1.55;
          color: var(--hk-text);
          overflow-wrap: anywhere;
        }
        .md > :first-child { margin-top: 0; }
        .md > :last-child { margin-bottom: 0; }
        .md p { margin: 0 0 10px; }
        .md strong, .md b { font-weight: 600; }
        .md em { color: var(--hk-muted); font-style: normal; }
        .md h1, .md h2, .md h3, .md h4 {
          margin: 16px 0 7px;
          font-weight: 600;
          letter-spacing: -0.015em;
          line-height: 1.25;
          color: var(--hk-text);
        }
        .md h1 { font-size: 19px; }
        .md h2 { font-size: 17px; }
        .md h3 { font-size: 15px; }
        .md h4 { font-size: 13px; color: var(--hk-muted); }
        .md ul, .md ol { margin: 0 0 10px; padding-left: 19px; }
        .md li { margin: 5px 0; padding-left: 1px; }
        .md li::marker { color: var(--hk-blue); }
        .md a { color: var(--hk-blue); text-decoration: none; }
        .md a:hover { text-decoration: underline; }
        .md code {
          padding: 2px 5px;
          border-radius: 6px;
          background: var(--hk-surface);
          font-family: var(--ha-font-family-code, ui-monospace, Menlo, monospace);
          font-size: 0.92em;
        }
        .md pre {
          margin: 10px 0;
          padding: 12px;
          border-radius: 12px;
          background: var(--hk-surface);
          overflow-x: auto;
        }
        .md blockquote {
          margin: 10px 0;
          padding: 2px 0 2px 12px;
          border-left: 3px solid var(--hk-blue);
          color: var(--hk-muted);
        }
        .md hr { border: 0; border-top: 1px solid var(--hk-line); margin: 14px 0; }
        .md table {
          width: 100%;
          margin: 12px 0;
          border-collapse: separate;
          border-spacing: 0;
          font-size: 13px;
        }
        .md th {
          padding: 8px 10px;
          background: var(--hk-surface);
          color: var(--hk-muted);
          font-size: 11px;
          font-weight: 600;
          text-align: left;
          white-space: nowrap;
        }
        .md th:first-child { border-radius: 11px 0 0 11px; }
        .md th:last-child { border-radius: 0 11px 11px 0; }
        .md td {
          padding: 9px 10px;
          border-bottom: 1px solid var(--hk-line);
          vertical-align: middle;
        }
        .md tr:last-child td { border-bottom: 0; }
        .md ha-icon {
          --mdc-icon-size: 18px;
          vertical-align: -4px;
          margin-right: 2px;
        }
        .card[data-variant="compact"] { padding: 14px 16px; }
        .card[data-variant="compact"] .md { font-size: 13px; line-height: 1.5; }
        .card[data-variant="empty"] {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          padding: 40px 24px;
          gap: 12px;
        }
        .card[data-variant="empty"] .head { margin: 0; }
        .card[data-variant="empty"] .head-icon {
          width: 54px;
          height: 54px;
          padding: 13px;
          border-radius: 17px;
          --mdc-icon-size: 28px;
          background: var(--hk-surface);
          color: var(--hk-muted);
        }
        .card[data-variant="empty"] .head h2 { font-size: 21px; }
        .card[data-variant="empty"] .md { max-width: 440px; color: var(--hk-muted); }
        .status { color: var(--hk-muted); font-size: 13px; }
        .error {
          padding: 10px 12px;
          border-radius: 12px;
          background: color-mix(in srgb, var(--hk-red) 12%, transparent);
          color: var(--hk-red);
          font-size: 12px;
        }
        .skeleton {
          display: grid;
          gap: 8px;
          padding-top: 2px;
        }
        .skeleton i {
          display: block;
          height: 10px;
          border-radius: 99px;
          background: var(--hk-surface);
          animation: hk-skeleton 1.4s ease-in-out infinite;
        }
        .skeleton i:nth-child(2) { width: 78%; }
        @keyframes hk-skeleton {
          0%, 100% { opacity: 0.45; }
          50% { opacity: 0.9; }
        }
        @media (max-width: 420px) {
          .card { padding: 16px; }
          .head h2 { font-size: 16px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .skeleton i { animation: none; }
        }
      `;
    }

    setConfig(config) {
      if (!config || config.content == null) throw new Error("homekit-markdown-card requires content");
      this._config = { variant: "default", static: false, ...config };
      this._signature = "";
      if (this._built) {
        this._render();
        this._scheduleRefresh(0);
      }
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._built) return;
      const sig = this._makeSignature();
      if (sig !== this._signature) {
        this._signature = sig;
        this._scheduleRefresh(150);
      }
    }

    connectedCallback() {
      if (this._built) return;
      this._built = true;
      this.shadowRoot.replaceChildren(this._style, document.createElement("div"));
      this._root = this.shadowRoot.lastElementChild;
      this._render();
      this._scheduleRefresh(0);
      this._timer = setInterval(() => this._scheduleRefresh(0), 60000);
    }

    disconnectedCallback() {
      clearInterval(this._timer);
      clearTimeout(this._debounce);
      this._token++;
    }

    _watchedIds() {
      const explicit = Array.isArray(this._config.watch) ? this._config.watch : [];
      const found = new Set(explicit.filter((id) => typeof id === "string"));
      const content = String(this._config.content || "");
      const re = /\b(?:input_boolean|sensor|binary_sensor|alarm_control_panel|light|switch|lock|cover|climate|camera|vacuum|person|weather|sun)\.[a-z0-9_]+\b/g;
      for (const match of content.matchAll(re)) found.add(match[0]);
      return [...found];
    }

    _makeSignature() {
      if (this._config.static || !this._hass) return "static";
      return JSON.stringify(this._watchedIds().map((id) => {
        const state = this._hass.states[id];
        return [id, state?.state, state?.last_updated];
      }));
    }

    _scheduleRefresh(delay) {
      clearTimeout(this._debounce);
      this._debounce = setTimeout(() => this._refresh(), Math.max(0, delay));
    }

    async _refresh() {
      if (!this._hass || !this._config) return;
      if (this._config.static) {
        const html = await this._toHtml(String(this._config.content || ""));
        if (this.isConnected) {
          this._html = html;
          this._error = "";
          this._renderContent();
        }
        return;
      }
      const token = ++this._token;
      this._loading = true;
      if (!this._html && !this._error) this._render();
      try {
        const template = await this._hass.callApi("POST", "template", { template: this._config.content });
        if (token !== this._token) return;
        const markdown = typeof template === "string" ? template : template?.toString?.() || "";
        const html = await this._toHtml(markdown);
        if (token !== this._token) return;
        this._html = html;
        this._error = "";
      } catch (error) {
        if (token !== this._token) return;
        this._error = "This explanation could not be rendered. Check its template in the dashboard editor.";
        console.warn("homekit-markdown-card: template failed", error);
      } finally {
        if (token === this._token) {
          this._loading = false;
          if (this.isConnected) {
            this._render();
            this._renderContent();
          }
        }
      }
    }

    async _toHtml(markdown) {
      if (!customElements.get("ha-markdown")) {
        await customElements.whenDefined("ha-markdown");
      }
      const md = document.createElement("ha-markdown");
      md.breaks = true;
      md.content = markdown;
      md.style.position = "fixed";
      md.style.left = "-10000px";
      md.style.top = "0";
      md.style.width = "600px";
      document.body.appendChild(md);
      try {
        if (md.updateComplete) await md.updateComplete;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return md.shadowRoot?.querySelector("ha-markdown-element")?.innerHTML || "";
      } finally {
        md.remove();
      }
    }

    _headHtml() {
      if (!this._config.title && !this._config.icon) return "";
      return `<div class="head">
        ${this._config.icon ? `<span class="head-icon"><ha-icon icon="${escapeHtml(this._config.icon)}"></ha-icon></span>` : ""}
        ${this._config.title ? `<h2>${escapeHtml(this._config.title)}</h2>` : ""}
        ${this._config.subtitle ? `<span class="sub">${escapeHtml(this._config.subtitle)}</span>` : ""}
      </div>`;
    }

    _render() {
      if (!this._built) return;
      const variant = this._config.variant || "default";
      const body = this._error
        ? `<div class="error" role="alert">${escapeHtml(this._error)}</div>`
        : this._html
          ? `<div class="md">${this._html}</div>`
          : `<div class="skeleton" aria-label="Loading"><i></i><i></i><i></i></div>`;
      this._root.innerHTML = `<ha-card><div class="card" data-variant="${escapeHtml(variant)}">${this._headHtml()}<div data-body>${body}</div></div></ha-card>`;
    }

    _renderContent() {
      if (!this._root) return;
      const holder = this._root.querySelector("[data-body]");
      if (!holder) return;
      holder.innerHTML = this._error
        ? `<div class="error" role="alert">${escapeHtml(this._error)}</div>`
        : `<div class="md">${this._html}</div>`;
    }

    getCardSize() { return 3; }
  }

  /* ------------------------------------------------------------------ */
  /* History chart                                                       */
  /* ------------------------------------------------------------------ */

    class HomekitHistoryCard extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: "open" });
        this._config = { entities: [], default_range: "1d" };
        this._range = "1d";
        this._hass = null;
      this._built = false;
      this._loading = false;
      this._error = "";
      this._series = [];
      this._visible = new Set();
      this._times = null;
      this._token = 0;
      this._refreshTimer = 0;
      this._style = document.createElement("style");
      this._style.textContent = `${TOKENS}
        :host { display: block; }
        .wrap { padding: 18px 20px 16px; }
        .head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
        .ranges { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 10px; }
        .range-chip {
          appearance: none;
          border: 1px solid var(--hk-line);
          background: var(--hk-surface);
          color: var(--hk-text);
          min-height: 30px;
          padding: 5px 10px;
          border-radius: 999px;
          font: inherit;
          font-size: 11.5px;
          font-weight: 560;
          cursor: pointer;
          transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
        }
        .range-chip:hover { background: var(--hk-surface-strong); }
        .range-chip[aria-pressed="true"] {
          color: var(--hk-blue);
          border-color: color-mix(in srgb, var(--hk-blue) 48%, transparent);
          background: color-mix(in srgb, var(--hk-blue) 14%, transparent);
        }
        ha-card.frameless {
          background: transparent;
          border: 0;
          border-radius: 0;
          box-shadow: none;
          -webkit-backdrop-filter: none;
          backdrop-filter: none;
          overflow: visible;
        }
        .head-icon {
          box-sizing: border-box;
          width: 34px;
          height: 34px;
          padding: 7px;
          flex: none;
          display: grid;
          place-items: center;
          border-radius: 11px;
          color: var(--hk-blue);
          background: color-mix(in srgb, var(--hk-blue) 13%, transparent);
          --mdc-icon-size: 20px;
        }
        .title {
          margin: 0;
          font-size: 19px;
          font-weight: 600;
          letter-spacing: -0.02em;
          flex: 1;
          min-width: 0;
        }
        .sub { color: var(--hk-muted); font-size: 12px; white-space: nowrap; }
        .chart-wrap {
          position: relative;
          touch-action: pan-y;
          padding: 0 0 2px;
          user-select: none;
          -webkit-user-select: none;
        }
        svg {
          display: block;
          width: 100%;
          height: auto;
          overflow: visible;
          font-family: var(--hk-font);
        }
        .grid-line { stroke: var(--hk-line); stroke-width: 1; }
        .axis-label { fill: var(--hk-muted); font-size: 10px; font-weight: 500; font-variant-numeric: tabular-nums; }
        .series-line { fill: none; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
        .series-dot { stroke: var(--hk-bg); stroke-width: 2; }
        .crosshair { stroke: var(--hk-muted); stroke-width: 1; stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; pointer-events: none; }
        .tooltip {
          position: absolute;
          z-index: 3;
          top: 4px;
          min-width: 128px;
          max-width: 220px;
          padding: 9px 11px;
          border-radius: 14px;
          background: color-mix(in srgb, var(--hk-bg) 92%, transparent);
          -webkit-backdrop-filter: blur(18px) saturate(1.3);
          backdrop-filter: blur(18px) saturate(1.3);
          box-shadow: 0 6px 22px rgba(0, 0, 0, 0.15), 0 0 0 1px var(--hk-line);
          pointer-events: none;
          font-size: 12px;
          color: var(--hk-text);
        }
        .tooltip[hidden] { display: none; }
        .tip-time { color: var(--hk-muted); font-size: 11px; font-weight: 500; margin-bottom: 5px; }
        .tip-row { display: flex; align-items: center; gap: 6px; margin-top: 3px; }
        .tip-row i { width: 7px; height: 7px; border-radius: 50%; flex: none; }
        .tip-row span { color: var(--hk-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tip-row b { margin-left: auto; font-weight: 600; font-variant-numeric: tabular-nums; }
        .legend { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 10px; }
        .legend button {
          appearance: none;
          border: 0;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          min-height: 32px;
          padding: 5px 10px;
          border-radius: 999px;
          background: var(--hk-surface);
          color: var(--hk-text);
          font: inherit;
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          transition: opacity 150ms ease, background-color 150ms ease;
        }
        .legend button:hover { background: var(--hk-surface-strong); }
        .legend button[aria-pressed="false"] { opacity: 0.42; }
        .legend button i { width: 8px; height: 8px; border-radius: 50%; flex: none; }
        .legend button b { font-weight: 600; font-variant-numeric: tabular-nums; color: var(--hk-muted); margin-left: 1px; }
        .status { padding: 22px 0 6px; color: var(--hk-muted); font-size: 13px; text-align: center; }
        .error {
          margin-top: 8px;
          padding: 10px 12px;
          border-radius: 12px;
          background: color-mix(in srgb, var(--hk-red) 12%, transparent);
          color: var(--hk-red);
          font-size: 12px;
        }
        @media (max-width: 520px) {
          .wrap { padding: 16px; }
          .title { font-size: 17px; }
          .sub { font-size: 11px; }
          .range-chip { font-size: 11px; padding-inline: 8px; }
          .legend button { font-size: 11px; padding-inline: 8px; }
          .tooltip { min-width: 108px; font-size: 11px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .legend button { transition: none; }
        }
      `;
      this._onLegend = (event) => {
        const button = event.target.closest?.("button[data-entity]");
        if (!button) return;
        const entity = button.dataset.entity;
        if (this._visible.has(entity)) this._visible.delete(entity);
        else this._visible.add(entity);
        this._renderChart();
      };
      this._onRange = (event) => {
        const button = event.target.closest?.("button[data-range]");
        if (!button) return;
        const range = button.dataset.range;
        if (!range || range === this._range) return;
        this._range = range;
        this._series = [];
        this._times = null;
        this._loaded = false;
        this._error = "";
        this._loading = false;
        this._token++;
        this._renderShell();
        this._load();
      };
      this._onMove = (event) => this._showPointer(event);
      this._onLeave = () => this._hidePointer();
    }

    setConfig(config) {
      if (!config || !Array.isArray(config.entities) || !config.entities.length) {
        throw new Error("homekit-history-card requires at least one entity");
      }
      const colors = ["#0a84ff", "#ff9f0a", "#ff453a", "#34c759", "#bf5af2", "#64d2ff", "#ffd60a"];
      this._config = {
        default_range: "1d",
        title: "Recent history",
        ...config,
        entities: config.entities.map((entry, index) => {
          const item = typeof entry === "string" ? { entity: entry } : { ...entry };
          return {
            entity: item.entity,
            name: item.name || this._hass?.states?.[item.entity]?.attributes?.friendly_name || item.entity,
            color: item.color || colors[index % colors.length],
            axis: item.axis === "right" ? "right" : "left",
            unit: item.unit ?? null,
          };
        }),
      };
      this._series = [];
      this._visible = new Set(this._config.entities.map((entry) => entry.entity));
      this._range = HISTORY_RANGES.some((item) => item.id === this._config.default_range)
        ? this._config.default_range
        : "1d";
      this._loaded = false;
      if (this._built) {
        this._renderShell();
        this._load();
      }
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._built) return;
      if (!this._loaded && !this._loading) this._load();
      this._updateCurrent();
    }

    connectedCallback() {
      if (this._built) return;
      this._built = true;
      this.shadowRoot.replaceChildren(this._style, document.createElement("div"));
      this._root = this.shadowRoot.lastElementChild;
      this._root.addEventListener("click", this._onRange);
      this._renderShell();
      this._load();
      this._refreshTimer = setInterval(() => this._load(), 5 * 60 * 1000);
    }

    disconnectedCallback() {
      clearInterval(this._refreshTimer);
      this._token++;
    }

    _rangeDef() {
      return HISTORY_RANGES.find((item) => item.id === this._range) || HISTORY_RANGES[3];
    }

    _renderShell() {
      const title = this._config.title || "Recent history";
      const unit = this._units().join(" / ");
      const range = this._rangeDef();
      const sub = `Last ${range.label}${unit ? ` · ${unit}` : ""}`;
      const ranges = HISTORY_RANGES.map(
        (item) =>
          `<button class="range-chip" type="button" data-range="${item.id}" aria-pressed="${item.id === range.id}">${item.label}</button>`,
      ).join("");
      this._legendBound = false;
      this._root.innerHTML = `<ha-card class="${this._config.frameless ? "frameless" : ""}"><div class="wrap">
        <div class="head">
          <span class="head-icon"><ha-icon icon="${escapeHtml(this._config.icon || "mdi:chart-timeline-variant")}"></ha-icon></span>
          <h2 class="title">${escapeHtml(title)}</h2>
          <span class="sub">${escapeHtml(sub)}</span>
        </div>
        <div class="ranges" data-ranges>${ranges}</div>
        <div data-chart></div>
        <div class="legend" data-legend></div>
      </div></ha-card>`;
    }

    _entryUnit(entry) {
      if (entry?.unit) return entry.unit;
      const stateUnit = this._hass?.states?.[entry?.entity]?.attributes?.unit_of_measurement;
      if (stateUnit) return stateUnit;
      return this._config.unit || "";
    }

    _units() {
      const units = [];
      const add = (unit) => {
        if (unit && !units.includes(unit)) units.push(unit);
      };
      if (this._config.unit) add(this._config.unit);
      for (const entry of this._config.entities || []) add(this._entryUnit(entry));
      return units;
    }

    _unit() {
      return this._units()[0] || "";
    }

    async _load() {
      if (!this._hass || this._loading || this._token === -1) return;
      const token = ++this._token;
      this._loading = true;
      if (!this._series.length && !this._error) {
        const chart = this._root?.querySelector("[data-chart]");
        if (chart) chart.innerHTML = `<div class="status">Loading history…</div>`;
      }
      try {
        const range = this._rangeDef();
        const end = new Date();
        const start = new Date(end.getTime() - range.ms);
        const entityIds = this._config.entities.map((entry) => entry.entity);
        const res = await this._hass.callWS({
          type: "history/history_during_period",
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          entity_ids: entityIds,
          minimal_response: true,
          no_attributes: true,
          significant_changes_only: false,
        });
        if (token !== this._token) return;
        const startMs = start.getTime();
        const endMs = end.getTime();
        const rows = res || {};
        this._times = [startMs, endMs];
        this._series = entityIds.map((entityId, index) => {
          const cfg = this._config.entities[index];
          const raw = Array.isArray(rows)
            ? Array.isArray(rows[index]) ? rows[index] : []
            : Array.isArray(rows[entityId]) ? rows[entityId] : [];
          const segments = this._preparePoints(raw, startMs, endMs);
          return { entity: entityId, name: cfg.name, color: cfg.color, axis: cfg.axis || "left", unit: this._entryUnit(cfg), segments };
        });
        this._error = "";
        this._loaded = true;
      } catch (error) {
        if (token !== this._token) return;
        this._error = "History could not be loaded from Home Assistant.";
        console.warn("homekit-history-card: history failed", error);
      } finally {
        if (token === this._token) {
          this._loading = false;
          if (this.isConnected) this._renderChart();
        }
      }
    }

    _preparePoints(raw, startMs, endMs) {
      const points = [];
      for (const entry of raw) {
        if (!entry) continue;
        const value = Number(entry.state ?? entry.s);
        const timestamp = Number(entry.last_updated ?? entry.lu ?? entry.last_changed ?? entry.lc);
        if (!Number.isFinite(timestamp)) continue;
        const t = timestamp < 1e12 ? timestamp * 1000 : timestamp;
        if (t < startMs || t > endMs + 1000) continue;
        points.push([t, Number.isFinite(value) ? value : null]);
      }
      points.sort((a, b) => a[0] - b[0]);
      const clipped = [];
      let last = null;
      for (const [t, value] of points) {
        if (clipped.length === 0 && t > startMs) {
          clipped.push([startMs, value]);
        }
        if (t >= startMs && t <= endMs) {
          clipped.push([t, value]);
          last = value;
        }
      }
      if (clipped.length && endMs > clipped[clipped.length - 1][0] && last !== null) {
        clipped.push([endMs, last]);
      }
      const segments = [];
      let current = [];
      for (const point of clipped) {
        if (point[1] === null) {
          if (current.length) segments.push(current);
          current = [];
        } else {
          current.push(point);
        }
      }
      if (current.length) segments.push(current);
      return segments.map((segment) => this._decimate(segment, 420));
    }

    _decimate(segment, limit) {
      if (segment.length <= limit) return segment;
      const buckets = Math.max(80, Math.floor(limit / 4));
      const span = Math.max(1, segment[segment.length - 1][0] - segment[0][0]);
      const groups = new Map();
      segment.forEach((point, index) => {
        const bucket = clamp(Math.floor(((point[0] - segment[0][0]) / span) * buckets), 0, buckets);
        if (!groups.has(bucket)) groups.set(bucket, []);
        groups.get(bucket).push(index);
      });
      const picked = new Set();
      for (const indices of groups.values()) {
        if (indices.length <= 4) {
          indices.forEach((index) => picked.add(index));
          continue;
        }
        picked.add(indices[0]);
        picked.add(indices[indices.length - 1]);
        let minIndex = indices[0];
        let maxIndex = indices[0];
        for (const index of indices) {
          if (segment[index][1] < segment[minIndex][1]) minIndex = index;
          if (segment[index][1] > segment[maxIndex][1]) maxIndex = index;
        }
        picked.add(minIndex);
        picked.add(maxIndex);
      }
      return [...picked].sort((a, b) => a - b).map((index) => segment[index]);
    }

    _updateCurrent() {
      if (!this._built || !this._root) return;
      for (const button of this._root.querySelectorAll(".legend button[data-entity]")) {
        const entityId = button.dataset.entity;
        const entry = this._config.entities.find((item) => item.entity === entityId);
        const state = this._hass?.states?.[entityId];
        const value = state && isAvailable(state) ? this._formatValue(Number(state.state), this._entryUnit(entry)) : "—";
        const valueEl = button.querySelector("b");
        if (valueEl && value !== valueEl.textContent) valueEl.textContent = value;
      }
    }

    _formatValue(value, unit) {
      if (!Number.isFinite(value)) return "—";
      const resolved = unit ?? this._unit();
      if (resolved === "%") return `${Math.round(value)}%`;
      const digits = Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2;
      return `${Number(value.toFixed(digits))}${resolved ? ` ${resolved}` : ""}`;
    }

    _bounds(axis = "left", seriesList = this._series) {
      const cfgMin = axis === "right" ? this._config.right_min : this._config.min;
      const cfgMax = axis === "right" ? this._config.right_max : this._config.max;
      if (Number.isFinite(cfgMin) && Number.isFinite(cfgMax)) return [cfgMin, cfgMax];
      const values = [];
      for (const series of seriesList) {
        for (const segment of series.segments) for (const point of segment) values.push(point[1]);
      }
      const fallbackMin = Number.isFinite(cfgMin) ? cfgMin : 0;
      const fallbackMax = Number.isFinite(cfgMax) ? cfgMax : axis === "right" ? 1 : 100;
      if (!values.length) return [fallbackMin, fallbackMax];
      const min = Number.isFinite(cfgMin) ? cfgMin : Math.min(...values);
      const max = Number.isFinite(cfgMax) ? cfgMax : Math.max(...values);
      if (max === min) return min === 0 ? [0, 1] : [min - 1, max + 1];
      return [min, max];
    }

    _hasRightAxis() {
      return (this._config.entities || []).some((entry) => entry.axis === "right");
    }

    _chartPad() {
      return { left: 42, right: this._hasRightAxis() ? 44 : 12, top: 15, bottom: 30 };
    }

    _renderChart() {
      if (!this._root) return;
      const chart = this._root.querySelector("[data-chart]");
      const legend = this._root.querySelector("[data-legend]");
      if (!chart || !legend) return;
      this._renderLegend(legend);
      if (this._error) {
        chart.innerHTML = `<div class="status">History unavailable</div><div class="error" role="alert">${escapeHtml(this._error)}</div>`;
        return;
      }
      if (!this._series.length || !this._times) {
        chart.innerHTML = `<div class="status">Loading history…</div>`;
        return;
      }
      const visible = this._series.filter((series) => this._visible.has(series.entity));
      if (!visible.length) {
        chart.innerHTML = `<div class="status">Select a series below to show it.</div>`;
        return;
      }
      if (visible.every((series) => series.segments.length === 0)) {
        chart.innerHTML = `<div class="status">No recorded history in the last ${escapeHtml(this._rangeDef().label)}.</div>`;
        return;
      }
      const W = 760;
      const H = 260;
      const pad = this._chartPad();
      const pw = W - pad.left - pad.right;
      const ph = H - pad.top - pad.bottom;
      const [startMs, endMs] = this._times;
      const hasRight = visible.some((series) => series.axis === "right");
      const leftSeries = visible.filter((series) => series.axis !== "right");
      const rightSeries = hasRight ? visible.filter((series) => series.axis === "right") : [];
      const [minV, rawMaxV] = this._bounds("left", leftSeries.length ? leftSeries : visible);
      const maxV = Number.isFinite(this._config.max) ? rawMaxV : this._niceMax(rawMaxV, 4);
      const [rightMin, rawRightMax] = hasRight ? this._bounds("right", rightSeries) : [0, 1];
      const rightMax = Number.isFinite(this._config.right_max) ? rawRightMax : this._niceMax(rawRightMax, 4);
      const leftUnit = leftSeries[0]?.unit || this._config.unit || "";
      const rightUnit = rightSeries[0]?.unit || "";
      const leftScale = this._axisScale(leftUnit, maxV);
      const rightScale = this._axisScale(rightUnit, rightMax);
      const x = (t) => pad.left + ((t - startMs) / Math.max(1, endMs - startMs)) * pw;
      const y = (v, axis = "left") => {
        const lo = axis === "right" ? rightMin : minV;
        const hi = axis === "right" ? rightMax : maxV;
        return pad.top + (1 - (clamp(v, lo, hi) - lo) / Math.max(1e-9, hi - lo)) * ph;
      };
      const grid = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
        const value = minV + (maxV - minV) * ratio;
        const yy = (pad.top + (1 - ratio) * ph).toFixed(1);
        return `<line class="grid-line" x1="${pad.left}" x2="${W - pad.right}" y1="${yy}" y2="${yy}"></line>
          <text class="axis-label" x="${pad.left - 7}" y="${Number(yy) + 3.5}" text-anchor="end">${this._axisValue(value, leftScale)}</text>`;
      }).join("");
      const rightAxis = hasRight
        ? [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const value = rightMin + (rightMax - rightMin) * ratio;
            const yy = (pad.top + (1 - ratio) * ph).toFixed(1);
            return `<text class="axis-label" x="${pad.left + pw + 7}" y="${Number(yy) + 3.5}" text-anchor="start">${this._axisValue(value, rightScale)}</text>`;
          }).join("")
        : "";
      const ticks = 4;
      const spacing = (endMs - startMs) / ticks;
      const timeTicks = Array.from({ length: ticks + 1 }, (_, index) => {
        const t = startMs + spacing * index;
        const label = this._timeLabel(t, index === 0);
        const xx = x(t).toFixed(1);
        const anchor = index === 0 ? "start" : index === ticks ? "end" : "middle";
        return `<line class="grid-line" x1="${xx}" x2="${xx}" y1="${pad.top}" y2="${pad.top + ph}" opacity="0"></line>
          <text class="axis-label" x="${xx}" y="${H - 8}" text-anchor="${anchor}">${label}</text>`;
      }).join("");
      const paths = visible.map((series) => {
        const axis = series.axis === "right" ? "right" : "left";
        const d = series.segments.map((segment) => segment.map(([t, v], index) => `${index === 0 ? "M" : "L"}${x(t).toFixed(1)},${y(v, axis).toFixed(1)}`).join(" ")).join(" ");
        const lastSegment = series.segments[series.segments.length - 1];
        const lastPoint = lastSegment?.[lastSegment.length - 1];
        const dot = lastPoint
          ? `<circle class="series-dot" cx="${x(lastPoint[0]).toFixed(1)}" cy="${y(lastPoint[1], axis).toFixed(1)}" r="3.5" fill="${series.color}"></circle>`
          : "";
        return `<path class="series-line" d="${d}" stroke="${series.color}"></path>${dot}`;
      }).join("");
      chart.innerHTML = `<div class="chart-wrap">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(this._config.title || "History chart")}">
          ${grid}${rightAxis}${timeTicks}
          <line class="crosshair" data-crosshair x1="0" x2="0" y1="${pad.top}" y2="${pad.top + ph}" hidden></line>
          ${paths}
        </svg>
        <div class="tooltip" data-tooltip hidden></div>
      </div>`;
      const wrap = chart.querySelector(".chart-wrap");
      wrap.addEventListener("pointermove", this._onMove);
      wrap.addEventListener("pointerdown", this._onMove);
      wrap.addEventListener("pointerleave", this._onLeave);
      wrap.addEventListener("pointercancel", this._onLeave);
    }

    _renderLegend(legend) {
      const buttons = this._config.entities.map((entry) => {
        const state = this._hass?.states?.[entry.entity];
        const value = state && isAvailable(state) ? this._formatValue(Number(state.state), this._entryUnit(entry)) : "—";
        return `<button type="button" data-entity="${escapeHtml(entry.entity)}" aria-pressed="${this._visible.has(entry.entity)}">
          <i style="background:${entry.color}"></i>${escapeHtml(entry.name)}<b>${escapeHtml(value)}</b>
        </button>`;
      }).join("");
      legend.innerHTML = buttons;
      if (!this._legendBound) {
        legend.addEventListener("click", this._onLegend);
        this._legendBound = true;
      }
    }

    _niceMax(value, intervals = 4) {
      if (!(value > 0)) return value;
      const rough = value / intervals;
      const magnitude = 10 ** Math.floor(Math.log10(rough));
      const normalized = rough / magnitude;
      const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
      const step = (steps.find((candidate) => candidate >= normalized - 1e-9) ?? 10) * magnitude;
      return step * intervals;
    }

    _axisScale(unit, max) {
      if (unit === "W" && Math.abs(max) >= 1000) return { divisor: 1000, suffix: " kW" };
      if (unit === "%") return { divisor: 1, suffix: "%" };
      if (unit) return { divisor: 1, suffix: ` ${unit}` };
      return { divisor: 1, suffix: "" };
    }

    _axisValue(value, scale = null) {
      const divisor = scale?.divisor || 1;
      const suffix = scale?.suffix || "";
      const display = value / divisor;
      let text;
      if (Math.abs(display) >= 100) text = String(Math.round(display));
      else if (Math.abs(display) >= 10) text = String(Math.round(display * 10) / 10);
      else text = String(Math.round(display * 100) / 100);
      return `${text}${suffix}`;
    }

    _timeLabel(ms, first) {
      const date = new Date(ms);
      try {
        if (date.getHours() === 0 && !first) {
          return date.toLocaleDateString([], { month: "short", day: "numeric" });
        }
        return date.toLocaleTimeString([], { hour: "numeric" });
      } catch {
        return date.getHours().toString();
      }
    }

    _showPointer(event) {
      if (!this._series?.length || !this._times || !this._root) return;
      const wrap = this._root.querySelector(".chart-wrap");
      const svg = wrap?.querySelector("svg");
      const tooltip = wrap?.querySelector("[data-tooltip]");
      const crosshair = wrap?.querySelector("[data-crosshair]");
      if (!wrap || !svg || !tooltip || !crosshair) return;
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const fraction = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      const [startMs, endMs] = this._times;
      const t = startMs + fraction * (endMs - startMs);
      const pad = this._chartPad();
      const W = 760;
      const H = 260;
      const pw = W - pad.left - pad.right;
      const x = pad.left + fraction * pw;
      crosshair.setAttribute("x1", x.toFixed(1));
      crosshair.setAttribute("x2", x.toFixed(1));
      crosshair.removeAttribute("hidden");
      const visible = this._series.filter((series) => this._visible.has(series.entity));
      const rows = visible.map((series) => {
        const value = this._valueAt(series, t);
        return `<div class="tip-row"><i style="background:${series.color}"></i><span>${escapeHtml(series.name)}</span><b>${value === null ? "—" : this._formatValue(value, series.unit)}</b></div>`;
      }).join("");
      const timeText = new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      tooltip.innerHTML = `<div class="tip-time">${escapeHtml(timeText)}</div>${rows}`;
      tooltip.hidden = false;
      const tipWidth = tooltip.offsetWidth || 160;
      const leftPx = (x / W) * rect.width;
      tooltip.style.left = `${clamp(leftPx - tipWidth / 2, 0, wrap.clientWidth - tipWidth)}px`;
    }

    _valueAt(series, targetMs) {
      let best = null;
      let bestDelta = Infinity;
      for (const segment of series.segments) {
        if (!segment.length) continue;
        if (targetMs < segment[0][0] || targetMs > segment[segment.length - 1][0]) continue;
        let lo = 0;
        let hi = segment.length - 1;
        while (lo < hi) {
          const mid = Math.floor((lo + hi) / 2);
          if (segment[mid][0] < targetMs) lo = mid + 1;
          else hi = mid;
        }
        const index = Math.max(0, lo);
        const before = segment[Math.max(0, index - 1)];
        const after = segment[index];
        const chosen = Math.abs(before[0] - targetMs) <= Math.abs(after[0] - targetMs) ? before : after;
        const delta = Math.abs(chosen[0] - targetMs);
        if (delta < bestDelta) {
          best = chosen[1];
          bestDelta = delta;
        }
      }
      return best;
    }

    _hidePointer() {
      const wrap = this._root?.querySelector(".chart-wrap");
      if (!wrap) return;
      const tooltip = wrap.querySelector("[data-tooltip]");
      const crosshair = wrap.querySelector("[data-crosshair]");
      if (tooltip) tooltip.hidden = true;
      if (crosshair) crosshair.setAttribute("hidden", "");
    }

    getCardSize() { return 6; }
  }

  /* ------------------------------------------------------------------ */
  /* Moon + Sun details                                                  */
  /* ------------------------------------------------------------------ */

  const ASTRO_STYLE = `
    :host { display: block; }
    .astro {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
      gap: 12px;
    }
    .astro-tile {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 190px;
      padding: 16px;
      box-sizing: border-box;
      border-radius: var(--hk-radius);
      background: var(--hk-bg);
      box-shadow: var(--ha-card-box-shadow, none);
      color: var(--hk-text);
      overflow: hidden;
    }
    .astro-top { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .astro-icon {
      box-sizing: border-box;
      width: 38px;
      height: 38px;
      padding: 8px;
      flex: none;
      display: grid;
      place-items: center;
      border-radius: 12px;
      --mdc-icon-size: 22px;
    }
    .astro-icon.moon { color: var(--hk-indigo); background: color-mix(in srgb, var(--hk-indigo) 13%, transparent); }
    .astro-icon.sun { color: var(--hk-amber); background: color-mix(in srgb, var(--hk-amber) 14%, transparent); }
    .astro-copy { min-width: 0; }
    .eyebrow {
      color: var(--hk-muted);
      font-size: 11px;
      font-weight: 600;
      line-height: 1.2;
      letter-spacing: 0.02em;
    }
    .astro-title {
      margin-top: 2px;
      font-size: 16px;
      font-weight: 600;
      line-height: 1.2;
      letter-spacing: -0.02em;
      overflow-wrap: break-word;
    }
    .astro-desc {
      margin: 10px 0 0;
      color: var(--hk-muted);
      font-size: 12px;
      line-height: 1.35;
    }
    .phase-dots { display: flex; align-items: center; gap: 5px; margin-top: auto; padding-top: 14px; }
    .phase-dots i {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--hk-text) 16%, transparent);
      flex: none;
    }
    .phase-dots i.on { width: 9px; height: 9px; background: var(--hk-indigo); box-shadow: 0 0 0 3px color-mix(in srgb, var(--hk-indigo) 18%, transparent); }
    .solar-big {
      margin-top: 12px;
      font-size: 27px;
      line-height: 1;
      font-weight: 600;
      letter-spacing: -0.04em;
      font-variant-numeric: tabular-nums;
      color: var(--hk-amber);
    }
    .astro-tile.night .solar-big { color: var(--hk-indigo); }
    .solar-bar {
      position: relative;
      height: 6px;
      margin-top: 12px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--hk-text) 9%, transparent);
    }
    .solar-bar > i {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: linear-gradient(90deg, var(--hk-yellow), var(--hk-amber));
    }
    .astro-tile.night .solar-bar > i { background: linear-gradient(90deg, var(--hk-indigo), var(--hk-purple)); }
    .solar-bar > b {
      position: absolute;
      top: 50%;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      background: var(--hk-bg);
      border: 2.5px solid var(--hk-amber);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.14);
    }
    .astro-tile.night .solar-bar > b { border-color: var(--hk-indigo); }
    .solar-times {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 2px 8px;
      margin-top: 9px;
      color: var(--hk-muted);
      font-size: 11px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }
    .solar-times span { white-space: nowrap; }
    .astro-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      margin-top: auto;
      padding-top: 11px;
      color: var(--hk-muted);
      font-size: 11px;
      line-height: 1.3;
    }
    .astro-meta span:last-child { text-align: left; }
    @media (max-width: 360px) {
      .astro-tile { padding: 14px; min-height: 180px; }
      .astro-title { font-size: 15px; }
      .solar-big { font-size: 24px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .astro-tile { transition: none; }
    }
  `;

  class HomekitAstroCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = { moon_entity: "sensor.moon_phase", sun_entity: "sun.sun" };
      this._hass = null;
      this._built = false;
      this._signature = "";
      this._timer = 0;
    }

    setConfig(config) {
      this._config = { moon_entity: "sensor.moon_phase", sun_entity: "sun.sun", ...(config || {}) };
      this._signature = "";
      if (this._built) this._render();
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._built) return;
      const sig = this._makeSignature();
      if (sig !== this._signature) this._render();
    }

    connectedCallback() {
      if (this._built) return;
      this._built = true;
      const style = document.createElement("style");
      style.textContent = TOKENS + ASTRO_STYLE;
      this.shadowRoot.replaceChildren(style, document.createElement("div"));
      this._root = this.shadowRoot.lastElementChild;
      this._render();
      this._timer = setInterval(() => this._render(), 30000);
    }

    disconnectedCallback() {
      clearInterval(this._timer);
    }

    _makeSignature() {
      const h = this._hass;
      if (!h) return "";
      const moon = h.states[this._config.moon_entity];
      const sun = h.states[this._config.sun_entity];
      return JSON.stringify([
        moon?.state,
        sun?.state,
        sun?.attributes?.next_rising,
        sun?.attributes?.next_setting,
        Math.floor(Date.now() / 30000),
      ]);
    }

    _illumination() {
      const synodic = 29.530588853;
      const days = (Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
      const phase = ((days % synodic) + synodic) % synodic / synodic;
      return Math.round(((1 - Math.cos(2 * Math.PI * phase)) / 2) * 100);
    }

    _formatDuration(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return "Now";
      const total = Math.floor(ms / 60000);
      if (total < 1) return "<1 min";
      const days = Math.floor(total / 1440);
      const hours = Math.floor((total % 1440) / 60);
      const minutes = total % 60;
      if (days > 0) return `${days}d ${hours}h`;
      if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
      return `${minutes}m`;
    }

    _formatTime(value) {
      const ms = Date.parse(value);
      if (!Number.isFinite(ms)) return "—";
      try {
        return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      } catch {
        return "—";
      }
    }

    _moonHtml() {
      const state = this._hass?.states?.[this._config.moon_entity];
      if (!isAvailable(state)) {
        return `<section class="astro-tile"><div class="astro-top"><span class="astro-icon moon"><ha-icon icon="mdi:moon-new"></ha-icon></span><div class="astro-copy"><div class="eyebrow">Moon</div><div class="astro-title">Unavailable</div></div></div><p class="astro-desc">Moon phase data is not available.</p></section>`;
      }
      const index = Math.max(0, MOON_PHASES.findIndex((phase) => phase.key === state.state));
      const info = MOON_PHASES[index] || { label: String(state.state || "Moon").replace(/_/g, " "), icon: "mdi:moon-full", description: "" };
      const next = MOON_PHASES[(index + 1) % MOON_PHASES.length];
      const illum = this._illumination();
      const dots = MOON_PHASES.map((_, idx) => `<i${idx === index ? ` class="on"` : ""}></i>`).join("");
      return `<section class="astro-tile">
        <div class="astro-top">
          <span class="astro-icon moon"><ha-icon icon="${escapeHtml(info.icon)}"></ha-icon></span>
          <div class="astro-copy">
            <div class="eyebrow">Moon</div>
            <div class="astro-title">${escapeHtml(info.label)}</div>
          </div>
        </div>
        <p class="astro-desc">${escapeHtml(info.description)}</p>
        <div class="phase-dots" aria-label="Lunar cycle">${dots}</div>
        <div class="astro-meta"><span>${illum}% illuminated</span><span>Next: ${escapeHtml(next.label)}</span></div>
      </section>`;
    }

    _sunHtml() {
      const state = this._hass?.states?.[this._config.sun_entity];
      if (!isAvailable(state)) {
        return `<section class="astro-tile"><div class="astro-top"><span class="astro-icon sun"><ha-icon icon="mdi:white-balance-sunny"></ha-icon></span><div class="astro-copy"><div class="eyebrow">Sun</div><div class="astro-title">Unavailable</div></div></div><p class="astro-desc">Sun data is not available.</p></section>`;
      }
      const attrs = state.attributes || {};
      const now = Date.now();
      const up = state.state === "above_horizon";
      const rising = Date.parse(attrs.next_rising || "");
      const setting = Date.parse(attrs.next_setting || "");
      const nextEvent = up ? setting : rising;
      if (!Number.isFinite(nextEvent)) {
        return `<section class="astro-tile night">
          <div class="astro-top">
            <span class="astro-icon sun"><ha-icon icon="mdi:white-balance-sunny"></ha-icon></span>
            <div class="astro-copy">
              <div class="eyebrow">Sun</div>
              <div class="astro-title">Unavailable</div>
            </div>
          </div>
          <p class="astro-desc">Sunrise and sunset times are unavailable.</p>
        </section>`;
      }
      const countdown = this._formatDuration(nextEvent - now);
      let ratio = 0;
      let label = "Daylight";
      let metaRight = "";
      if (up && Number.isFinite(rising) && Number.isFinite(setting)) {
        const dayStart = rising - 86400000;
        const span = Math.max(1, setting - dayStart);
        ratio = clamp((now - dayStart) / span, 0, 1);
        label = `${Math.round(ratio * 100)}% daylight elapsed`;
      } else if (!up && Number.isFinite(rising) && Number.isFinite(setting)) {
        const nightStart = setting - 86400000;
        const span = Math.max(1, rising - nightStart);
        ratio = clamp((now - nightStart) / span, 0, 1);
        label = `${Math.round(ratio * 100)}% moonlight elapsed`;
        metaRight = "Night";
      }
      const elevation = Number(attrs.elevation);
      const azimuth = Number(attrs.azimuth);
      if (Number.isFinite(elevation)) metaRight = `${Math.round(elevation)}° elevation`;
      const aria = up ? "Sun is above the horizon" : "Sun is below the horizon";
      return `<section class="astro-tile${up ? "" : " night"}" aria-label="${aria}">
        <div class="astro-top">
          <span class="astro-icon sun"><ha-icon icon="${up ? "mdi:white-balance-sunny" : "mdi:weather-night"}"></ha-icon></span>
          <div class="astro-copy">
            <div class="eyebrow">Sun</div>
            <div class="astro-title">${up ? "Until sunset" : "Until sunrise"}</div>
          </div>
        </div>
        <div class="solar-big">${countdown}</div>
        <div class="solar-bar" role="img" aria-label="${label}">
          <i style="width:${Math.max(2, Math.round(ratio * 100))}%"></i>
          <b style="left:${clamp(ratio * 100, 2, 98).toFixed(1)}%"></b>
        </div>
        <div class="solar-times">
          <span>Sunrise ${escapeHtml(this._formatTime(attrs.next_rising))}</span>
          <span>Sunset ${escapeHtml(this._formatTime(attrs.next_setting))}</span>
        </div>
        <div class="astro-meta"><span>${label}</span><span>${escapeHtml(metaRight || (Number.isFinite(azimuth) ? `${Math.round(azimuth)}° azimuth` : ""))}</span></div>
      </section>`;
    }

    _render() {
      if (!this._root || !this._config) return;
      this._root.innerHTML = `<div class="astro">${this._moonHtml()}${this._sunHtml()}</div>`;
      this._signature = this._makeSignature();
    }

    getCardSize() { return 3; }
  }

  const cards = [
    [ROOMS_TAG, HomekitRoomsCard, "HomeKit Rooms Card", "Floor-grouped Apple Home room tiles."],
    [ASTRO_TAG, HomekitAstroCard, "HomeKit Moon & Sun Card", "Apple Weather-style moon phase and daylight tiles."],
    [CAMERAS_TAG, HomekitCameraCard, "HomeKit Cameras Card", "Responsive camera tiles with status overlays."],
    [ALARM_TAG, HomekitAlarmCard, "HomeKit Alarm Card", "Apple Home alarm control with readiness summary."],
    [MARKDOWN_TAG, HomekitMarkdownCard, "HomeKit Markdown Card", "Apple-styled Jinja markdown and info cards."],
    [HISTORY_TAG, HomekitHistoryCard, "HomeKit History Card", "Interactive SVG history chart."],
  ];
  window.customCards = window.customCards || [];
  for (const [tag, cls, name, description] of cards) {
    if (!customElements.get(tag)) customElements.define(tag, cls);
    if (!window.customCards.some((card) => card.type === tag)) {
      window.customCards.push({ type: tag, name, description, preview: false });
    }
  }
})();
