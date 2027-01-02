/* Dynamic room activity and history card for Home Assistant.
 *
 * homekit-activity-card
 *   Discovers entities per area, renders an activity timeline from
 *   logbook/get_events and an interactive numeric history chart from
 *   history/history_during_period. Supports room, entity, and range deep
 *   links via ?room=, ?entity=, ?range=.
 */
import {
  displayDeviceName,
  displayEntityName,
  getDisplayLabels,
  onDisplayLabels,
} from "/local/community/shared/display-labels.js";

(() => {
  const TAG = "homekit-activity-card";
  const ROOM_ORDER = [
    "entrance",
    "office",
    "garage",
    "hobby_room",
    "guest_bedroom_g",
    "guest_washroom_l",
    "living_room_g",
    "living_room",
    "dining_room",
    "bedroom",
    "master_washroom",
    "guest_washroom",
    "guest_bedroom_u",
    "gaming_room",
  ];
  const ROOM_RANK = new Map(ROOM_ORDER.map((id, index) => [id, index]));
  const RANGES = [
    { id: "15m", label: "15m", ms: 15 * 60 * 1000 },
    { id: "30m", label: "30m", ms: 30 * 60 * 1000 },
    { id: "1h", label: "1h", ms: 60 * 60 * 1000 },
    { id: "1d", label: "1d", ms: 24 * 60 * 60 * 1000 },
    { id: "1w", label: "1w", ms: 7 * 24 * 60 * 60 * 1000 },
    { id: "1m", label: "1m", ms: 30 * 24 * 60 * 60 * 1000 },
  ];
  const ACTIVITY_DOMAINS = new Set([
    "light",
    "switch",
    "fan",
    "climate",
    "cover",
    "lock",
    "binary_sensor",
    "media_player",
    "vacuum",
    "input_boolean",
    "automation",
    "script",
    "scene",
    "camera",
    "event",
    "sensor",
  ]);
  const DOMAIN_ICONS = {
    light: "mdi:lightbulb",
    switch: "mdi:power-socket",
    fan: "mdi:fan",
    climate: "mdi:thermostat",
    cover: "mdi:garage",
    lock: "mdi:lock",
    binary_sensor: "mdi:checkbox-blank-circle-outline",
    sensor: "mdi:gauge",
    number: "mdi:numeric",
    input_number: "mdi:numeric",
    media_player: "mdi:speaker",
    vacuum: "mdi:robot-vacuum",
    input_boolean: "mdi:toggle-switch",
    automation: "mdi:robot",
    script: "mdi:script-text",
    scene: "mdi:palette",
    camera: "mdi:cctv",
    event: "mdi:gesture-tap-button",
  };
  const DOMAIN_LABELS = {
    light: "Light",
    switch: "Switch",
    fan: "Fan",
    climate: "Climate",
    cover: "Cover",
    lock: "Lock",
    binary_sensor: "Binary sensor",
    sensor: "Sensor",
    number: "Number",
    input_number: "Number",
    media_player: "Media",
    vacuum: "Vacuum",
    input_boolean: "Helper",
    automation: "Automation",
    script: "Script",
    scene: "Scene",
    camera: "Camera",
    event: "Button",
  };
  const COLORS = [
    "var(--hk-blue, #0a84ff)",
    "var(--hk-orange, #ff9f0a)",
    "var(--hk-green, #34c759)",
    "var(--hk-purple, #bf5af2)",
    "var(--hk-cyan, #64d2ff)",
    "var(--hk-red, #ff453a)",
    "var(--hk-yellow, #ffd60a)",
    "var(--hk-teal, #40c8e0)",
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

  const titleCase = (value) =>
    String(value ?? "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase());

  const isAvailable = (state) =>
    !!state && state.state !== "unavailable" && state.state !== "unknown";

  const roomRank = (area) => {
    const rank = ROOM_RANK.get(area?.area_id);
    return rank === undefined ? Number.MAX_SAFE_INTEGER : rank;
  };

  const compareRooms = (a, b) => {
    const diff = roomRank(a) - roomRank(b);
    if (diff) return diff;
    return String(a?.name || "").localeCompare(String(b?.name || ""));
  };

  class HomekitActivityCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = { default_range: "1d", title: "Activity" };
      this._hass = null;
      this._built = false;
      this._initialized = false;
      this._loadingKey = "";
      this._loadedKey = "";
      this._token = 0;
      this._selectedRoom = "";
      this._selectedRange = "1d";
      this._selectedDevice = "";
      this._focusEntity = "";
      this._eventLimit = 12;
      this._eventPageSize = 20;
      this._devices = [];
      this._activityIds = [];
      this._numericIds = [];
      this._logbook = [];
      this._historySeries = [];
      this._visibleSeries = new Set();
      this._error = "";
      this._chartMeta = null;
      this._narrow = null;
      this._resizeObserver = null;
      this._labels = getDisplayLabels();
      this._labelsOff = null;
      this._style = document.createElement("style");
      this._style.textContent = this._styles();
      this._onClick = (event) => this._handleClick(event);
      this._onMove = (event) => this._showPointer(event);
      this._onLeave = () => this._hidePointer();
    }

    _styles() {
      return `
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
          --hk-radius: var(--ha-card-border-radius, 22px);
          --hk-font: var(--ha-font-family-body, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif);
          display: block;
          min-width: 0;
          color: var(--hk-text);
          font-family: var(--hk-font);
          -webkit-tap-highlight-color: transparent;
          container-type: inline-size;
        }
        ha-card {
          background: transparent;
          border: 0;
          border-radius: 0;
          box-shadow: none;
          -webkit-backdrop-filter: none;
          backdrop-filter: none;
          color: var(--hk-text);
          font-family: var(--hk-font);
          overflow: visible;
        }
        .wrap { padding: 20px 22px 22px; }
        .top { display: flex; align-items: flex-start; gap: 12px; }
        .head-icon {
          box-sizing: border-box;
          width: 40px;
          height: 40px;
          padding: 9px;
          display: grid;
          place-items: center;
          flex: none;
          border-radius: 13px;
          color: var(--hk-blue);
          background: color-mix(in srgb, var(--hk-blue) 15%, transparent);
          --mdc-icon-size: 22px;
        }
        .heading { flex: 1; min-width: 0; }
        .title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        h2 { margin: 0; font-size: 20px; line-height: 1.15; font-weight: 650; letter-spacing: -0.025em; }
        .sub { margin-top: 3px; color: var(--hk-muted); font-size: 12px; line-height: 1.35; }
        .top-actions { display: flex; gap: 8px; align-items: center; flex: none; }
        .icon-btn {
          appearance: none;
          border: 1px solid var(--hk-line);
          background: var(--hk-surface);
          color: var(--hk-text);
          width: 34px;
          height: 34px;
          padding: 0;
          border-radius: 11px;
          display: grid;
          place-items: center;
          cursor: pointer;
          transition: background-color 150ms ease, transform 150ms ease;
          --mdc-icon-size: 18px;
        }
        .icon-btn:hover { background: var(--hk-surface-strong); }
        .icon-btn:active { transform: scale(0.96); }
        .controls { display: grid; gap: 8px; margin-top: 14px; }
        .control-row { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
        .room-groups { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: 1; }
        .floor-group { display: flex; align-items: flex-start; gap: 7px; min-width: 0; }
        .floor-label {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          flex: none;
          min-width: 48px;
          padding-top: 5px;
          color: var(--hk-muted);
          font-size: 9.5px;
          font-weight: 700;
          letter-spacing: 0.07em;
          line-height: 1.2;
          text-transform: uppercase;
        }
        .floor-label ha-icon { --mdc-icon-size: 13px; }
        .control-label {
          flex: none;
          width: 48px;
          padding-top: 5px;
          color: var(--hk-muted);
          font-size: 9.5px;
          font-weight: 700;
          letter-spacing: 0.07em;
          text-transform: uppercase;
        }
        .chips { display: flex; flex-wrap: wrap; gap: 5px; min-width: 0; }
        .chip {
          appearance: none;
          border: 1px solid var(--hk-line);
          background: var(--hk-surface);
          color: var(--hk-text);
          min-height: 27px;
          padding: 4px 8px;
          border-radius: 999px;
          font: inherit;
          font-size: 11px;
          font-weight: 560;
          line-height: 1.2;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          cursor: pointer;
          transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease, transform 150ms ease;
        }
        .chip:hover { background: var(--hk-surface-strong); }
        .chip:active { transform: scale(0.97); }
        .chip[aria-pressed="true"] {
          color: var(--hk-blue);
          border-color: color-mix(in srgb, var(--hk-blue) 48%, transparent);
          background: color-mix(in srgb, var(--hk-blue) 14%, transparent);
        }
        .chip ha-icon { --mdc-icon-size: 14px; flex: none; }
        .chip .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--hk-muted); flex: none; }
        .chip .dot[data-on="true"] { background: var(--hk-green); }
        .chip .dot[data-warn="true"] { background: var(--hk-amber); }
        .chip .dot[data-bad="true"] { background: var(--hk-red); }
        .chip b { font-weight: 600; color: var(--hk-muted); font-variant-numeric: tabular-nums; }
        .panel {
          margin-top: 14px;
          border: 1px solid var(--hk-line);
          border-radius: 18px;
          background: color-mix(in srgb, var(--hk-text) 4%, transparent);
          padding: 14px;
          min-width: 0;
        }
        .panel-head { display: flex; align-items: center; gap: 7px; margin-bottom: 10px; }
        .panel-icon { color: var(--hk-muted); --mdc-icon-size: 17px; }
        .panel-title { margin: 0; font-size: 11.5px; line-height: 1.2; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--hk-muted); }
        .panel-meta { margin-left: auto; font-size: 10.5px; color: var(--hk-muted); white-space: nowrap; }
        .chart-wrap { position: relative; min-height: 150px; }
        svg.chart { display: block; width: 100%; height: auto; max-height: 300px; overflow: visible; }
        .grid-line { stroke: var(--hk-line); stroke-width: 1; }
        .axis-label { fill: var(--hk-muted); font-size: 10px; font-weight: 500; font-variant-numeric: tabular-nums; }
        .series-line { fill: none; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
        .series-dot { stroke: var(--hk-bg); stroke-width: 2; }
        .crosshair { stroke: var(--hk-muted); stroke-width: 1; stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; pointer-events: none; }
        .tooltip {
          position: absolute;
          z-index: 4;
          top: 2px;
          min-width: 130px;
          max-width: 240px;
          padding: 9px 11px;
          border-radius: 13px;
          background: color-mix(in srgb, var(--hk-bg) 92%, transparent);
          -webkit-backdrop-filter: blur(18px) saturate(1.3);
          backdrop-filter: blur(18px) saturate(1.3);
          box-shadow: 0 6px 22px rgba(0, 0, 0, 0.16), 0 0 0 1px var(--hk-line);
          pointer-events: none;
          font-size: 12px;
        }
        .tooltip[hidden] { display: none; }
        .tip-time { color: var(--hk-muted); font-size: 11px; font-weight: 500; margin-bottom: 5px; }
        .tip-row { display: flex; align-items: center; gap: 6px; margin-top: 3px; }
        .tip-row i { width: 7px; height: 7px; border-radius: 50%; flex: none; }
        .tip-row span { color: var(--hk-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tip-row b { margin-left: auto; font-weight: 650; font-variant-numeric: tabular-nums; }
        .legend { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
        .legend .chip[aria-pressed="false"] { opacity: 0.44; }
        .legend .chip i { width: 8px; height: 8px; border-radius: 50%; flex: none; }
        .events { display: grid; gap: 1px; }
        .day-head {
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 8px 0 3px;
          color: var(--hk-muted);
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
        }
        .day-head:first-child { margin-top: 0; }
        .day-head::after { content: ""; height: 1px; flex: 1; background: var(--hk-line); }
        .event {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 6px 7px;
          border-radius: 11px;
          min-width: 0;
        }
        .event:hover { background: var(--hk-surface); }
        .event-icon {
          flex: none;
          width: 28px;
          height: 28px;
          display: grid;
          place-items: center;
          border-radius: 9px;
          color: var(--hk-muted);
          background: var(--hk-surface);
          --mdc-icon-size: 15px;
        }
        .event-icon[data-tone="on"] { color: var(--hk-green); background: color-mix(in srgb, var(--hk-green) 12%, transparent); }
        .event-icon[data-tone="alert"] { color: var(--hk-amber); background: color-mix(in srgb, var(--hk-amber) 13%, transparent); }
        .event-icon[data-tone="bad"] { color: var(--hk-red); background: color-mix(in srgb, var(--hk-red) 13%, transparent); }
        .event-icon[data-tone="active"] { color: var(--hk-blue); background: color-mix(in srgb, var(--hk-blue) 13%, transparent); }
        .event-time {
          width: 62px;
          flex: none;
          color: var(--hk-muted);
          font-size: 10.5px;
          line-height: 1.4;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .event-copy { min-width: 0; flex: 1; }
        .event-line { display: flex; align-items: center; gap: 7px; min-width: 0; }
        .event-name {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 12.5px;
          font-weight: 620;
          line-height: 1.35;
        }
        .event-state {
          flex: none;
          padding: 2px 6px;
          border-radius: 999px;
          background: var(--hk-surface);
          color: var(--hk-muted);
          font-size: 9.5px;
          font-weight: 650;
          line-height: 1.2;
          white-space: nowrap;
        }
        .event-state[data-tone="on"] { color: var(--hk-green); background: color-mix(in srgb, var(--hk-green) 12%, transparent); }
        .event-state[data-tone="alert"] { color: var(--hk-amber); background: color-mix(in srgb, var(--hk-amber) 13%, transparent); }
        .event-state[data-tone="bad"] { color: var(--hk-red); background: color-mix(in srgb, var(--hk-red) 13%, transparent); }
        .event-state[data-tone="active"] { color: var(--hk-blue); background: color-mix(in srgb, var(--hk-blue) 12%, transparent); }
        .event-message { margin-top: 1px; color: var(--hk-muted); font-size: 11px; line-height: 1.35; overflow-wrap: anywhere; }
        .show-more {
          appearance: none;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          width: 100%;
          min-height: 32px;
          margin-top: 9px;
          border: 1px solid var(--hk-line);
          border-radius: 11px;
          background: var(--hk-surface);
          color: var(--hk-muted);
          font: inherit;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          --mdc-icon-size: 16px;
        }
        .show-more:hover { background: var(--hk-surface-strong); color: var(--hk-text); }
        .empty, .status, .error {
          padding: 16px 8px;
          text-align: center;
          color: var(--hk-muted);
          font-size: 12px;
          line-height: 1.45;
        }
        .error {
          color: var(--hk-red);
          background: color-mix(in srgb, var(--hk-red) 9%, transparent);
          border-radius: 12px;
          padding: 10px 12px;
        }
        .loading-dots { display: inline-flex; gap: 3px; margin-left: 4px; vertical-align: middle; }
        .loading-dots i { width: 4px; height: 4px; border-radius: 50%; background: var(--hk-muted); animation: hk-bounce 1s infinite ease-in-out; }
        .loading-dots i:nth-child(2) { animation-delay: 0.15s; }
        .loading-dots i:nth-child(3) { animation-delay: 0.3s; }
        @keyframes hk-bounce { 0%, 80%, 100% { opacity: 0.3; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-2px); } }
        @media (max-width: 620px) {
          .wrap { padding: 14px 12px 16px; }
          .top { gap: 10px; }
          .head-icon { width: 36px; height: 36px; padding: 8px; border-radius: 12px; --mdc-icon-size: 20px; }
          .control-label { width: 100%; padding-top: 0; }
          .control-row { flex-direction: column; gap: 5px; align-items: stretch; }
          .room-groups { gap: 4px; width: 100%; }
          .floor-group { flex-direction: row; gap: 6px; width: 100%; }
          .control-row > .chips { width: 100%; }
          .floor-label { min-width: 42px; padding-top: 5px; }
          .floor-group .chips,
          .control-row:last-child .chips {
            flex-wrap: nowrap;
            overflow-x: auto;
            padding-bottom: 2px;
            scrollbar-width: none;
            -ms-overflow-style: none;
          }
          .floor-group .chips::-webkit-scrollbar,
          .control-row:last-child .chips::-webkit-scrollbar { display: none; }
          .floor-group .chip,
          .control-row:last-child .chip { flex: none; }
          .event { gap: 7px; padding: 6px 4px; }
          .event-icon { width: 26px; height: 26px; border-radius: 8px; --mdc-icon-size: 14px; }
          .event-time { width: 52px; font-size: 10px; }
          .event-name { font-size: 12px; }
          .panel { padding: 11px; border-radius: 16px; }
          h2 { font-size: 18px; }
          .sub { font-size: 11px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .chip, .icon-btn { transition: none; }
          .loading-dots i { animation: none; }
        }
      `;
    }

    setConfig(config) {
      this._config = {
        title: "Activity",
        default_range: "1d",
        event_limit: 12,
        ...(config || {}),
      };
      this._eventLimit = Math.max(1, Number(this._config.event_limit) || 12);
      if (this._built && this._hass) {
        this._initialized = false;
        this._initFromHass(true);
      }
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._built) return;
      if (!this._initialized) this._initFromHass();
    }

    connectedCallback() {
      if (this._built) return;
      this._built = true;
      this.shadowRoot.replaceChildren(this._style, document.createElement("div"));
      this._root = this.shadowRoot.lastElementChild;
      this._root.addEventListener("click", this._onClick);
      if (typeof ResizeObserver === "function") {
        this._resizeObserver = new ResizeObserver((entries) => {
          const width = entries[0]?.contentRect?.width || 0;
          if (width <= 0) return;
          const narrow = width <= 520;
          if (narrow === this._narrow) return;
          this._narrow = narrow;
          if (this._built && this._initialized) this._render();
        });
        this._resizeObserver.observe(this);
      }
      if (!this._labelsOff) {
        this._labelsOff = onDisplayLabels(() => {
          this._labels = getDisplayLabels();
          this._applyDisplayLabels();
        });
      }
      if (this._hass) this._initFromHass();
    }

    disconnectedCallback() {
      this._token++;
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      if (this._labelsOff) {
        this._labelsOff();
        this._labelsOff = null;
      }
    }

    _orderedFloors() {
      const areas = Object.values(this._hass?.areas || {}).sort(compareRooms);
      const floors = Object.values(this._hass?.floors || {});
      if (!floors.length) {
        return areas.length
          ? [{ id: "", name: "", icon: "mdi:home-outline", level: 0, areas }]
          : [];
      }
      const floorLevel = (floor) => {
        const id = String(floor?.floor_id || "").toLowerCase();
        const name = String(floor?.name || "").toLowerCase();
        if (id === "downstairs" || name === "ground" || name.startsWith("ground ")) return -2;
        if (id === "upstairs" || name === "upper" || name.startsWith("upper ")) return -1;
        const level = Number(floor?.level);
        return Number.isFinite(level) ? level : Number.MAX_SAFE_INTEGER;
      };
      const sorted = floors.slice().sort((a, b) => {
        const diff = floorLevel(a) - floorLevel(b);
        if (diff) return diff;
        return String(a?.name || "").localeCompare(String(b?.name || ""));
      });
      const result = [];
      const assigned = new Set();
      for (const floor of sorted) {
        const list = areas.filter((area) => area.floor_id === floor.floor_id);
        if (!list.length) continue;
        list.forEach((area) => assigned.add(area.area_id));
        result.push({
          id: floor.floor_id,
          name: floor.name || "Floor",
          icon: floor.icon || "mdi:home-floor-0",
          level: floorLevel(floor),
          areas: list,
        });
      }
      const unassigned = areas.filter((area) => !assigned.has(area.area_id));
      if (unassigned.length) {
        result.push({
          id: "__unassigned",
          name: "Other",
          icon: "mdi:home-outline",
          level: Number.MAX_SAFE_INTEGER,
          areas: unassigned,
        });
      }
      return result;
    }

    _orderedAreas() {
      return this._orderedFloors().flatMap((floor) => floor.areas);
    }

    _entityArea(entityId) {
      const hass = this._hass;
      const reg = hass?.entities?.[entityId];
      if (reg?.area_id) return reg.area_id;
      const device = reg?.device_id ? hass?.devices?.[reg.device_id] : null;
      if (!device) return null;
      if (device.area_id) return device.area_id;
      const seen = new Set();
      let parent = device;
      while (parent && !parent.area_id && parent.parent_device_id && !seen.has(parent.id)) {
        seen.add(parent.id);
        parent = hass.devices?.[parent.parent_device_id];
      }
      return parent?.area_id || null;
    }

    _initFromHass(force = false) {
      if (!this._hass || (this._initialized && !force)) return;
      const areas = this._orderedAreas();
      if (!areas.length) return;
      const params = new URLSearchParams(window.location.search);
      const wantedRoom = params.get("room");
      const wantedEntity = params.get("entity");
      const wantedRange = params.get("range");
      let room = areas.some((area) => area.area_id === wantedRoom) ? wantedRoom : "";
      if (!room && wantedEntity) room = this._entityArea(wantedEntity) || "";
      if (!room) room = areas[0].area_id;
      const range = RANGES.some((item) => item.id === wantedRange)
        ? wantedRange
        : RANGES.some((item) => item.id === this._config.default_range)
          ? this._config.default_range
          : "1d";
      const entityArea = wantedEntity ? this._entityArea(wantedEntity) : null;
      this._selectedRoom = room;
      this._selectedRange = range;
      this._eventLimit = Math.max(1, Number(this._config.event_limit) || 12);
      this._selectedDevice = "";
      this._focusEntity = "";
      if (wantedEntity && entityArea === room) {
        const deviceId = this._hass?.entities?.[wantedEntity]?.device_id;
        if (deviceId && this._roomDevices(room).some((device) => device.id === deviceId)) {
          this._selectedDevice = deviceId;
          this._focusEntity = wantedEntity;
        }
      }
      this._initialized = true;
      this._loadedKey = "";
      this._load();
    }

    _applyDisplayLabels() {
      if (!this._built || !this._initialized || !this._hass) return;
      this._devices = this._roomDevices(this._selectedRoom);
      if (!this._devices.some((device) => device.id === this._selectedDevice)) {
        this._selectedDevice = "";
      }
      for (const series of this._historySeries) {
        series.name = this._chartLabel(series.entity);
      }
      this._render();
    }

    _rangeDef(id = this._selectedRange) {
      return RANGES.find((item) => item.id === id) || RANGES[3];
    }

    _roomDevices(roomId) {
      const hass = this._hass;
      const items = new Map();
      for (const [entityId, reg] of Object.entries(hass?.entities || {})) {
        const deviceId = reg?.device_id;
        if (!deviceId) continue;
        if (reg?.hidden_by || reg?.disabled_by) continue;
        if (reg?.entity_category === "diagnostic" || reg?.entity_category === "config") continue;
        if (this._entityArea(entityId) !== roomId) continue;
        const state = hass.states?.[entityId];
        if (!state) continue;
        const domain = entityId.split(".")[0];
        const unit = state.attributes?.unit_of_measurement;
        const numeric =
          ["sensor", "number", "input_number"].includes(domain) &&
          Number.isFinite(Number(state.state)) &&
          Boolean(unit);
        if (!numeric && !ACTIVITY_DOMAINS.has(domain)) continue;
        let item = items.get(deviceId);
        if (!item) {
          item = {
            id: deviceId,
            device: hass.devices?.[deviceId] || {},
            entities: [],
            numericIds: [],
            activityIds: [],
          };
          items.set(deviceId, item);
        }
        item.entities.push({ entityId, numeric, domain, state, reg });
        if (numeric) item.numericIds.push(entityId);
        else item.activityIds.push(entityId);
      }
      const devices = [...items.values()];
      for (const item of devices) {
        const dev = item.device;
        item.entities.sort((a, b) => {
          if (a.numeric !== b.numeric) return a.numeric ? 1 : -1;
          return this._entityName(a.entityId).localeCompare(this._entityName(b.entityId));
        });
        const fallback =
          item.entities[0]?.state?.attributes?.friendly_name ||
          item.entities[0]?.entityId ||
          "Device";
        item.name = displayDeviceName(
          item.id,
          dev.name_by_user || dev.name || fallback,
          true,
        );
        const model = String(dev.model || "").trim();
        const manufacturer = String(dev.manufacturer || "").trim();
        const modelUsable =
          model && model.toLowerCase() !== "none" && !/[\\/]/.test(model);
        const domains = [...new Set(item.entities.map((entry) => entry.domain))];
        item.typeLabel = modelUsable
          ? model
          : manufacturer && manufacturer.toLowerCase() !== "none"
            ? manufacturer
            : domains.map((domain) => DOMAIN_LABELS[domain] || titleCase(domain)).join(" / ") ||
              "Device";
        const primary =
          item.entities.find((entry) => !entry.numeric) || item.entities[0];
        item.icon = primary
          ? this._entityIcon(primary.entityId)
          : "mdi:devices";
        item.hasActivity = item.activityIds.length > 0;
      }
      devices.sort((a, b) => {
        if (a.hasActivity !== b.hasActivity) return a.hasActivity ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      const nameCounts = new Map();
      for (const item of devices) {
        const key = item.name.trim().toLowerCase();
        nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
      }
      for (const item of devices) {
        const key = item.name.trim().toLowerCase();
        item.label =
          nameCounts.get(key) > 1 ? `${item.name} · ${item.typeLabel}` : item.name;
      }
      return devices;
    }

    _roomEntityIds(roomId) {
      return this._roomDevices(roomId).flatMap((device) =>
        device.entities.map((entry) => ({
          entityId: entry.entityId,
          numeric: entry.numeric,
        })),
      );
    }

    _entityName(entityId) {
      const hass = this._hass;
      const reg = hass?.entities?.[entityId];
      const device = reg?.device_id ? hass?.devices?.[reg.device_id] : null;
      return (
        hass?.states?.[entityId]?.attributes?.friendly_name ||
        reg?.name ||
        device?.name_by_user ||
        device?.name ||
        entityId
      );
    }

    _chartLabel(entityId) {
      const hass = this._hass;
      const full = String(this._entityName(entityId) || entityId);
      const reg = hass?.entities?.[entityId];
      const dev = reg?.device_id ? hass?.devices?.[reg.device_id] : null;
      const deviceName = String(dev?.name_by_user || dev?.name || "").trim();
      const areaId = reg?.area_id || dev?.area_id || "";
      const areaName = String(hass?.areas?.[areaId]?.name || "").trim();

      let suffix = full;
      if (deviceName) {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const lower = suffix.toLowerCase();
          const prefix = deviceName.toLowerCase();
          if (lower === prefix) {
            suffix = "";
            break;
          }
          if (lower.startsWith(`${prefix} `)) {
            suffix = suffix.slice(deviceName.length + 1).trim();
          } else {
            break;
          }
        }
      }

      let shortDevice = displayDeviceName(reg?.device_id || "", "", true);
      if (!shortDevice) {
        shortDevice = deviceName;
        const room = areaName
          .replace(/\s*\[[^\]]+\]\s*$/, "")
          .replace(/^(?:Upper|Lower|Ground)\s+/i, "")
          .trim();
        if (shortDevice && room) {
          const escaped = room.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const prefix = new RegExp(
            `^(?:(?:Upper|Lower|Ground|Ground Floor|Main)\\s+)?${escaped}\\s+`,
            "i",
          );
          shortDevice = shortDevice.replace(prefix, "").trim();
        }
        shortDevice = shortDevice.replace(
          /^[A-Z0-9][A-Z0-9_-]*\d[A-Z0-9_-]*\s+/i,
          "",
        ).trim() || shortDevice;
      }
      if (!shortDevice) shortDevice = deviceName;

      if (!suffix) return shortDevice || full;
      if (!shortDevice) return suffix;
      return `${shortDevice} · ${suffix}`;
    }

    _entityIcon(entityId) {
      const hass = this._hass;
      const reg = hass?.entities?.[entityId];
      const state = hass?.states?.[entityId];
      return (
        reg?.icon ||
        state?.attributes?.icon ||
        DOMAIN_ICONS[entityId.split(".")[0]] ||
        "mdi:devices"
      );
    }

    _defaultVisibleSeries(ids = this._numericIds) {
      if (!ids.length) return new Set();
      const first = ids[0];
      const firstUnit = this._hass?.states?.[first]?.attributes?.unit_of_measurement || "";
      const sameUnit = ids.filter(
        (id) => (this._hass?.states?.[id]?.attributes?.unit_of_measurement || "") === firstUnit,
      );
      return new Set(sameUnit.length ? sameUnit : [first]);
    }

    _formatEntityState(entityId, raw) {
      const state = this._hass?.states?.[entityId];
      if (state && typeof this._hass?.formatEntityState === "function") {
        try {
          return this._hass.formatEntityState({ ...state, state: raw });
        } catch (_) {
          /* fall through */
        }
      }
      return titleCase(String(raw ?? "—").replace(/_/g, " "));
    }

    _stateDot(entityId) {
      const state = this._hass?.states?.[entityId];
      if (!isAvailable(state)) return { on: false, warn: false, bad: true };
      const raw = String(state.state).toLowerCase();
      const bad = ["unlocked", "open", "jammed", "on"].includes(raw) && /(lock|cover|door|window|moisture)/.test(entityId);
      const warn = ["unlocked", "open", "jammed", "opening", "closing"].includes(raw);
      const on = ["on", "playing", "heat", "cool", "heat_cool", "auto"].includes(raw);
      return { on, warn, bad };
    }

    _updateUrl() {
      const url = new URL(window.location.href);
      url.searchParams.set("room", this._selectedRoom);
      url.searchParams.set("range", this._selectedRange);
      if (this._focusEntity) url.searchParams.set("entity", this._focusEntity);
      else url.searchParams.delete("entity");
      window.history.replaceState(window.history.state, "", url.toString());
    }

    _handleClick(event) {
      const button = event.target.closest?.("button[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      if (action === "room") {
        const room = button.dataset.room || "";
        if (!room || room === this._selectedRoom) return;
        this._selectedRoom = room;
        this._selectedDevice = "";
        this._focusEntity = "";
        this._eventLimit = Math.max(1, Number(this._config.event_limit) || 12);
        this._loadedKey = "";
        this._updateUrl();
        this._load();
        return;
      }
      if (action === "range") {
        const range = button.dataset.range || "";
        if (!range || range === this._selectedRange) return;
        this._selectedRange = range;
        this._eventLimit = Math.max(1, Number(this._config.event_limit) || 12);
        this._loadedKey = "";
        this._updateUrl();
        this._load();
        return;
      }
      if (action === "device") {
        const deviceId = button.dataset.device || "";
        if (!deviceId || deviceId === this._selectedDevice) {
          this._selectedDevice = "";
          this._focusEntity = "";
        } else {
          this._selectedDevice = deviceId;
          this._focusEntity = "";
        }
        this._eventLimit = Math.max(1, Number(this._config.event_limit) || 12);
        const selected = this._devices.find((device) => device.id === this._selectedDevice);
        this._visibleSeries = this._defaultVisibleSeries(
          selected ? selected.numericIds : this._numericIds,
        );
        this._updateUrl();
        this._render();
        return;
      }
      if (action === "more-events") {
        this._eventLimit += this._eventPageSize;
        this._render();
        return;
      }
      if (action === "legend") {
        const entity = button.dataset.entity || "";
        if (!entity) return;
        if (this._visibleSeries.has(entity)) {
          this._visibleSeries.delete(entity);
        } else {
          const unit = this._hass?.states?.[entity]?.attributes?.unit_of_measurement || "";
          const existingUnits = new Set(
            [...this._visibleSeries].map(
              (id) => this._hass?.states?.[id]?.attributes?.unit_of_measurement || "",
            ),
          );
          if (existingUnits.size && !existingUnits.has(unit)) {
            this._visibleSeries.clear();
          }
          this._visibleSeries.add(entity);
        }
        this._render();
        return;
      }
      if (action === "refresh") {
        this._eventLimit = Math.max(1, Number(this._config.event_limit) || 12);
        this._loadedKey = "";
        this._load();
      }
    }

    _load() {
      if (!this._hass || !this._selectedRoom) return;
      const hass = this._hass;
      const room = this._selectedRoom;
      const range = this._rangeDef();
      const key = `${room}|${range.id}`;
      const devices = this._roomDevices(room);
      this._devices = devices;
      const entities = devices.flatMap((device) =>
        device.entities.map((entry) => ({
          entityId: entry.entityId,
          numeric: entry.numeric,
        })),
      );
      this._activityIds = entities.filter((item) => !item.numeric).map((item) => item.entityId);
      this._numericIds = entities.filter((item) => item.numeric).map((item) => item.entityId);
      const selected = devices.find((device) => device.id === this._selectedDevice);
      if (!selected) this._selectedDevice = "";
      if (
        this._focusEntity &&
        (!selected || !selected.entities.some((entry) => entry.entityId === this._focusEntity))
      ) {
        this._focusEntity = "";
      }
      if (this._focusEntity && this._numericIds.includes(this._focusEntity)) {
        this._visibleSeries = new Set([this._focusEntity]);
      } else {
        this._visibleSeries = this._defaultVisibleSeries(
          selected ? selected.numericIds : this._numericIds,
        );
      }
      const token = ++this._token;
      this._loadingKey = key;
      this._error = "";
      this._logbook = [];
      this._historySeries = [];
      this._render();
      if (!this._activityIds.length && !this._numericIds.length) {
        this._loadedKey = key;
        this._loadingKey = "";
        this._render();
        return;
      }
      const end = new Date();
      const start = new Date(end.getTime() - range.ms);
      const calls = [];
      if (this._activityIds.length) {
        calls.push(
          hass.callWS({
            type: "logbook/get_events",
            start_time: start.toISOString(),
            end_time: end.toISOString(),
            entity_ids: this._activityIds,
          }),
        );
      } else {
        calls.push(Promise.resolve([]));
      }
      if (this._numericIds.length) {
        calls.push(
          hass.callWS({
            type: "history/history_during_period",
            start_time: start.toISOString(),
            end_time: end.toISOString(),
            entity_ids: this._numericIds,
            minimal_response: true,
            no_attributes: true,
            significant_changes_only: false,
          }),
        );
      } else {
        calls.push(Promise.resolve({}));
      }
      Promise.all(calls)
        .then(([logbook, history]) => {
          if (token !== this._token) return;
          this._logbook = Array.isArray(logbook) ? logbook : [];
          const startMs = start.getTime();
          const endMs = end.getTime();
          this._historySeries = this._numericIds.map((entityId, index) => {
            const raw = Array.isArray(history)
              ? Array.isArray(history[index])
                ? history[index]
                : []
              : Array.isArray(history?.[entityId])
                ? history[entityId]
                : [];
            const fullName = this._entityName(entityId);
            return {
              entity: entityId,
              name: this._chartLabel(entityId),
              fullName,
              color: COLORS[index % COLORS.length],
              unit: hass.states?.[entityId]?.attributes?.unit_of_measurement || "",
              segments: this._preparePoints(raw, startMs, endMs),
            };
          });
          this._loadedKey = key;
          this._loadingKey = "";
          this._error = "";
          this._render();
        })
        .catch((error) => {
          if (token !== this._token) return;
          console.warn("homekit-activity-card: activity load failed", error);
          this._loadingKey = "";
          this._loadedKey = "";
          this._error = "Activity and history could not be loaded from Home Assistant.";
          this._render();
        });
    }

    _preparePoints(raw, startMs, endMs) {
      const points = [];
      for (const entry of raw || []) {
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
        if (!clipped.length && t > startMs) clipped.push([startMs, value]);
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
      return segments.map((segment) => this._decimate(segment, 360));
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

    _timeZone() {
      return this._hass?.config?.time_zone || undefined;
    }

    _language() {
      return this._hass?.locale?.language || this._hass?.language || undefined;
    }

    _formatClock(ms, withSeconds = false) {
      try {
        return new Intl.DateTimeFormat(this._language(), {
          timeZone: this._timeZone(),
          hour: "numeric",
          minute: "2-digit",
          ...(withSeconds ? { second: "2-digit" } : {}),
        }).format(new Date(ms));
      } catch (_) {
        return new Date(ms).toLocaleTimeString();
      }
    }

    _formatDateTime(ms, short = false) {
      try {
        return new Intl.DateTimeFormat(this._language(), {
          timeZone: this._timeZone(),
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          ...(short ? {} : { year: "numeric" }),
        }).format(new Date(ms));
      } catch (_) {
        return new Date(ms).toLocaleString();
      }
    }

    _dayKey(ms) {
      try {
        const parts = new Intl.DateTimeFormat("en", {
          timeZone: this._timeZone(),
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(new Date(ms));
        const get = (type) => parts.find((item) => item.type === type)?.value || "";
        return `${get("year")}-${get("month")}-${get("day")}`;
      } catch (_) {
        const date = new Date(ms);
        return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      }
    }

    _dayLabel(ms) {
      const today = this._dayKey(Date.now());
      const yesterday = this._dayKey(Date.now() - 86400000);
      const key = this._dayKey(ms);
      if (key === today) return "Today";
      if (key === yesterday) return "Yesterday";
      try {
        return new Intl.DateTimeFormat(this._language(), {
          timeZone: this._timeZone(),
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        }).format(new Date(ms));
      } catch (_) {
        return this._formatDateTime(ms, true);
      }
    }

    _eventTime(ms, includeDate) {
      const dayKey = this._dayKey(ms);
      if (dayKey === this._dayKey(Date.now())) return this._formatClock(ms);
      if (includeDate) return this._formatDateTime(ms, true);
      return this._formatClock(ms);
    }

    _eventTone(state) {
      const raw = String(state ?? "").toLowerCase();
      if (["unlocked", "open", "jammed", "on", "playing", "triggered"].includes(raw)) {
        if (["unlocked", "open", "jammed", "triggered"].includes(raw)) return "alert";
        return "on";
      }
      if (["off", "closed", "locked", "idle", "disarmed", "standby"].includes(raw)) return "neutral";
      if (["on", "heat", "cool", "heat_cool", "auto", "cleaning", "docked"].includes(raw)) return "active";
      return "neutral";
    }

    _render() {
      if (!this._root || !this._initialized) return;
      const floorGroups = this._orderedFloors();
      const areas = floorGroups.flatMap((floor) => floor.areas);
      const room = areas.find((area) => area.area_id === this._selectedRoom) || areas[0];
      if (!room) {
        this._root.innerHTML = `<ha-card><div class="wrap"><div class="empty">No rooms are configured in Home Assistant.</div></div></ha-card>`;
        return;
      }
      const roomId = room.area_id;
      const range = this._rangeDef();
      const devices = this._devices.length ? this._devices : this._roomDevices(roomId);
      const selectedDevice = devices.find((device) => device.id === this._selectedDevice) || null;
      const selectedDeviceId = selectedDevice?.id || "";
      const selectedEntity = selectedDevice && this._focusEntity ? this._focusEntity : "";
      const selectedIsNumeric = !!(selectedEntity && selectedDevice?.numericIds.includes(selectedEntity));
      const selectedDeviceNumericIds = selectedDevice ? selectedDevice.numericIds : this._numericIds;
      const selectedDeviceEntityIds = selectedDevice
        ? new Set(selectedDevice.entities.map((entry) => entry.entityId))
        : null;
      const loading = this._loadingKey === `${roomId}|${range.id}`;
      const loaded = this._loadedKey === `${roomId}|${range.id}`;
      const visibleSeries = this._historySeries.filter((series) => {
        if (!this._visibleSeries.has(series.entity)) return false;
        if (selectedDevice && !selectedDeviceEntityIds.has(series.entity)) return false;
        if (selectedIsNumeric && series.entity !== selectedEntity) return false;
        return true;
      });
      const showHistory = !!selectedDeviceNumericIds.length;
      const allEvents = this._filteredEvents(selectedDevice, selectedEntity);
      const events = allEvents.slice(0, this._eventLimit);
      const hiddenEventCount = Math.max(0, allEvents.length - events.length);
      const roomChips = floorGroups
        .map((floor) => {
          const chips = floor.areas
            .map(
              (area) => `<button class="chip" type="button" data-action="room" data-room="${escapeHtml(area.area_id)}" aria-pressed="${area.area_id === roomId}">
                <ha-icon icon="${escapeHtml(area.icon || "mdi:home-outline")}"></ha-icon>${escapeHtml(area.name || area.area_id)}
              </button>`,
            )
            .join("");
          const label = floor.name
            ? `<span class="floor-label"><ha-icon icon="${escapeHtml(floor.icon || "mdi:home-floor-0")}"></ha-icon>${escapeHtml(floor.name)}</span>`
            : "";
          return `<div class="floor-group">${label}<div class="chips">${chips}</div></div>`;
        })
        .join("");
      const rangeChips = RANGES.map(
        (item) => `<button class="chip" type="button" data-action="range" data-range="${item.id}" aria-pressed="${item.id === range.id}">${item.label}</button>`,
      ).join("");
      const deviceChips = devices
        .map((item) => {
          const primary = item.entities.find((entry) => !entry.numeric) || item.entities[0];
          const dot =
            primary && !primary.numeric
              ? this._stateDot(primary.entityId)
              : { on: false, warn: false, bad: false };
          const active = item.id === selectedDeviceId;
          const state = primary ? this._hass.states?.[primary.entityId] : null;
          const stateText =
            state && isAvailable(state)
              ? primary.numeric
                ? `${state.state}${state.attributes?.unit_of_measurement ? ` ${state.attributes.unit_of_measurement}` : ""}`
                : this._formatEntityState(primary.entityId, state.state)
              : "—";
          const title = `${item.name}${item.typeLabel ? ` · ${item.typeLabel}` : ""}${stateText !== "—" ? ` · ${stateText}` : ""}`;
          return `<button class="chip" type="button" data-action="device" data-device="${escapeHtml(item.id)}" aria-pressed="${active}" title="${escapeHtml(title)}">
            <span class="dot" data-on="${dot.on}" data-warn="${dot.warn}" data-bad="${dot.bad}"></span>
            <ha-icon icon="${escapeHtml(item.icon)}"></ha-icon>
            ${escapeHtml(item.label || item.name)}
          </button>`;
        })
        .join("");
      const eventCount = allEvents.length;
      const selectedName = selectedDevice ? selectedDevice.label || selectedDevice.name : "";
      const subParts = [room.name || roomId];
      if (selectedName) subParts.push(selectedName);
      subParts.push(`${eventCount} event${eventCount === 1 ? "" : "s"}`);
      subParts.push(`last ${range.label}`);
      const subText = subParts.join(" · ");

      let chartHtml = "";
      if (showHistory) {
        chartHtml = this._renderHistoryPanel({
          loading,
          loaded,
          series: visibleSeries,
          allSeries: this._historySeries.filter(
            (series) => !selectedDevice || selectedDeviceEntityIds.has(series.entity),
          ),
          selected: selectedIsNumeric ? selectedEntity : "",
          range,
          startMs: Date.now() - range.ms,
          endMs: Date.now(),
        });
      }
      let eventsHtml = "";
      if (selectedDevice && !selectedDevice.activityIds.length) {
        eventsHtml = `<div class="empty">Numeric state changes are plotted in the history chart below. Select a device with controls to see activity events.</div>`;
      } else if (this._error) {
        eventsHtml = `<div class="error" role="alert">${escapeHtml(this._error)}</div>`;
      } else if (loading && !loaded) {
        eventsHtml = `<div class="status">Loading room activity<span class="loading-dots"><i></i><i></i><i></i></span></div>`;
      } else if (!events.length) {
        eventsHtml = `<div class="empty">No activity recorded for ${escapeHtml(room.name || roomId)}${selectedName ? ` · ${escapeHtml(selectedName)}` : ""} in the last ${range.label}.</div>`;
      } else {
        let lastDay = "";
        const rows = [];
        for (const entry of events) {
          const ms = Number(entry.when) * 1000;
          if (!Number.isFinite(ms)) continue;
          const dayKey = this._dayKey(ms);
          if (dayKey !== lastDay) {
            lastDay = dayKey;
            rows.push(`<div class="day-head">${escapeHtml(this._dayLabel(ms))}</div>`);
          }
          const entityId = entry.entity_id || "";
          const name =
            displayEntityName(entityId, "", true) ||
            entry.name ||
            this._entityName(entityId) ||
            entry.context_name ||
            entry.domain ||
            "Activity";
          const rawState = entry.state;
          const stateLabel = rawState != null ? this._formatEntityState(entityId, rawState) : "";
          const rawMessage = String(entry.message || "").trim();
          let message = rawMessage && !/^changed to\b/i.test(rawMessage) ? rawMessage : "";
          if (!stateLabel && !message) {
            message = entry.context_event_type ? titleCase(entry.context_event_type) : "updated";
          }
          const tone = rawState != null ? this._eventTone(rawState) : "active";
          const icon = this._entityIcon(entityId);
          const includeDate = range.ms > 86400000;
          rows.push(`<div class="event">
            <span class="event-icon" data-tone="${tone}"><ha-icon icon="${escapeHtml(icon)}"></ha-icon></span>
            <span class="event-time">${escapeHtml(this._eventTime(ms, includeDate))}</span>
            <div class="event-copy">
              <div class="event-line">
                <span class="event-name">${escapeHtml(name)}</span>
                ${stateLabel ? `<span class="event-state" data-tone="${tone}">${escapeHtml(stateLabel)}</span>` : ""}
              </div>
              ${message ? `<div class="event-message">${escapeHtml(message)}</div>` : ""}
            </div>
          </div>`);
        }
        eventsHtml = rows.join("");
      }
      const moreHtml =
        hiddenEventCount > 0
          ? `<button class="show-more" type="button" data-action="more-events"><ha-icon icon="mdi:chevron-down"></ha-icon>Show ${Math.min(hiddenEventCount, this._eventPageSize)} older · ${hiddenEventCount} remaining</button>`
          : "";
      const activityHtml = `<section class="panel" aria-label="Activity timeline">
        <div class="panel-head">
          <ha-icon class="panel-icon" icon="mdi:timeline-text-outline"></ha-icon>
          <h3 class="panel-title">Activity</h3>
          <span class="panel-meta">${escapeHtml(room.name || roomId)}${selectedName ? ` · ${escapeHtml(selectedName)}` : ""}</span>
        </div>
        <div class="events">${eventsHtml}</div>
        ${moreHtml}
      </section>`;
      this._root.innerHTML = `<ha-card><div class="wrap">
        <div class="top">
          <span class="head-icon"><ha-icon icon="${escapeHtml(this._config.icon || "mdi:timeline-clock-outline")}"></ha-icon></span>
          <div class="heading">
            <div class="title-row"><h2>${escapeHtml(this._config.title || "Activity")}</h2></div>
            <div class="sub">${escapeHtml(subText)}</div>
          </div>
          <div class="top-actions">
            <button class="icon-btn" type="button" data-action="refresh" title="Refresh activity" aria-label="Refresh activity"><ha-icon icon="mdi:refresh"></ha-icon></button>
          </div>
        </div>
        <div class="controls">
          <div class="control-row"><span class="control-label">Room</span><div class="room-groups">${roomChips}</div></div>
          <div class="control-row"><span class="control-label">Range</span><div class="chips">${rangeChips}</div></div>
          ${deviceChips ? `<div class="control-row"><span class="control-label">Device</span><div class="chips">
            <button class="chip" type="button" data-action="device" data-device="" aria-pressed="${selectedDeviceId === ""}"><ha-icon icon="mdi:select-all"></ha-icon>All devices</button>
            ${deviceChips}
          </div></div>` : ""}
        </div>
        ${activityHtml}
        ${chartHtml}
      </div></ha-card>`;
      this._bindChart();
    }

    _renderHistoryPanel({ loading, loaded, series, allSeries, selected, range, startMs, endMs }) {
      const hasData = loaded && series.length;
      const units = [...new Set(series.map((item) => item.unit).filter(Boolean))];
      const unitLabel = units.length === 1 ? ` · ${units[0]}` : "";
      const legend = allSeries
        .filter((item) => !selected || item.entity === selected)
        .map(
          (item) => `<button class="chip" type="button" data-action="legend" data-entity="${escapeHtml(item.entity)}" aria-pressed="${this._visibleSeries.has(item.entity)}" title="${escapeHtml(item.fullName || item.name)}">
            <i style="background:${item.color}"></i>${escapeHtml(item.name)}
          </button>`,
        )
        .join("");
      let chart = "";
      if (loading && !loaded) {
        chart = `<div class="status">Loading history<span class="loading-dots"><i></i><i></i><i></i></span></div>`;
      } else if (!allSeries.length) {
        chart = `<div class="empty">No numeric sensors in this room.</div>`;
      } else if (!hasData) {
        chart = `<div class="empty">No history recorded in the last ${range.label}.</div>`;
      } else if (!series.length) {
        chart = `<div class="empty">Select a series below to show it.</div>`;
      } else if (series.every((item) => item.segments.length === 0)) {
        chart = `<div class="empty">No recorded history in the last ${range.label}.</div>`;
      } else {
        chart = this._chartSvg(series, startMs, endMs);
      }
      return `<section class="panel" aria-label="Room history">
        <div class="panel-head">
          <ha-icon class="panel-icon" icon="mdi:chart-timeline-variant"></ha-icon>
          <h3 class="panel-title">History</h3>
          <span class="panel-meta">Last ${range.label}${escapeHtml(unitLabel)}</span>
        </div>
        <div class="chart-wrap">${chart}</div>
        ${legend ? `<div class="legend">${legend}</div>` : ""}
      </section>`;
    }

    _chartSvg(series, startMs, endMs) {
      const fallbackNarrow = (window.innerWidth || 760) <= 520;
      const narrow = this._narrow ?? fallbackNarrow;
      const W = narrow ? 360 : 760;
      const H = narrow ? 220 : 200;
      const pad = narrow
        ? { left: 38, right: 10, top: 8, bottom: 22 }
        : { left: 44, right: 12, top: 10, bottom: 24 };
      const pw = W - pad.left - pad.right;
      const ph = H - pad.top - pad.bottom;
      const values = [];
      for (const item of series) {
        for (const segment of item.segments) {
          for (const point of segment) values.push(point[1]);
        }
      }
      let minV = Math.min(...values);
      let maxV = Math.max(...values);
      if (!Number.isFinite(minV) || !Number.isFinite(maxV)) {
        minV = 0;
        maxV = 100;
      }
      if (maxV === minV) {
        minV -= 1;
        maxV += 1;
      }
      const padRange = (maxV - minV) * 0.08;
      minV -= padRange;
      maxV += padRange;
      const x = (t) => pad.left + ((t - startMs) / Math.max(1, endMs - startMs)) * pw;
      const y = (v) => pad.top + (1 - (clamp(v, minV, maxV) - minV) / Math.max(1e-9, maxV - minV)) * ph;
      const grid = [0, 0.25, 0.5, 0.75, 1]
        .map((ratio) => {
          const value = minV + (maxV - minV) * ratio;
          const yy = (pad.top + (1 - ratio) * ph).toFixed(1);
          return `<line class="grid-line" x1="${pad.left}" x2="${W - pad.right}" y1="${yy}" y2="${yy}"></line>
            <text class="axis-label" x="${pad.left - 7}" y="${Number(yy) + 3.5}" text-anchor="end">${this._axisValue(value)}</text>`;
        })
        .join("");
      const ticks = 4;
      const spacing = (endMs - startMs) / ticks;
      const timeTicks = Array.from({ length: ticks + 1 }, (_, index) => {
        const t = startMs + spacing * index;
        const label = this._axisTimeLabel(t, endMs - startMs);
        const xx = x(t).toFixed(1);
        const anchor = index === 0 ? "start" : index === ticks ? "end" : "middle";
        return `<line class="grid-line" x1="${xx}" x2="${xx}" y1="${pad.top}" y2="${pad.top + ph}" opacity="0"></line>
          <text class="axis-label" x="${xx}" y="${H - 8}" text-anchor="${anchor}">${escapeHtml(label)}</text>`;
      }).join("");
      const paths = series
        .map((item) => {
          const d = item.segments
            .map((segment) => segment.map(([t, v], index) => `${index === 0 ? "M" : "L"}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(" "))
            .join(" ");
          const lastSegment = item.segments[item.segments.length - 1];
          const lastPoint = lastSegment?.[lastSegment.length - 1];
          const dot = lastPoint
            ? `<circle class="series-dot" cx="${x(lastPoint[0]).toFixed(1)}" cy="${y(lastPoint[1]).toFixed(1)}" r="3.5" fill="${item.color}"></circle>`
            : "";
          return `<path class="series-line" d="${d}" stroke="${item.color}"></path>${dot}`;
        })
        .join("");
      this._chartMeta = { W, H, pad, startMs, endMs, series, minV, maxV };
      return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Room history chart for the last ${escapeHtml(this._rangeDef().label)}">
        ${grid}${timeTicks}
        <line class="crosshair" data-crosshair x1="0" x2="0" y1="${pad.top}" y2="${pad.top + ph}" hidden></line>
        ${paths}
      </svg>`;
    }

    _bindChart() {
      const wrap = this._root?.querySelector(".chart-wrap");
      if (!wrap) return;
      wrap.addEventListener("pointermove", this._onMove);
      wrap.addEventListener("pointerdown", this._onMove);
      wrap.addEventListener("pointerleave", this._onLeave);
      wrap.addEventListener("pointercancel", this._onLeave);
    }

    _axisValue(value) {
      if (Math.abs(value) >= 100) return String(Math.round(value));
      if (Math.abs(value) >= 10) return String(Math.round(value * 10) / 10);
      return String(Math.round(value * 100) / 100);
    }

    _formatNumber(value) {
      if (!Number.isFinite(value)) return "—";
      const abs = Math.abs(value);
      const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
      return String(Number(value.toFixed(digits)));
    }

    _axisTimeLabel(ms, rangeMs) {
      try {
        if (rangeMs <= 24 * 3600 * 1000) return this._formatClock(ms);
        return new Intl.DateTimeFormat(this._language(), {
          timeZone: this._timeZone(),
          month: "short",
          day: "numeric",
        }).format(new Date(ms));
      } catch (_) {
        return this._formatClock(ms);
      }
    }

    _filteredEvents(selectedDevice, focusEntity) {
      let events = Array.isArray(this._logbook) ? this._logbook : [];
      if (focusEntity) {
        events = events.filter((entry) => entry?.entity_id === focusEntity);
      } else if (selectedDevice) {
        const ids = new Set(selectedDevice.entities.map((entry) => entry.entityId));
        events = events.filter((entry) => ids.has(entry?.entity_id));
      }
      const sorted = events
        .filter(Boolean)
        .slice()
        .sort((a, b) => Number(a.when || 0) - Number(b.when || 0));
      const transient = new Set(["locking", "unlocking", "opening", "closing"]);
      const kept = [];
      const lastByEntity = new Map();
      for (let index = 0; index < sorted.length; index += 1) {
        const entry = sorted[index];
        const entityId = entry?.entity_id || "";
        const rawState = String(entry?.state ?? "").toLowerCase();
        const when = Number(entry?.when || 0);
        if (transient.has(rawState) && entityId) {
          let settled = false;
          for (let nextIndex = index + 1; nextIndex < sorted.length && nextIndex <= index + 6; nextIndex += 1) {
            const next = sorted[nextIndex];
            if ((next?.entity_id || "") !== entityId) continue;
            if (Number(next?.when || 0) - when > 120) break;
            if (!transient.has(String(next?.state ?? "").toLowerCase())) {
              settled = true;
              break;
            }
          }
          if (settled) continue;
        }
        if (entityId && rawState) {
          const previous = lastByEntity.get(entityId);
          if (previous && previous.state === rawState && when - previous.when <= 30) continue;
          lastByEntity.set(entityId, { state: rawState, when });
        }
        kept.push(entry);
      }
      return kept.reverse().slice(0, 240);
    }

    _showPointer(event) {
      const wrap = this._root?.querySelector(".chart-wrap");
      const meta = this._chartMeta;
      if (!wrap || !meta) return;
      const svg = wrap.querySelector("svg.chart");
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const fraction = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      const targetMs = meta.startMs + fraction * (meta.endMs - meta.startMs);
      const xSvg = meta.pad.left + fraction * (meta.W - meta.pad.left - meta.pad.right);
      const crosshair = wrap.querySelector("[data-crosshair]");
      if (crosshair) {
        crosshair.setAttribute("x1", xSvg.toFixed(1));
        crosshair.setAttribute("x2", xSvg.toFixed(1));
        crosshair.removeAttribute("hidden");
      }
      let tooltip = wrap.querySelector(".tooltip");
      if (!tooltip) {
        tooltip = document.createElement("div");
        tooltip.className = "tooltip";
        tooltip.hidden = true;
        wrap.appendChild(tooltip);
      }
      const rows = meta.series
        .filter((item) => this._visibleSeries.has(item.entity))
        .map((item) => {
          const value = this._valueAt(item, targetMs);
          const unit = item.unit ? ` ${item.unit}` : "";
          return `<div class="tip-row" title="${escapeHtml(item.fullName || item.name)}"><i style="background:${item.color}"></i><span>${escapeHtml(item.name)}</span><b>${value === null ? "—" : `${escapeHtml(this._formatNumber(value))}${escapeHtml(unit)}`}</b></div>`;
        })
        .join("");
      const time = this._formatDateTime(targetMs);
      tooltip.innerHTML = `<div class="tip-time">${escapeHtml(time)}</div>${rows}`;
      tooltip.hidden = false;
      const tipWidth = tooltip.offsetWidth || 160;
      const leftPx = (xSvg / meta.W) * rect.width;
      tooltip.style.left = `${clamp(leftPx - tipWidth / 2, 0, Math.max(0, wrap.clientWidth - tipWidth))}px`;
    }

    _hidePointer() {
      const wrap = this._root?.querySelector(".chart-wrap");
      if (!wrap) return;
      const crosshair = wrap.querySelector("[data-crosshair]");
      const tooltip = wrap.querySelector(".tooltip");
      if (crosshair) crosshair.setAttribute("hidden", "");
      if (tooltip) tooltip.hidden = true;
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

    getCardSize() {
      return 14;
    }
  }

  if (!customElements.get(TAG)) customElements.define(TAG, HomekitActivityCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((card) => card.type === TAG)) {
    window.customCards.push({
      type: TAG,
      name: "HomeKit Activity Card",
      description: "Per-room activity timeline and numeric history with range filters.",
      preview: false,
    });
  }
})();
