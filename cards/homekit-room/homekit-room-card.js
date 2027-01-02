/* HomeKit-style cards for Home Assistant.
 *
 * homekit-room-card:
 *   Used by individual room subviews and Homeslice 3D room popups. Entities
 *   are discovered by area so room pages and the 3D model stay in sync.
 *
 * homekit-board-card:
 *   Renders explicitly configured sections (or entity filter rules) for the
 *   remaining dashboards, reusing the same tiles, controls, and visual tokens.
 *
 * Tone semantics follow the active Home Assistant theme: lights amber, plugs/
 * switches/covers blue, fans cyan, automations green, buttons/links purple,
 * locks green/amber/red (locked/unlocked/jammed), sensors amber/cyan/indigo/
 * red by kind, and metrics use green/yellow/orange/red state bands (including
 * batteries: >=75 green, >=50 yellow, >=25 orange, <25 red).
 */
import {
  displayEntityName,
  getDisplayLabels,
  onDisplayLabels,
} from "/local/community/shared/display-labels.js";

(() => {
  const CARD_TAG = "homekit-room-card";
  const BOARD_TAG = "homekit-board-card";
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
  const roomRank = (areaId) => {
    const rank = ROOM_RANK.get(areaId);
    return rank === undefined ? Number.MAX_SAFE_INTEGER : rank;
  };
  const ARC_RADIUS = 45;
  const ARC_CIRCUMFERENCE = 2 * Math.PI * ARC_RADIUS;
  const ARC_SWEEP = 270;
  const ARC_LENGTH = ARC_CIRCUMFERENCE * (ARC_SWEEP / 360);
  const MODE_LABELS = {
    off: "Off",
    heat: "Heat",
    cool: "Cool",
    heat_cool: "Auto",
    auto: "Auto",
    dry: "Dry",
    fan_only: "Fan",
  };
  const ACTION_LABELS = {
    heating: "Heating",
    cooling: "Cooling",
    drying: "Drying",
    fan: "Fan",
    idle: "Idle",
    off: "Off",
  };
  const ALL_CLIMATE_MODES = ["off", "heat", "cool", "heat_cool", "auto", "dry", "fan_only"];
  const AIR_QUALITY = {
    good: { label: "Good", tone: "good" },
    moderate: { label: "Moderate", tone: "yellow" },
    fair: { label: "Fair", tone: "orange" },
    poor: { label: "Poor", tone: "bad" },
    very_poor: { label: "Very poor", tone: "bad" },
    extremely_poor: { label: "Very poor", tone: "bad" },
  };

  const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[char]);

  const num = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const n = typeof value === "number" ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const isAvailableState = (state) =>
    !!state && state.state !== "unavailable" && state.state !== "unknown";

  const titleCase = (value) =>
    String(value || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase());

  const formatTemp = (value) => {
    const n = num(value);
    if (n === null) return "—";
    const rounded = Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  };

  const formatNumber = (value, decimals = 1) => {
    const n = num(value);
    if (n === null) return "—";
    const rounded = Math.round(n * 10 ** decimals) / 10 ** decimals;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
  };

  const pickByPattern = (ids, patterns) => {
    for (const pattern of patterns) {
      const match = ids.find((id) => pattern.test(id));
      if (match) return match;
    }
    return ids[0] || null;
  };

  const STYLES = `
    :host {
      display: block;
      grid-column: 1 / -1;
      --hk-bg: var(--glass-base, var(--ha-card-background, var(--card-background-color, #17171a)));
      --hk-text: var(--primary-text-color, #f2f2f7);
      --hk-muted: var(--secondary-text-color, #9a9aa3);
      --hk-divider: var(--divider-color, rgba(127, 127, 127, 0.22));
      --hk-surface: color-mix(in srgb, var(--hk-bg) 92%, var(--hk-text) 6%);
      --hk-surface-strong: color-mix(in srgb, var(--hk-bg) 86%, var(--hk-text) 10%);
      --hk-line: color-mix(in srgb, var(--hk-text) 11%, transparent);
    /* Follow the active theme so custom and built-in cards stay consistent. */
    --hk-amber: var(--amber-color, var(--warning-color, #ff9f0a));
    --hk-yellow: var(--yellow-color, #ffcc00);
    --hk-orange: var(--orange-color, #ff9500);
    --hk-blue: var(--primary-color, #0a84ff);
    --hk-cyan: var(--light-blue-color, #64d2ff);
    --hk-green: var(--success-color, #34c759);
    --hk-red: var(--error-color, #ff453a);
    --hk-purple: var(--purple-color, #bf5af2);
    --hk-indigo: var(--indigo-color, #5e5ce6);
    --hk-gray: var(--secondary-text-color, #8e8e93);
      --hk-radius: 18px;
      color: var(--hk-text);
      font-family: var(
        --ha-font-family-body,
        -apple-system,
        BlinkMacSystemFont,
        "SF Pro Text",
        "Segoe UI",
        Roboto,
        sans-serif
      );
      -webkit-tap-highlight-color: transparent;
      --mdc-icon-size: 22px;
    }

    ha-card.root-card {
      background: transparent;
      border: none;
      box-shadow: none;
      border-radius: 0;
      overflow: visible;
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
      container-type: inline-size;
    }

    ha-card.root-card[data-empty="true"] {
      display: none;
    }

    .room {
      display: flex;
      flex-direction: column;
      gap: 22px;
      padding: 2px 0 10px;
      min-width: 0;
      width: 100%;
      max-width: 920px;
      margin: 0 auto;
    }

    .group {
      min-width: 0;
    }

    .room-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin: 0 2px 0;
      min-width: 0;
    }
    .room-heading {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      color: var(--hk-muted);
      --mdc-icon-size: 18px;
    }
    .room-heading span {
      color: var(--hk-text);
      font-size: 18px;
      font-weight: 650;
      letter-spacing: -0.02em;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .room-activity {
      appearance: none;
      border: 1px solid var(--hk-line);
      background: var(--hk-surface);
      color: var(--hk-text);
      min-height: 34px;
      padding: 6px 12px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      text-decoration: none;
      font-size: 12px;
      font-weight: 600;
      flex: none;
      --mdc-icon-size: 16px;
      transition: background-color 150ms ease, border-color 150ms ease, transform 150ms ease;
    }
    .room-activity:hover {
      background: var(--hk-surface-strong);
      border-color: color-mix(in srgb, var(--hk-text) 18%, transparent);
    }
    .room-activity:active { transform: scale(0.97); }

    .group-head {
      display: flex;
      align-items: center;
      gap: 7px;
      margin: 0 0 10px 2px;
      color: var(--hk-muted);
      --mdc-icon-size: 16px;
    }

    .group-title {
      margin: 0;
      font-size: 12px;
      line-height: 1.2;
      font-weight: 650;
      letter-spacing: 0.055em;
      text-transform: uppercase;
    }

    .group-link {
      text-decoration: none;
      color: inherit;
      width: fit-content;
      border-radius: 8px;
    }

    .group-link:hover .group-title {
      color: var(--hk-text);
    }

    .board-subgroups {
      --hk-board-tile-w: 150px;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 14px 16px;
    }

    .board-subgroup {
      flex: 0 1 auto;
      width: min(
        100%,
        calc(
          var(--room-cols, 1) * var(--hk-board-tile-w) +
            (var(--room-cols, 1) - 1) * 10px
        )
      );
      min-width: 0;
    }

    .board-subgroup .tile-grid,
    .board-subgroup .status-grid {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--hk-board-tile-w)), 1fr));
    }

    .board-subgroup .metric-grid {
      grid-template-columns: repeat(
        auto-fit,
        minmax(min(100%, var(--hk-board-tile-w)), 1fr)
      );
    }

    .subgroup-head {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0 0 6px 2px;
      color: var(--hk-muted);
      --mdc-icon-size: 16px;
    }

    .subgroup-title {
      margin: 0;
      font-size: 12px;
      line-height: 1.2;
      font-weight: 650;
      letter-spacing: 0.045em;
      text-transform: uppercase;
    }

    .tile-grid,
    .status-grid,
    .metric-grid {
      display: grid;
      gap: 10px;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    }

    .climate-grid {
      display: grid;
      gap: 12px;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    }

    .camera-grid {
      display: grid;
      gap: 12px;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
    }

    .control-grid {
      display: grid;
      gap: 10px;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
    }

    .auto-grid {
      display: grid;
      gap: 10px;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr));
    }

    .tile {
      --tone: var(--hk-amber);
      position: relative;
      appearance: none;
      border: 1px solid var(--hk-line);
      border-radius: var(--hk-radius);
      background: var(--hk-surface);
      color: inherit;
      font: inherit;
      text-align: left;
      padding: 13px;
      min-height: 108px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      box-sizing: border-box;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      transition:
        background 0.25s ease,
        border-color 0.25s ease,
        box-shadow 0.25s ease,
        transform 0.16s ease,
        opacity 0.2s ease;
    }

    .tile.light-tile {
      --tone: var(--hk-amber);
    }
    .tile.outlet-tile {
      --tone: var(--hk-blue);
    }
    .tile.toggle-tile {
      --tone: var(--hk-blue);
    }
    .tile.toggle-tile[data-domain="automation"] {
      --tone: var(--hk-green);
    }
    .tile.toggle-tile[data-domain="fan"] {
      --tone: var(--hk-cyan);
    }
    .tile.toggle-tile[data-domain="input_boolean"] {
      --tone: var(--hk-blue);
    }
    .tile.button-tile {
      --tone: var(--hk-purple);
    }
    .tile.link-tile {
      text-decoration: none;
      color: inherit;
    }
    .tile.control-tile {
      --tone: var(--hk-blue);
    }
    .tile.lock-tile.locked {
      --tone: var(--hk-green);
    }
    .tile.lock-tile.unlocked {
      --tone: var(--hk-amber);
    }
    .tile.lock-tile.moving {
      --tone: var(--hk-blue);
    }
    .tile.lock-tile.jammed {
      --tone: var(--hk-red);
    }
    .tile.cover-tile.open,
    .tile.cover-tile.moving {
      --tone: var(--hk-blue);
    }

    .tile:hover {
      border-color: color-mix(in srgb, var(--hk-text) 18%, transparent);
    }

    .tile:active,
    .tile.pressed {
      transform: scale(0.975);
    }

    .tile.active,
    .tile.lock-tile.locked,
    .tile.lock-tile.unlocked,
    .tile.lock-tile.moving,
    .tile.lock-tile.jammed,
    .tile.cover-tile.open,
    .tile.cover-tile.moving {
      background: color-mix(in srgb, var(--tone) 19%, var(--hk-surface));
      border-color: color-mix(in srgb, var(--tone) 52%, transparent);
      box-shadow: 0 8px 24px -14px color-mix(in srgb, var(--tone) 62%, transparent);
    }

    .tile.unavailable {
      opacity: 0.48;
      cursor: default;
      filter: saturate(0.45);
    }

    .tile.pending {
      animation: hk-breathe 1.1s ease-in-out infinite;
      border-color: color-mix(in srgb, var(--tone) 42%, var(--hk-line));
    }

    .tile-activity {
      position: absolute;
      top: 9px;
      right: 9px;
      appearance: none;
      border: 1px solid var(--hk-line);
      background: color-mix(in srgb, var(--hk-text) 6%, transparent);
      color: var(--hk-muted);
      width: 26px;
      height: 26px;
      padding: 0;
      border-radius: 9px;
      display: grid;
      place-items: center;
      cursor: pointer;
      opacity: 0.62;
      --mdc-icon-size: 15px;
      transition: opacity 150ms ease, background-color 150ms ease, color 150ms ease;
    }
    .tile-activity:hover,
    .tile-activity:focus-visible {
      opacity: 1;
      color: var(--hk-text);
      background: color-mix(in srgb, var(--hk-text) 12%, transparent);
    }
    .tile:has(.tile-activity) .tile-top,
    .metric-tile:has(.tile-activity) .metric-copy,
    .status-tile:has(.tile-activity) .status-copy {
      padding-right: 28px;
    }

    .icon-wrap {
      width: 36px;
      height: 36px;
      flex: none;
      display: grid;
      place-items: center;
      border-radius: 11px;
      background: color-mix(in srgb, var(--hk-text) 7%, transparent);
      color: var(--hk-muted);
      transition:
        background 0.25s ease,
        color 0.25s ease,
        transform 0.25s ease;
      --mdc-icon-size: 22px;
    }

    .tile.active .icon-wrap,
    .tile.lock-tile.locked .icon-wrap,
    .tile.lock-tile.unlocked .icon-wrap,
    .tile.lock-tile.moving .icon-wrap,
    .tile.lock-tile.jammed .icon-wrap,
    .tile.cover-tile.open .icon-wrap,
    .tile.cover-tile.moving .icon-wrap {
      background: color-mix(in srgb, var(--tone) 27%, transparent);
      color: var(--tone);
    }

    .tile:hover .icon-wrap {
      transform: translateY(-1px);
    }

    .tile-meta {
      min-width: 0;
    }

    .tile-name {
      font-size: 13px;
      font-weight: 620;
      line-height: 1.25;
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .tile-state {
      margin-top: 3px;
      color: var(--hk-muted);
      font-size: 11.5px;
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: color 0.2s ease;
    }

    .tile.active .tile-state,
    .tile.lock-tile.locked .tile-state,
    .tile.lock-tile.unlocked .tile-state,
    .tile.lock-tile.moving .tile-state,
    .tile.lock-tile.jammed .tile-state,
    .tile.cover-tile.open .tile-state,
    .tile.cover-tile.moving .tile-state {
      color: color-mix(in srgb, var(--tone) 78%, var(--hk-text));
    }

    .brightness {
      margin-top: -2px;
      min-height: 18px;
      display: flex;
      align-items: center;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 0.2s ease;
    }

    .light-tile.active.dimmable .brightness {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
    }

    .brightness-slider {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 18px;
      margin: 0;
      padding: 0;
      background: transparent;
      cursor: pointer;
      --pct: 0%;
    }

    .brightness-slider:disabled {
      cursor: default;
      pointer-events: none;
    }

    .brightness-slider::-webkit-slider-runnable-track {
      height: 5px;
      border-radius: 999px;
      background: linear-gradient(
        to right,
        var(--hk-amber) 0%,
        var(--hk-amber) var(--pct),
        color-mix(in srgb, var(--hk-text) 14%, transparent) var(--pct),
        color-mix(in srgb, var(--hk-text) 14%, transparent) 100%
      );
    }

    .brightness-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 14px;
      height: 14px;
      margin-top: -4.5px;
      border: none;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
      transition: transform 0.14s ease;
    }

    .brightness-slider:active::-webkit-slider-thumb {
      transform: scale(1.15);
    }

    .brightness-slider::-moz-range-track {
      height: 5px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--hk-text) 14%, transparent);
    }

    .brightness-slider::-moz-range-progress {
      height: 5px;
      border-radius: 999px;
      background: var(--hk-amber);
    }

    .brightness-slider::-moz-range-thumb {
      width: 14px;
      height: 14px;
      border: none;
      border-radius: 50%;
      background: #ffffff;
    }

    .brightness-slider:disabled::-webkit-slider-thumb {
      opacity: 0;
    }

    .brightness-slider:disabled::-moz-range-thumb {
      opacity: 0;
    }

    /* Climate dial */
    .climate-tile {
      --climate-color: var(--hk-gray);
      position: relative;
      display: grid;
      grid-template-columns: 132px minmax(0, 1fr);
      align-items: center;
      gap: 16px;
      padding: 14px;
      min-height: 160px;
      border: 1px solid var(--hk-line);
      border-radius: var(--hk-radius);
      background: var(--hk-surface);
      box-sizing: border-box;
      max-width: 560px;
      width: 100%;
      transition:
        background 0.25s ease,
        border-color 0.25s ease,
        box-shadow 0.25s ease;
    }

    .climate-tile[data-mode="heat"] {
      --climate-color: var(--hk-orange);
    }
    .climate-tile[data-mode="cool"] {
      --climate-color: var(--hk-cyan);
    }
    .climate-tile[data-mode="heat_cool"],
    .climate-tile[data-mode="auto"] {
      --climate-color: var(--hk-green);
    }
    .climate-tile[data-mode="dry"] {
      --climate-color: var(--hk-purple);
    }
    .climate-tile[data-mode="fan_only"] {
      --climate-color: var(--hk-blue);
    }
    .climate-tile[data-mode="off"] {
      --climate-color: var(--hk-gray);
    }
    .climate-tile[data-action="heating"] {
      --climate-color: var(--hk-orange);
    }
    .climate-tile[data-action="cooling"] {
      --climate-color: var(--hk-cyan);
    }
    .climate-tile[data-action="drying"] {
      --climate-color: var(--hk-purple);
    }
    .climate-tile[data-action="fan"] {
      --climate-color: var(--hk-blue);
    }

    .climate-tile[data-mode="heat"],
    .climate-tile[data-mode="cool"],
    .climate-tile[data-mode="heat_cool"],
    .climate-tile[data-mode="auto"],
    .climate-tile[data-mode="dry"],
    .climate-tile[data-mode="fan_only"] {
      border-color: color-mix(in srgb, var(--climate-color) 32%, var(--hk-line));
      background:
        radial-gradient(
          120% 120% at 0% 0%,
          color-mix(in srgb, var(--climate-color) 11%, transparent),
          transparent 58%
        ),
        var(--hk-surface);
    }

    .climate-tile.unavailable {
      --climate-color: var(--hk-gray);
      opacity: 0.55;
      filter: saturate(0.45);
    }

    .climate-tile.pending {
      animation: hk-breathe 1.1s ease-in-out infinite;
      border-color: color-mix(in srgb, var(--climate-color) 46%, var(--hk-line));
    }

    .dial {
      position: relative;
      width: 132px;
      height: 132px;
      flex: none;
      touch-action: none;
      cursor: grab;
      user-select: none;
      -webkit-user-select: none;
    }

    .dial.dragging {
      cursor: grabbing;
    }

    .dial svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }

    .dial-track {
      fill: none;
      stroke: color-mix(in srgb, var(--hk-text) 12%, transparent);
      stroke-width: 8;
      stroke-linecap: round;
    }

    .dial-value {
      fill: none;
      stroke: var(--climate-color);
      stroke-width: 8;
      stroke-linecap: round;
      transition:
        stroke-dasharray 0.38s cubic-bezier(0.22, 0.9, 0.3, 1),
        stroke 0.25s ease;
      filter: drop-shadow(0 0 6px color-mix(in srgb, var(--climate-color) 45%, transparent));
    }

    .dial-knob {
      fill: #ffffff;
      transform-origin: 60px 60px;
      transition: transform 0.38s cubic-bezier(0.22, 0.9, 0.3, 1);
      filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.35));
    }

    .dial.dragging .dial-value,
    .dial.dragging .dial-knob {
      transition: none;
    }

    .dial-center {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      pointer-events: none;
      text-align: center;
    }

    .dial-target {
      font-size: 28px;
      line-height: 1;
      font-weight: 650;
      letter-spacing: -0.03em;
    }

    .dial-current {
      color: var(--hk-muted);
      font-size: 11px;
      line-height: 1.1;
      font-weight: 500;
      min-height: 12px;
    }

    .climate-info {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .climate-heading {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .climate-icon {
      width: 34px;
      height: 34px;
      flex: none;
      display: grid;
      place-items: center;
      border-radius: 11px;
      background: color-mix(in srgb, var(--climate-color) 22%, transparent);
      color: var(--climate-color);
      transition:
        background 0.25s ease,
        color 0.25s ease;
      --mdc-icon-size: 21px;
    }

    .climate-heading > div {
      min-width: 0;
    }

    .climate-name {
      font-size: 14px;
      font-weight: 630;
      line-height: 1.2;
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .climate-status {
      margin-top: 2px;
      color: var(--climate-color);
      font-size: 12px;
      line-height: 1.2;
      font-weight: 550;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .climate-tile[data-mode="off"] .climate-status {
      color: var(--hk-muted);
    }

    .mode-row {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }

    .mode-chip {
      appearance: none;
      border: 1px solid var(--hk-line);
      background: color-mix(in srgb, var(--hk-text) 4%, transparent);
      color: var(--hk-muted);
      font: inherit;
      font-size: 11px;
      font-weight: 560;
      line-height: 1;
      padding: 6px 9px;
      border-radius: 999px;
      cursor: pointer;
      transition:
        background 0.2s ease,
        color 0.2s ease,
        border-color 0.2s ease,
        transform 0.14s ease;
    }

    .mode-chip:hover {
      color: var(--hk-text);
    }

    .mode-chip:active {
      transform: scale(0.96);
    }

    .mode-chip.selected {
      background: color-mix(in srgb, var(--climate-color) 25%, transparent);
      border-color: color-mix(in srgb, var(--climate-color) 62%, transparent);
      color: var(--climate-color);
    }

    .mode-chip:disabled {
      opacity: 0.45;
      cursor: default;
    }

    .climate-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-height: 28px;
    }

    .climate-humidity {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--hk-muted);
      font-size: 11px;
      font-weight: 580;
      line-height: 1;
      min-width: 0;
      white-space: nowrap;
    }

    .climate-humidity[hidden] {
      display: none;
    }

    .climate-humidity ha-icon {
      --mdc-icon-size: 14px;
      color: var(--hk-cyan);
    }

    .climate-metrics {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      min-width: 0;
    }

    .climate-power {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--hk-muted);
      font-size: 11px;
      font-weight: 580;
      line-height: 1;
      white-space: nowrap;
    }

    .climate-power[hidden] {
      display: none;
    }

    .climate-power ha-icon {
      --mdc-icon-size: 14px;
      color: var(--hk-orange);
    }

    .climate-detail {
      color: var(--hk-muted);
      font-size: 11px;
      font-weight: 500;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .climate-detail[hidden] {
      display: none;
    }

    .step-btns {
      display: flex;
      flex: none;
      gap: 6px;
    }

    .round-btn {
      appearance: none;
      border: 1px solid var(--hk-line);
      background: color-mix(in srgb, var(--hk-text) 5%, transparent);
      color: var(--hk-text);
      font: inherit;
      font-size: 18px;
      line-height: 1;
      width: 28px;
      height: 28px;
      padding: 0;
      border-radius: 50%;
      display: grid;
      place-items: center;
      cursor: pointer;
      transition:
        background 0.2s ease,
        transform 0.14s ease,
        opacity 0.2s ease;
    }

    .round-btn:hover {
      background: color-mix(in srgb, var(--hk-text) 11%, transparent);
    }

    .round-btn:active {
      transform: scale(0.92);
    }

    .round-btn:disabled {
      opacity: 0.4;
      cursor: default;
    }

    .metric-tile[data-metric="battery"] {
      --tone: var(--hk-green);
    }
    .metric-tile[data-metric="power"],
    .metric-tile[data-metric="energy"] {
      --tone: var(--hk-amber);
    }
    .metric-tile[data-metric="duration"],
    .metric-tile[data-metric="number"],
    .metric-tile[data-metric="percent"] {
      --tone: var(--hk-blue);
    }
    .metric-tile[data-metric="area"] {
      --tone: var(--hk-purple);
    }
    .metric-tile[data-metric="status"],
    .metric-tile[data-metric="text"] {
      --tone: var(--hk-cyan);
    }

    /* Status / sensor tiles */
    .status-grid {
      grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
    }

    .status-tile {
      --tone: var(--hk-gray);
      position: relative;
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 62px;
      padding: 11px 12px;
      border: 1px solid var(--hk-line);
      border-radius: 15px;
      background: var(--hk-surface);
      box-sizing: border-box;
      transition:
        background 0.25s ease,
        border-color 0.25s ease,
        opacity 0.2s ease;
    }

    .status-tile[data-kind="door"],
    .status-tile[data-kind="window"] {
      --tone: var(--hk-amber);
    }
    .status-tile[data-kind="moisture"] {
      --tone: var(--hk-red);
    }
    .status-tile[data-kind="motion"] {
      --tone: var(--hk-cyan);
    }
    .status-tile[data-kind="occupancy"] {
      --tone: var(--hk-indigo);
    }
    .status-tile[data-kind="person"] {
      --tone: var(--hk-green);
    }
    .status-tile[data-kind="status"] {
      --tone: var(--hk-cyan);
    }
    .status-tile[data-kind="binary"] {
      --tone: var(--hk-amber);
    }

    .status-tile.active {
      background: color-mix(in srgb, var(--tone) 17%, var(--hk-surface));
      border-color: color-mix(in srgb, var(--tone) 48%, transparent);
    }

    .status-tile.unavailable {
      opacity: 0.48;
      filter: saturate(0.45);
    }

    .status-icon {
      width: 32px;
      height: 32px;
      flex: none;
      display: grid;
      place-items: center;
      border-radius: 10px;
      background: color-mix(in srgb, var(--hk-text) 7%, transparent);
      color: var(--hk-muted);
      --mdc-icon-size: 19px;
      transition:
        background 0.25s ease,
        color 0.25s ease;
    }

    .status-tile.active .status-icon {
      background: color-mix(in srgb, var(--tone) 26%, transparent);
      color: var(--tone);
    }

    .status-copy {
      min-width: 0;
    }

    .status-name {
      font-size: 12.5px;
      font-weight: 610;
      line-height: 1.2;
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .status-state {
      margin-top: 3px;
      color: var(--hk-muted);
      font-size: 11.5px;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .status-tile.active .status-state {
      color: color-mix(in srgb, var(--tone) 80%, var(--hk-text));
    }

    /* Environment metrics */
    .metric-grid {
      grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
    }

    .metric-tile {
      --tone: var(--hk-gray);
      position: relative;
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 62px;
      padding: 11px 10px;
      border: 1px solid var(--hk-line);
      border-radius: 15px;
      background: var(--hk-surface);
      box-sizing: border-box;
      transition:
        background 0.25s ease,
        border-color 0.25s ease,
        opacity 0.2s ease;
    }

    .metric-tile[data-metric="temperature"] {
      --tone: var(--hk-orange);
    }
    .metric-tile[data-metric="humidity"] {
      --tone: var(--hk-cyan);
    }
    .metric-tile[data-metric="air_quality"] {
      --tone: var(--hk-green);
    }
    .metric-tile[data-metric="carbon_dioxide"] {
      --tone: var(--hk-purple);
    }
    .metric-tile[data-metric="pm25"] {
      --tone: var(--hk-amber);
    }
    .metric-tile[data-metric="lux"] {
      --tone: var(--hk-amber);
    }
    .metric-tile[data-tone="good"] {
      --tone: var(--hk-green);
      border-color: color-mix(in srgb, var(--tone) 30%, var(--hk-line));
      background: color-mix(in srgb, var(--tone) 9%, var(--hk-surface));
    }
    .metric-tile[data-tone="yellow"] {
      --tone: var(--hk-yellow);
      border-color: color-mix(in srgb, var(--tone) 48%, var(--hk-line));
      background: color-mix(in srgb, var(--tone) 16%, var(--hk-surface));
    }
    .metric-tile[data-tone="orange"] {
      --tone: var(--hk-orange);
      border-color: color-mix(in srgb, var(--tone) 44%, var(--hk-line));
      background: color-mix(in srgb, var(--tone) 12%, var(--hk-surface));
    }
    .metric-tile[data-tone="warn"] {
      --tone: var(--hk-amber);
      border-color: color-mix(in srgb, var(--tone) 40%, var(--hk-line));
      background: color-mix(in srgb, var(--tone) 12%, var(--hk-surface));
    }
    .metric-tile[data-tone="bad"] {
      --tone: var(--hk-red);
      border-color: color-mix(in srgb, var(--tone) 50%, var(--hk-line));
      background: color-mix(in srgb, var(--tone) 16%, var(--hk-surface));
    }
    .metric-tile[data-tone="muted"] {
      --tone: var(--hk-gray);
      border-color: var(--hk-line);
      background: color-mix(in srgb, var(--tone) 7%, var(--hk-surface));
    }
    .metric-tile[data-tone="good"] .metric-value,
    .metric-tile[data-tone="yellow"] .metric-value,
    .metric-tile[data-tone="orange"] .metric-value,
    .metric-tile[data-tone="warn"] .metric-value,
    .metric-tile[data-tone="bad"] .metric-value,
    .metric-tile[data-tone="muted"] .metric-value {
      color: color-mix(in srgb, var(--tone) 78%, var(--hk-text));
    }

    .metric-tile.unavailable {
      --tone: var(--hk-gray);
      opacity: 0.48;
      filter: saturate(0.45);
    }

    .metric-icon {
      width: 32px;
      height: 32px;
      flex: none;
      display: grid;
      place-items: center;
      border-radius: 10px;
      background: color-mix(in srgb, var(--tone) 18%, transparent);
      color: var(--tone);
      --mdc-icon-size: 19px;
      transition:
        background 0.25s ease,
        color 0.25s ease;
    }

    .metric-copy {
      min-width: 0;
    }

    .metric-label {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      color: var(--hk-muted);
      font-size: 11px;
      line-height: 1.15;
      overflow-wrap: normal;
      word-break: normal;
    }

    .metric-value {
      margin-top: 2px;
      font-size: 14px;
      font-weight: 620;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Generic controls inside board tiles */
    .tile.control-tile {
      cursor: default;
      justify-content: flex-start;
      gap: 9px;
    }

    .control-head {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .control-head .tile-meta {
      min-width: 0;
      flex: 1;
    }

    .hk-select {
      width: 100%;
      min-width: 0;
      border: 1px solid var(--hk-line);
      border-radius: 10px;
      background: color-mix(in srgb, var(--hk-text) 6%, transparent);
      color: var(--hk-text);
      font: inherit;
      font-size: 12px;
      line-height: 1.25;
      padding: 7px 9px;
      cursor: pointer;
      box-sizing: border-box;
    }

    .hk-select:disabled {
      cursor: default;
      opacity: 0.55;
    }

    .hk-select option {
      background: var(--hk-bg);
      color: var(--hk-text);
    }

    .number-range {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 18px;
      margin: 0;
      padding: 0;
      background: transparent;
      cursor: pointer;
      --pct: 0%;
    }

    .number-range:disabled {
      cursor: default;
      pointer-events: none;
      opacity: 0.5;
    }

    .number-range::-webkit-slider-runnable-track {
      height: 5px;
      border-radius: 999px;
      background: linear-gradient(
        to right,
        var(--hk-blue) 0%,
        var(--hk-blue) var(--pct),
        color-mix(in srgb, var(--hk-text) 14%, transparent) var(--pct),
        color-mix(in srgb, var(--hk-text) 14%, transparent) 100%
      );
    }

    .number-range::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 14px;
      height: 14px;
      margin-top: -4.5px;
      border: none;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
    }

    /* Cameras */
    .camera-slot {
      position: relative;
      overflow: hidden;
      border-radius: var(--hk-radius);
      background: var(--hk-surface);
      min-height: 150px;
      max-width: 560px;
      box-shadow: 0 8px 26px -18px rgba(0, 0, 0, 0.6);
    }

    .camera-slot > * {
      display: block;
      width: 100%;
    }

    .camera-slot hui-picture-entity-card {
      --ha-card-border-radius: var(--hk-radius);
      --ha-card-box-shadow: none;
    }

    .camera-placeholder {
      min-height: 180px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      color: var(--hk-muted);
      cursor: pointer;
      --mdc-icon-size: 28px;
      background: color-mix(in srgb, var(--hk-text) 4%, transparent);
    }

    .camera-placeholder span {
      font-size: 12px;
    }

    /* Empty and error states */
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 30px 18px;
      border: 1px dashed var(--hk-line);
      border-radius: var(--hk-radius);
      color: var(--hk-muted);
      text-align: center;
      background: color-mix(in srgb, var(--hk-text) 2%, transparent);
      --mdc-icon-size: 28px;
    }

    .empty p {
      margin: 0;
      font-size: 13px;
    }

    .toast {
      position: fixed;
      left: 50%;
      bottom: 24px;
      transform: translate(-50%, 10px);
      max-width: calc(100vw - 32px);
      padding: 10px 14px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--hk-bg) 88%, var(--hk-red) 12%);
      border: 1px solid color-mix(in srgb, var(--hk-red) 45%, transparent);
      box-shadow: 0 12px 34px rgba(0, 0, 0, 0.38);
      color: var(--hk-text);
      font-size: 13px;
      opacity: 0;
      pointer-events: none;
      transition:
        opacity 0.2s ease,
        transform 0.2s ease;
      z-index: 1000;
    }

    .toast.show {
      opacity: 1;
      transform: translate(-50%, 0);
    }

    button:focus-visible,
    .tile:focus-visible,
    .dial:focus-visible,
    .camera-placeholder:focus-visible,
    .hk-select:focus-visible,
    .number-range:focus-visible,
    .brightness-slider:focus-visible {
      outline: 2px solid var(--primary-color, #8ab4f8);
      outline-offset: 2px;
    }

    @keyframes hk-breathe {
      0%,
      100% {
        opacity: 1;
      }
      50% {
        opacity: 0.72;
      }
    }

    @keyframes hk-pulse {
      0% {
        transform: scale(1);
      }
      38% {
        transform: scale(1.045);
      }
      100% {
        transform: scale(1);
      }
    }

    /* Glass Cards-inspired material: translucent surface + backdrop blur. */
    .tile {
      background:
        linear-gradient(155deg, var(--glass-sheen, rgba(255, 255, 255, 0.11)), transparent 42%),
        color-mix(in srgb, var(--hk-bg) 68%, transparent);
      -webkit-backdrop-filter: blur(18px) saturate(1.35);
      backdrop-filter: blur(18px) saturate(1.35);
      border-color: color-mix(in srgb, var(--hk-text) 14%, transparent);
      box-shadow:
        inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
        0 12px 30px -20px rgba(0, 0, 0, 0.55);
      min-height: 112px;
      padding: 14px;
      transition:
        background 0.22s ease,
        border-color 0.22s ease,
        box-shadow 0.22s ease,
        transform 0.16s ease,
        opacity 0.2s ease;
    }

    .tile:hover {
      transform: translateY(-1px);
      border-color: color-mix(in srgb, var(--hk-text) 24%, transparent);
      box-shadow:
        inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
        0 14px 32px -18px rgba(0, 0, 0, 0.58);
    }

    .tile:active,
    .tile.pressed {
      transform: scale(0.975);
    }

    .tile.active,
    .tile.lock-tile.locked,
    .tile.lock-tile.unlocked,
    .tile.lock-tile.moving,
    .tile.lock-tile.jammed,
    .tile.cover-tile.open,
    .tile.cover-tile.moving,
    .status-tile.active {
      background:
        linear-gradient(155deg, var(--glass-sheen, rgba(255, 255, 255, 0.13)), transparent 44%),
        linear-gradient(
          155deg,
          color-mix(in srgb, var(--tone) 48%, transparent) 0%,
          color-mix(in srgb, var(--tone) 24%, transparent) 60%,
          color-mix(in srgb, var(--tone) 14%, transparent) 100%
        ),
        color-mix(in srgb, var(--hk-bg) 58%, transparent);
      border-color: color-mix(in srgb, var(--tone) 58%, transparent);
      box-shadow:
        inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
        0 12px 28px -16px color-mix(in srgb, var(--tone) 72%, transparent);
    }

    .tile .icon-wrap {
      width: 38px;
      height: 38px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--hk-text) 8%, transparent);
      box-shadow: inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18));
    }

    .tile.active .icon-wrap,
    .tile.lock-tile.locked .icon-wrap,
    .tile.lock-tile.unlocked .icon-wrap,
    .tile.lock-tile.moving .icon-wrap,
    .tile.lock-tile.jammed .icon-wrap,
    .tile.cover-tile.open .icon-wrap,
    .tile.cover-tile.moving .icon-wrap,
    .status-tile.active .status-icon {
      background: color-mix(in srgb, var(--tone) 30%, transparent);
      color: color-mix(in srgb, var(--tone) 86%, var(--hk-text));
    }

    .climate-tile {
      background:
        linear-gradient(155deg, var(--glass-sheen, rgba(255, 255, 255, 0.11)), transparent 42%),
        color-mix(in srgb, var(--hk-bg) 68%, transparent);
      -webkit-backdrop-filter: blur(18px) saturate(1.35);
      backdrop-filter: blur(18px) saturate(1.35);
      border-color: color-mix(in srgb, var(--hk-text) 14%, transparent);
      box-shadow:
        inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
        0 12px 30px -20px rgba(0, 0, 0, 0.55);
    }

    .climate-tile[data-mode="heat"],
    .climate-tile[data-mode="cool"],
    .climate-tile[data-mode="heat_cool"],
    .climate-tile[data-mode="auto"],
    .climate-tile[data-mode="dry"],
    .climate-tile[data-mode="fan_only"] {
      background:
        radial-gradient(
          120% 120% at 0% 0%,
          color-mix(in srgb, var(--climate-color) 26%, transparent),
          transparent 58%
        ),
        linear-gradient(155deg, var(--glass-sheen, rgba(255, 255, 255, 0.12)), transparent 42%),
        linear-gradient(
          155deg,
          color-mix(in srgb, var(--climate-color) 30%, transparent) 0%,
          color-mix(in srgb, var(--climate-color) 12%, transparent) 58%,
          transparent 100%
        ),
        color-mix(in srgb, var(--hk-bg) 62%, transparent);
      border-color: color-mix(in srgb, var(--climate-color) 48%, var(--hk-line));
      box-shadow:
        inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
        0 12px 28px -18px color-mix(in srgb, var(--climate-color) 62%, transparent);
    }

    .metric-tile {
      background:
        linear-gradient(155deg, var(--glass-sheen, rgba(255, 255, 255, 0.1)), transparent 44%),
        color-mix(in srgb, var(--hk-bg) 70%, transparent);
      -webkit-backdrop-filter: blur(16px) saturate(1.3);
      backdrop-filter: blur(16px) saturate(1.3);
      border-color: color-mix(in srgb, var(--hk-text) 13%, transparent);
      box-shadow: inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18));
      border-radius: 17px;
    }

    .metric-tile[data-tone="good"],
    .metric-tile[data-tone="yellow"],
    .metric-tile[data-tone="orange"],
    .metric-tile[data-tone="warn"],
    .metric-tile[data-tone="bad"] {
      background:
        linear-gradient(155deg, var(--glass-sheen, rgba(255, 255, 255, 0.12)), transparent 44%),
        linear-gradient(
          155deg,
          color-mix(in srgb, var(--tone) 34%, transparent) 0%,
          color-mix(in srgb, var(--tone) 16%, transparent) 62%,
          transparent 100%
        ),
        color-mix(in srgb, var(--hk-bg) 64%, transparent);
      border-color: color-mix(in srgb, var(--tone) 52%, var(--hk-line));
      box-shadow:
        inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
        0 10px 24px -18px color-mix(in srgb, var(--tone) 58%, transparent);
    }

    @container (max-width: 460px) {
      .room {
        gap: 16px;
        padding: 0 0 4px;
      }

      .group-head,
      .subgroup-head {
        margin-bottom: 7px;
      }

      .tile-grid,
      .status-grid,
      .metric-grid {
        gap: 8px;
      }

      .board-subgroups {
        --hk-board-tile-w: 132px;
        gap: 10px 12px;
      }

      .climate-tile {
        grid-template-columns: 112px minmax(0, 1fr);
        gap: 11px;
        padding: 11px;
        min-height: 136px;
      }

      .dial {
        width: 112px;
        height: 112px;
      }

      .dial-target {
        font-size: 24px;
      }

      .tile {
        min-height: 94px;
        padding: 10px;
        gap: 8px;
        border-radius: 16px;
      }

      .tile .icon-wrap {
        width: 32px;
        height: 32px;
        border-radius: 10px;
        --mdc-icon-size: 19px;
      }

      .tile-name {
        font-size: 12px;
      }

      .tile-state {
        font-size: 10.5px;
      }

      .metric-tile,
      .status-tile {
        min-height: 82px;
        padding: 10px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      *,
      *::before,
      *::after {
        animation-duration: 0.001ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.001ms !important;
        scroll-behavior: auto !important;
      }
    }
  `;

  class HomekitRoomCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._root = this.shadowRoot;
      this._config = null;
      this._hass = null;
      this._inv = null;
      this._refs = null;
      this._names = new Map();
      this._icons = new Map();
      this._boardSections = [];
      this._built = false;
      this._buildToken = 0;
      this._lastSig = "";
      this._pending = new Map();
      this._pendingTimers = new Map();
      this._climateQueues = new Map();
      this._cameraCards = [];
      this._toastTimer = 0;
      this._sliderActive = null;
      this._rangeActive = null;
      this._dialDrag = null;
      this._longPress = null;
      this._longPressTimer = 0;
      this._suppressClickUntil = 0;
      this._suppressClickEntity = null;
      this._interacting = false;
      this._labels = getDisplayLabels();
      this._labelsOff = onDisplayLabels(() => {
        this._labels = getDisplayLabels();
        if (this._built) {
          this._resetBuild();
          if (this._hass && this.isConnected) this._ensureBuilt();
        }
      });

      this._onClick = this._handleClick.bind(this);
      this._onInput = this._handleInput.bind(this);
      this._onChange = this._handleChange.bind(this);
      this._onKeydown = this._handleKeydown.bind(this);
      this._onPointerDown = this._handlePointerDown.bind(this);
      this._onPointerMove = this._handlePointerMove.bind(this);
      this._onPointerUp = this._handlePointerUp.bind(this);
      this._onContextMenu = this._handleContextMenu.bind(this);
      this._onPointerUpGlobal = this._handlePointerUp.bind(this);

      this._root.addEventListener("click", this._onClick);
      this._root.addEventListener("input", this._onInput);
      this._root.addEventListener("change", this._onChange);
      this._root.addEventListener("keydown", this._onKeydown);
      this._root.addEventListener("pointerdown", this._onPointerDown);
      this._root.addEventListener("pointermove", this._onPointerMove);
      this._root.addEventListener("pointerup", this._onPointerUp);
      this._root.addEventListener("pointercancel", this._onPointerUp);
      this._root.addEventListener("contextmenu", this._onContextMenu);
    }

    static getStubConfig() {
      return { area: "living_room" };
    }

    getCardSize() {
      return 8;
    }

    connectedCallback() {
      if (this._config && this._hass) this._ensureBuilt();
      this._spanInPopup();
    }

    disconnectedCallback() {
      this._cancelTimers();
      this._clearPendingTimers();
      this._pending.clear();
      this._sliderActive = null;
      this._rangeActive = null;
      this._dialDrag = null;
      this._interacting = false;
      this._dirty = false;
    }

    setConfig(config) {
      if (!config || typeof config !== "object" || Array.isArray(config)) {
        throw new Error("homekit-room-card: config must be an object");
      }
      const hasArea = typeof config.area === "string" && config.area.length > 0;
      const hasSections = Array.isArray(config.sections);
      if (!hasArea && !hasSections) {
        throw new Error("homekit-room-card: provide 'area' or 'sections'");
      }
      const next = { ...config };
      const changed =
        !this._config ||
        this._config.area !== next.area ||
        JSON.stringify(this._config) !== JSON.stringify(next);
      this._config = next;
      if (changed) {
        this._resetBuild();
        if (this._hass && this.isConnected) this._ensureBuilt();
      }
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._config) return;
      if (!this._built) {
        this._ensureBuilt();
        return;
      }
      this._updateCameraHass();
      const sig = this._signature();
      if (sig === this._lastSig) return;
      if (this._interacting) {
        this._dirty = true;
        return;
      }
      this._lastSig = sig;
      this._updateAll();
    }

    get hass() {
      return this._hass;
    }

    _resetBuild() {
      this._buildToken += 1;
      this._built = false;
      this._inv = null;
      this._refs = null;
      this._names = new Map();
      this._icons = new Map();
      this._boardSections = [];
      this._cameraCards = [];
      this._lastSig = "";
      this._pending.clear();
      this._cancelTimers();
      this._clearPendingTimers();
      this._sliderActive = null;
      this._rangeActive = null;
      this._dialDrag = null;
      this._interacting = false;
      this._suppressClickUntil = 0;
      this._suppressClickEntity = null;
      this._root.innerHTML = "";
    }

    _cancelTimers() {
      clearTimeout(this._toastTimer);
      clearTimeout(this._longPressTimer);
      this._longPress = null;
    }

    _clearPendingTimers() {
      for (const timer of this._pendingTimers.values()) clearTimeout(timer);
      this._pendingTimers.clear();
    }

    _ensureBuilt() {
      if (this._built || !this._config || !this._hass) return;
      if (!this._hass.states || !this._hass.entities) return;
      this._buildInventory();
      this._root.innerHTML = `<style>${STYLES}</style>${this._shellHtml()}`;
      this._refs = this._collectRefs();
      this._built = true;
      this._bindDials();
      this._lastSig = this._signature();
      this._updateAll();
      this._mountCameras();
      this._spanInPopup();
    }

    _spanInPopup() {
      // Homeslice renders popup cards inside a multi-column CSS grid. Let the
      // shared room card use the whole popup width instead of one column.
      requestAnimationFrame(() => {
        let node = this;
        for (let depth = 0; depth < 4 && node; depth += 1) {
          const parent = node.parentElement;
          if (!parent) break;
          if (parent.classList && parent.classList.contains("cards")) {
            node.style.gridColumn = "1 / -1";
            node.style.width = "100%";
            break;
          }
          node = parent;
        }
      });
    }

    _entityArea(entityId) {
      const hass = this._hass;
      const reg = hass.entities?.[entityId];
      if (reg?.area_id) return reg.area_id;
      let device = hass.devices?.[reg?.device_id];
      const seen = new Set();
      while (device && !device.area_id && device.parent_device_id && !seen.has(device.id)) {
        seen.add(device.id);
        device = hass.devices?.[device.parent_device_id];
      }
      return device?.area_id || null;
    }

    _deviceFor(entityId) {
      const reg = this._hass.entities?.[entityId];
      return reg?.device_id ? this._hass.devices?.[reg.device_id] : null;
    }

    _cleanName(raw, areaName) {
      let name = String(raw || "").trim();
      const base = String(areaName || "")
        .replace(/\s*\[[^\]]*\]\s*/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!name) return "";
      const prefixes = [];
      if (base) {
        prefixes.push(base, `Upper ${base}`, `Lower ${base}`, `Ground ${base}`, `Master ${base}`);
      }
      prefixes.sort((a, b) => b.length - a.length);
      for (const prefix of prefixes) {
        if (name.toLowerCase().startsWith(`${prefix.toLowerCase()} `)) {
          name = name.slice(prefix.length + 1);
          break;
        }
      }
      return name.replace(/\s+/g, " ").replace(/\bMYSA\b/gi, "Mysa").trim();
    }

    _displayName(entityId, domain, kind) {
      const st = this._hass.states?.[entityId];
      const reg = this._hass.entities?.[entityId];
      const raw = st?.attributes?.friendly_name || reg?.name || entityId;
      const cleaned =
        displayEntityName(entityId, "", true) || this._cleanName(raw, this._areaName);
      if (domain === "climate") {
        if (/mysa/i.test(raw) || /mysa/i.test(cleaned)) {
          const version = /(?:mysa\s*)?bb\s*v(\d+)/i.exec(raw) || /(?:mysa\s*)?bb\s*v(\d+)/i.exec(cleaned);
          return version ? `Mysa V${version[1]}` : "Mysa";
        }
        if (/air conditioner|mwhma/i.test(raw) || /air conditioner|mwhma/i.test(cleaned)) {
          return "Air Conditioner";
        }
        return cleaned || "Thermostat";
      }
      if (domain === "light") {
        if (/garage light/i.test(raw) || /garage light/i.test(cleaned)) return "Garage Light";
        return cleaned || "Light";
      }
      if (domain === "switch") return cleaned || "Plug";
      if (domain === "lock") {
        if (/door opener lock/i.test(raw) || /opener lock/i.test(cleaned)) return "Opener Lock";
        return cleaned || "Lock";
      }
      if (domain === "cover") {
        if (/garage/i.test(raw) || /garage/i.test(cleaned)) return "Garage Door";
        return cleaned || "Door";
      }
      if (domain === "camera") return cleaned || "Camera";
      if (domain === "binary_sensor") {
        if (kind === "moisture") {
          if (/sink/i.test(raw) || /sink/i.test(cleaned)) return "Sink Leak";
          return "Water Leak";
        }
        if (kind === "motion") return "Motion";
        if (kind === "occupancy") return "Presence";
        if (kind === "window" || /window/i.test(raw)) return "Window";
        if (/garage entrance door/i.test(raw) || /entrance door/i.test(cleaned)) return "Entrance Door";
        return cleaned || "Door";
      }
      return cleaned || entityId;
    }

    _areaEntityIds(area) {
      const hass = this._hass;
      const result = [];
      for (const entityId of Object.keys(hass.entities || {})) {
        if (!hass.states?.[entityId]) continue;
        const reg = hass.entities[entityId];
        if (reg?.hidden_by || reg?.disabled_by) continue;
        if (reg?.platform === "keyframe_lights") continue;
        if (this._entityArea(entityId) === area) result.push(entityId);
      }
      return result;
    }

    _selectEnvironment(area, areaIds) {
      const states = this._hass.states || {};
      const metrics = [];
      const numericState = (entityId) => {
        const st = states[entityId];
        return isAvailableState(st) && num(st.state) !== null;
      };
      const humidityUnit = () => "%";
      const metric = (key, label, icon, source, entityId, extra = {}) => ({
        key,
        label,
        icon,
        source,
        eid: entityId,
        ...extra,
      });

      const chooseSensor = (deviceClass, excludeRegex, patterns) => {
        const candidates = areaIds.filter((entityId) => {
          if (!entityId.startsWith("sensor.")) return false;
          const st = states[entityId];
          if (!numericState(entityId)) return false;
          if (st.attributes?.device_class !== deviceClass) return false;
          if (excludeRegex && excludeRegex.test(entityId)) return false;
          return true;
        });
        return pickByPattern(candidates, patterns);
      };

      const avgTemp = states[`sensor.${area}_avg_temperature`];
      let tempId = null;
      if (isAvailableState(avgTemp) && num(avgTemp.state) !== null) {
        tempId = `sensor.${area}_avg_temperature`;
      } else {
        tempId = chooseSensor(
          "temperature",
          /(air_conditioner|mwhma|discharge|coil|outdoor)/i,
          [/lwr02.*temperature/i, /alpstuga.*temperature/i, /mysa.*temperature/i, /temperature/i],
        );
      }
      if (tempId) {
        metrics.push(metric("temperature", "Temp", "mdi:thermometer", "state", tempId));
      } else {
        const climateId = areaIds.find((entityId) => {
          if (!entityId.startsWith("climate.")) return false;
          const st = states[entityId];
          return isAvailableState(st) && num(st.attributes?.current_temperature) !== null;
        });
        if (climateId) {
          metrics.push(
            metric("temperature", "Temp", "mdi:thermometer", "climate", climateId, {
              attr: "current_temperature",
            }),
          );
        }
      }

      const avgHumidity = states[`sensor.${area}_avg_humidity`];
      let humidityId = null;
      if (isAvailableState(avgHumidity) && num(avgHumidity.state) !== null) {
        humidityId = `sensor.${area}_avg_humidity`;
      } else {
        humidityId = chooseSensor(
          "humidity",
          /(air_conditioner|mwhma)/i,
          [/lwr02.*humidity/i, /alpstuga.*humidity/i, /mysa.*humidity/i, /humidity/i],
        );
      }
      if (humidityId) {
        metrics.push(metric("humidity", "Humidity", "mdi:water-percent", "state", humidityId, { unit: humidityUnit() }));
      } else {
        const climateId = areaIds.find((entityId) => {
          if (!entityId.startsWith("climate.")) return false;
          const st = states[entityId];
          return isAvailableState(st) && num(st.attributes?.current_humidity) !== null;
        });
        if (climateId) {
          metrics.push(
            metric("humidity", "Humidity", "mdi:water-percent", "climate", climateId, {
              attr: "current_humidity",
              unit: "%",
            }),
          );
        }
      }

      const airQualityId = pickByPattern(
        areaIds.filter((entityId) => {
          if (!entityId.startsWith("sensor.")) return false;
          const st = states[entityId];
          return isAvailableState(st) && /(?:_air_quality|^sensor\.air_quality)$/.test(entityId);
        }),
        [/air_quality$/i],
      );
      if (airQualityId) {
        metrics.push(metric("air_quality", "Air", "mdi:leaf", "state", airQualityId));
      }

      const co2Id = chooseSensor("carbon_dioxide", null, [/air_quality_monitor.*carbon_dioxide/i, /carbon_dioxide/i]);
      if (co2Id) metrics.push(metric("carbon_dioxide", "CO₂", "mdi:molecule-co2", "state", co2Id));

      const pm25Id = chooseSensor("pm25", null, [/air_quality_monitor.*pm2_5/i, /pm25/i]);
      if (pm25Id) metrics.push(metric("pm25", "PM2.5", "mdi:blur", "state", pm25Id));

      const luxId = chooseSensor("illuminance", null, [/lwr02.*illuminance/i, /illuminance/i]);
      if (luxId) metrics.push(metric("lux", "Light", "mdi:brightness-6", "state", luxId));

      return metrics;
    }

    _boardGlob(pattern, value) {
      const escaped = String(pattern)
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*");
      return new RegExp(`^${escaped}$`, "i").test(String(value));
    }

    _boardStateMatch(pattern, value) {
      if (typeof pattern === "string" && pattern.startsWith("/") && pattern.lastIndexOf("/") > 0) {
        const end = pattern.lastIndexOf("/");
        try {
          return new RegExp(pattern.slice(1, end), pattern.slice(end + 1)).test(String(value));
        } catch {
          return false;
        }
      }
      return String(value) === String(pattern);
    }

    _boardMatchesRule(entityId, rule, states) {
      if (!rule) return false;
      if (typeof rule === "string") return this._boardGlob(rule, entityId);
      const st = states[entityId];
      if (!st) return false;
      const attrs = st.attributes || {};
      const domain = entityId.split(".")[0];
      let checked = false;
      if (rule.entity_id != null) {
        checked = true;
        const patterns = Array.isArray(rule.entity_id) ? rule.entity_id : [rule.entity_id];
        if (!patterns.some((pattern) => this._boardGlob(pattern, entityId))) return false;
      }
      if (rule.domain != null) {
        checked = true;
        const domains = Array.isArray(rule.domain) ? rule.domain : [rule.domain];
        if (!domains.includes(domain)) return false;
      }
      if (rule.device_class != null) {
        checked = true;
        const classes = Array.isArray(rule.device_class) ? rule.device_class : [rule.device_class];
        if (!classes.includes(attrs.device_class)) return false;
      }
      if (rule.attributes && typeof rule.attributes === "object") {
        checked = true;
        for (const [key, expected] of Object.entries(rule.attributes)) {
          const actual = attrs[key];
          if (Array.isArray(expected) ? !expected.includes(actual) : actual !== expected) return false;
        }
      }
      if (rule.area_id != null || rule.floor_id != null) {
        checked = true;
        const areaId = this._entityArea(entityId);
        if (rule.area_id != null) {
          const areas = Array.isArray(rule.area_id) ? rule.area_id : [rule.area_id];
          if (!areas.includes(areaId)) return false;
        }
        if (rule.floor_id != null) {
          const floors = Array.isArray(rule.floor_id) ? rule.floor_id : [rule.floor_id];
          const floorId = areaId ? this._hass.areas?.[areaId]?.floor_id : null;
          if (!floors.includes(floorId)) return false;
        }
      }
      if (rule.state != null) {
        checked = true;
        const patterns = Array.isArray(rule.state) ? rule.state : [rule.state];
        if (!patterns.some((pattern) => this._boardStateMatch(pattern, st.state))) return false;
      }
      return checked;
    }

    _boardKind(entityId, st, opts = {}) {
      const domain = entityId.split(".")[0];
      const attrs = st?.attributes || {};
      const requested = String(opts.kind || "").toLowerCase();
      const aliases = {
        binary: "binary",
        binary_sensor: "binary",
        sensor: "metric",
        metric: "metric",
        status: "status",
        person: "person",
        toggle: "toggle",
        switch: "toggle",
        outlet: "outlet",
        light: "light",
        climate: "climate",
        lock: "lock",
        cover: "cover",
        camera: "camera",
        select: "select",
        input_select: "select",
        number: "number",
        input_number: "number",
        button: "button",
      };
      if (requested) return aliases[requested] || requested;
      if (domain === "light") return "light";
      if (domain === "climate") return "climate";
      if (domain === "lock") return "lock";
      if (domain === "cover") return "cover";
      if (domain === "camera") return "camera";
      if (domain === "switch") return attrs.device_class === "outlet" ? "outlet" : "toggle";
      if (domain === "input_boolean" || domain === "automation" || domain === "fan") return "toggle";
      if (domain === "binary_sensor") return "binary";
      if (domain === "person") return "person";
      if (domain === "device_tracker") return "status";
      if (domain === "select" || domain === "input_select") return "select";
      if (domain === "number" || domain === "input_number") return "number";
      if (domain === "button") return "button";
      if (domain === "sensor") return "metric";
      return "metric";
    }

    _boardMetricKey(entityId, st, opts = {}) {
      if (opts.metric) return String(opts.metric);
      const attrs = st?.attributes || {};
      const deviceClass = attrs.device_class;
      if (["battery", "power", "energy", "temperature", "humidity", "area", "duration"].includes(deviceClass)) {
        return deviceClass;
      }
      const unit = attrs.unit_of_measurement || "";
      if (unit === "%") return "percent";
      if (unit) return "number";
      return num(st?.state) !== null ? "number" : "status";
    }

    _defaultMetricIcon(metricKey) {
      if (metricKey === "battery") return "mdi:battery";
      if (metricKey === "power") return "mdi:flash";
      if (metricKey === "energy") return "mdi:lightning-bolt";
      if (metricKey === "temperature") return "mdi:thermometer";
      if (metricKey === "humidity") return "mdi:water-percent";
      if (metricKey === "percent") return "mdi:gauge";
      if (metricKey === "area") return "mdi:texture-box";
      if (metricKey === "duration") return "mdi:timer-outline";
      if (metricKey === "status" || metricKey === "text") return "mdi:information-outline";
      return "mdi:gauge";
    }

    _boardName(entityId, st, opts, kind, roomSpecific = false) {
      let name =
        opts.name ||
        opts.label ||
        (roomSpecific ? displayEntityName(entityId, "", true) : "") ||
        st.attributes?.friendly_name ||
        entityId;
      if (kind === "binary" && / water leak$/i.test(name)) {
        name = name.replace(/\s+water leak$/i, "");
      }
      return name;
    }

    _boardEntry(entityId, st, opts = {}, roomSpecific = false) {
      const domain = entityId.split(".")[0];
      const attrs = st.attributes || {};
      const kind = this._boardKind(entityId, st, opts);
      const name = this._boardName(entityId, st, opts, kind, roomSpecific);
      if (opts.icon) this._icons.set(entityId, opts.icon);
      this._names.set(entityId, name);
      if (kind === "metric") {
        const metricKey = this._boardMetricKey(entityId, st, opts);
        const icon = opts.icon || this._defaultMetricIcon(metricKey);
        const autoBatteryLabel =
          metricKey === "battery" && !opts.name
            ? name.replace(/\s+battery(?:\s+level)?$/i, "").trim() || name
            : name;
        return {
          entityId,
          kind,
          group: "metric",
          opts,
          entry: {
            eid: entityId,
            key: metricKey,
            label: opts.label || autoBatteryLabel,
            icon,
            unit: opts.unit,
            decimals: opts.decimals,
            format: opts.format,
            thresholds: opts.thresholds,
            tone: opts.tone,
            default_tone: opts.default_tone,
          },
        };
      }
      if (kind === "binary") {
        return {
          entityId,
          kind: "sensor",
          group: "status",
          opts,
          entry: { eid: entityId, kind: attrs.device_class || "binary" },
        };
      }
      if (kind === "person") {
        return { entityId, kind: "sensor", group: "status", opts, entry: { eid: entityId, kind: "person" } };
      }
      if (kind === "status") {
        return { entityId, kind: "sensor", group: "status", opts, entry: { eid: entityId, kind: "status" } };
      }
      const group = ["select", "number"].includes(kind)
        ? "control"
        : kind === "climate"
          ? "climate"
          : kind === "camera"
            ? "camera"
            : "tile";
      return { entityId, kind, group, opts, entry: entityId };
    }

    _buildBoardInventory() {
      const hass = this._hass;
      const states = hass.states || {};
      this._areaName = "";
      this._areaMissing = false;
      this._names = new Map();
      this._icons = new Map();
      const inv = {
        climate: [],
        lights: [],
        outlets: [],
        locks: [],
        covers: [],
        cameras: [],
        sensors: [],
        env: [],
        outletPower: new Map(),
        toggles: [],
        metrics: [],
        selects: [],
        numbers: [],
        buttons: [],
      };
      const used = new Set();
      const sections = [];
      for (const raw of Array.isArray(this._config.sections) ? this._config.sections : []) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        let candidates = [];
        if (Array.isArray(raw.entities)) {
          for (const item of raw.entities) {
            const opts = typeof item === "string" ? { entity: item } : { ...(item || {}) };
            const entityId = opts.entity || opts.entity_id;
            if (entityId || opts.navigation_path) candidates.push({ entityId, opts });
          }
        } else if (Array.isArray(raw.include)) {
          const excludes = Array.isArray(raw.exclude) ? raw.exclude : [];
          for (const entityId of Object.keys(states)) {
            if (used.has(entityId)) continue;
            let ruleMatch = null;
            for (const rule of raw.include) {
              if (this._boardMatchesRule(entityId, rule, states)) {
                ruleMatch = rule;
                break;
              }
            }
            if (!ruleMatch) continue;
            if (excludes.some((rule) => this._boardMatchesRule(entityId, rule, states))) continue;
            const opts = { ...(raw.options || {}), ...(ruleMatch.options || {}) };
            candidates.push({ entityId, opts });
          }
          if (raw.sort !== false) {
            if (raw.sort === "state") {
              candidates.sort((a, b) => {
                const av = num(states[a.entityId]?.state);
                const bv = num(states[b.entityId]?.state);
                if (av !== null && bv !== null) return av - bv;
                return String(states[a.entityId]?.state || "").localeCompare(String(states[b.entityId]?.state || ""));
              });
            } else {
              candidates.sort((a, b) =>
                String(states[a.entityId]?.attributes?.friendly_name || a.entityId).localeCompare(
                  String(states[b.entityId]?.attributes?.friendly_name || b.entityId),
                ),
              );
            }
          }
        }
        const roomSpecific = raw.group_by === "area";
        const entries = [];
        for (const { entityId, opts } of candidates) {
          if (!entityId) {
            if (!opts.navigation_path) continue;
            entries.push({
              entityId: null,
              kind: "link",
              group: "tile",
              opts,
              name: opts.name || opts.title || opts.label || "Open",
              icon: opts.icon || "mdi:arrow-top-right",
              navigationPath: opts.navigation_path,
            });
            continue;
          }
          if (used.has(entityId)) continue;
          const st = states[entityId];
          if (!st) continue;
          const item = this._boardEntry(entityId, st, opts, roomSpecific);
          if (!item) continue;
          used.add(entityId);
          entries.push(item);
          if (item.kind === "sensor") inv.sensors.push(item.entry);
          else if (item.kind === "metric") inv.metrics.push(item.entry);
          else if (item.kind === "select") inv.selects.push(entityId);
          else if (item.kind === "number") inv.numbers.push(entityId);
          else if (item.kind === "button") inv.buttons.push(entityId);
          else if (item.kind === "light") inv.lights.push(entityId);
          else if (item.kind === "outlet") inv.outlets.push(entityId);
          else if (item.kind === "toggle") inv.toggles.push(entityId);
          else if (item.kind === "lock") inv.locks.push(entityId);
          else if (item.kind === "cover") inv.covers.push(entityId);
          else if (item.kind === "climate") inv.climate.push(entityId);
          else if (item.kind === "camera") inv.cameras.push(entityId);
        }
        if (!entries.length) continue;
        const kinds = new Set(entries.map((item) => item.kind));
        let layout = raw.layout;
        if (!layout) {
          if (kinds.size === 1) {
            const only = [...kinds][0];
            layout =
              only === "climate"
                ? "climate-grid"
                : only === "metric"
                  ? "metric-grid"
                  : only === "sensor"
                    ? "status-grid"
                    : only === "select" || only === "number"
                      ? "control-grid"
                      : only === "camera"
                        ? "camera-grid"
                        : "tile-grid";
          } else if ([...kinds].every((kind) => kind === "select" || kind === "number")) {
            layout = "control-grid";
          } else if ([...kinds].every((kind) => kind === "sensor")) {
            layout = "status-grid";
          } else {
            layout = "tile-grid";
          }
        }
        const navigationPath =
          raw.navigation_path || (raw.tap_action && raw.tap_action.navigation_path) || "";
        let groups = null;
        if (raw.group_by === "area") {
          const byArea = new Map();
          for (const item of entries) {
            const areaId = item.entityId ? this._entityArea(item.entityId) : null;
            const area = areaId ? this._hass.areas?.[areaId] : null;
            const key = areaId || "__unassigned";
            if (!byArea.has(key)) {
              byArea.set(key, {
                id: areaId || "",
                title: area?.name || "Unassigned",
                icon: area?.icon || "mdi:map-marker-question-outline",
                items: [],
              });
            }
            byArea.get(key).items.push(item);
          }
          groups = [...byArea.values()].sort((a, b) => {
            const rankA = roomRank(a.id);
            const rankB = roomRank(b.id);
            if (rankA !== rankB) return rankA - rankB;
            if (!a.id && b.id) return 1;
            if (a.id && !b.id) return -1;
            return a.title.localeCompare(b.title);
          });
        }
        sections.push({
          title: raw.title || "",
          icon: raw.icon || "",
          layout,
          navigationPath,
          items: entries,
          groups,
        });
      }
      this._inv = inv;
      this._boardSections = sections;
      this._allIds = [...new Set([...used, ...this._climateAuxIds(inv.climate)])];
    }

    _buildInventory() {
      if (Array.isArray(this._config.sections) && !this._config.area) {
        this._buildBoardInventory();
        return;
      }
      const hass = this._hass;
      const area = this._config.area;
      this._areaName = hass.areas?.[area]?.name || area;
      this._areaMissing = !hass.areas?.[area];
      const areaIds = this._areaEntityIds(area);
      const inv = {
        climate: [],
        lights: [],
        outlets: [],
        locks: [],
        covers: [],
        cameras: [],
        sensors: [],
        env: [],
        outletPower: new Map(),
        toggles: [],
        metrics: [],
        selects: [],
        numbers: [],
        buttons: [],
      };
      if (this._areaMissing) {
        this._inv = inv;
        this._names = new Map();
        this._allIds = [];
        return;
      }

      const excluded = new Set(Array.isArray(this._config.exclude) ? this._config.exclude : []);
      for (const entityId of areaIds) {
        if (excluded.has(entityId)) continue;
        const st = hass.states[entityId];
        if (!st) continue;
        const domain = entityId.split(".")[0];
        const attrs = st.attributes || {};
        if (domain === "climate") {
          inv.climate.push(entityId);
        } else if (domain === "light") {
          if (/(?:^|_)led$/i.test(entityId) || /rt_be92u_led/i.test(entityId)) continue;
          inv.lights.push(entityId);
        } else if (domain === "switch" && attrs.device_class === "outlet") {
          inv.outlets.push(entityId);
        } else if (domain === "lock") {
          inv.locks.push(entityId);
        } else if (domain === "cover") {
          inv.covers.push(entityId);
        } else if (domain === "camera") {
          if (/_map(?:_\d+)?$/i.test(entityId)) continue;
          inv.cameras.push(entityId);
        } else if (
          domain === "binary_sensor" &&
          ["door", "window", "moisture", "motion", "occupancy"].includes(attrs.device_class)
        ) {
          if (/(?:car|cat|dog|person|all)_occupancy|combined_occupancy/i.test(entityId)) continue;
          inv.sensors.push({ eid: entityId, kind: attrs.device_class });
        }
      }

      inv.env = this._selectEnvironment(area, areaIds);

      const powerByDevice = new Map();
      for (const entityId of areaIds) {
        if (!entityId.startsWith("sensor.")) continue;
        const st = hass.states[entityId];
        if (!st || st.attributes?.device_class !== "power") continue;
        const deviceId = hass.entities[entityId]?.device_id;
        if (deviceId && !powerByDevice.has(deviceId)) powerByDevice.set(deviceId, entityId);
      }
      for (const entityId of inv.outlets) {
        const deviceId = hass.entities[entityId]?.device_id;
        if (deviceId && powerByDevice.has(deviceId)) {
          inv.outletPower.set(entityId, powerByDevice.get(deviceId));
        }
      }

      const label = (entityId, kind) => {
        const domain = entityId.split(".")[0];
        return this._displayName(entityId, domain, kind);
      };
      inv.climate.sort((a, b) => label(a).localeCompare(label(b)));
      inv.lights.sort((a, b) => label(a).localeCompare(label(b)));
      inv.outlets.sort((a, b) => label(a).localeCompare(label(b)));
      inv.locks.sort((a, b) => label(a).localeCompare(label(b)));
      inv.covers.sort((a, b) => label(a).localeCompare(label(b)));
      inv.cameras.sort((a, b) => label(a).localeCompare(label(b)));
      inv.sensors.sort((a, b) => label(a.eid, a.kind).localeCompare(label(b.eid, b.kind)));

      this._names = new Map();
      for (const id of inv.climate) this._names.set(id, label(id));
      for (const id of inv.lights) this._names.set(id, label(id));
      for (const id of inv.outlets) this._names.set(id, label(id));
      for (const id of inv.locks) this._names.set(id, label(id));
      for (const id of inv.covers) this._names.set(id, label(id));
      for (const id of inv.cameras) this._names.set(id, label(id));
      for (const sensor of inv.sensors) this._names.set(sensor.eid, label(sensor.eid, sensor.kind));

      this._inv = inv;
      this._allIds = [
        ...new Set([
          ...inv.climate,
          ...this._climateAuxIds(inv.climate),
          ...inv.lights,
          ...inv.outlets,
          ...inv.locks,
          ...inv.covers,
          ...inv.sensors.map((sensor) => sensor.eid),
          ...inv.env.map((entry) => entry.eid),
          ...inv.outletPower.values(),
        ]),
      ];
    }

    _shellHtml() {
      if (Array.isArray(this._config.sections) && !this._config.area) {
        return this._boardShellHtml();
      }
      if (this._areaMissing) {
        return `<ha-card class="root-card"><div class="room"><div class="empty">
          <ha-icon icon="mdi:home-alert-outline"></ha-icon>
          <p>Area “${escapeHtml(this._config.area)}” was not found in Home Assistant.</p>
        </div></div></ha-card>`;
      }
      const inv = this._inv;
      const html = [];
      if (inv.lights.length) {
        html.push(this._sectionHtml("Lights", "mdi:lightbulb-group-outline", "tile-grid", inv.lights.map((entityId) => this._lightHtml(entityId)).join("")));
      }
      if (inv.climate.length) {
        html.push(this._sectionHtml("Climate", "mdi:thermostat", "climate-grid", inv.climate.map((entityId) => this._climateHtml(entityId)).join("")));
      }
      if (inv.outlets.length) {
        html.push(this._sectionHtml("Outlets", "mdi:power-socket", "tile-grid", inv.outlets.map((entityId) => this._outletHtml(entityId)).join("")));
      }
      if (inv.covers.length || inv.locks.length) {
        html.push(
          this._sectionHtml(
            "Doors & Locks",
            "mdi:door-closed-lock",
            "tile-grid",
            [...inv.covers.map((entityId) => this._coverHtml(entityId)), ...inv.locks.map((entityId) => this._lockHtml(entityId))].join(""),
          ),
        );
      }
      if (inv.sensors.length) {
        html.push(
          this._sectionHtml(
            "Sensors",
            "mdi:shield-home-outline",
            "status-grid",
            inv.sensors.map((sensor) => this._sensorHtml(sensor)).join(""),
          ),
        );
      }
      if (inv.env.length) {
        html.push(
          this._sectionHtml(
            "Environment",
            "mdi:leaf",
            "metric-grid",
            inv.env.map((entry) => this._metricHtml(entry)).join(""),
          ),
        );
      }
      if (inv.cameras.length) {
        html.push(
          this._sectionHtml(
            "Cameras",
            "mdi:cctv",
            "camera-grid",
            inv.cameras.map((entityId) => this._cameraHtml(entityId)).join(""),
          ),
        );
      }
      if (!html.length) {
        html.push(`<div class="empty">
          <ha-icon icon="mdi:home-outline"></ha-icon>
          <p>No accessories are assigned to this room yet.</p>
        </div>`);
      }
      const roomId = this._config.area;
      const toolbar = `<div class="room-toolbar">
        <div class="room-heading"><ha-icon icon="${escapeHtml(this._hass?.areas?.[roomId]?.icon || "mdi:home-outline")}"></ha-icon><span>${escapeHtml(this._areaName)}</span></div>
        <a class="room-activity" href="/dashboard-activity/overview?room=${encodeURIComponent(roomId)}"><ha-icon icon="mdi:timeline-clock-outline"></ha-icon><span>Activity</span></a>
      </div>`;
      return `<ha-card class="root-card"><div class="room">${toolbar}${html.join("")}<div class="toast" role="status" aria-live="polite"></div></div></ha-card>`;
    }

    _boardShellHtml() {
      const html = this._boardSections
        .map((section) => {
          if (Array.isArray(section.groups)) {
            const content = section.groups
              .map((group) => {
                const items = group.items.map((item) => this._boardItemHtml(item)).join("");
                const cols = Math.min(Math.max(group.items.length, 1), 4);
                return `<div class="board-subgroup" data-area="${escapeHtml(group.id || "unassigned")}" style="--room-cols:${cols}">
                  <div class="subgroup-head"><ha-icon icon="${escapeHtml(group.icon)}"></ha-icon><h4 class="subgroup-title">${escapeHtml(group.title)}</h4></div>
                  <div class="${escapeHtml(section.layout)}">${items}</div>
                </div>`;
              })
              .join("");
            return this._sectionHtml(
              escapeHtml(section.title),
              escapeHtml(section.icon),
              "board-subgroups",
              content,
              section.navigationPath,
            );
          }
          const content = section.items.map((item) => this._boardItemHtml(item)).join("");
          return this._sectionHtml(
            escapeHtml(section.title),
            escapeHtml(section.icon),
            section.layout,
            content,
            section.navigationPath,
          );
        })
        .join("");
      return `<ha-card class="root-card"${html ? "" : ' data-empty="true"'}><div class="room board">${html}<div class="toast" role="status" aria-live="polite"></div></div></ha-card>`;
    }

    _boardItemHtml(item) {
      switch (item.kind) {
        case "light":
          return this._lightHtml(item.entityId);
        case "outlet":
          return this._outletHtml(item.entityId);
        case "toggle":
          return this._toggleHtml(item.entityId);
        case "lock":
          return this._lockHtml(item.entityId);
        case "cover":
          return this._coverHtml(item.entityId);
        case "climate":
          return this._climateHtml(item.entityId);
        case "camera":
          return this._cameraHtml(item.entityId);
        case "sensor":
          return this._sensorHtml(item.entry);
        case "metric":
          return this._boardMetricHtml(item.entry);
        case "select":
          return this._selectHtml(item.entityId);
        case "number":
          return this._numberHtml(item.entityId);
        case "button":
          return this._buttonHtml(item.entityId, item.opts);
        case "link":
          return this._linkHtml(item);
        default:
          return "";
      }
    }

    _sectionHtml(title, icon, className, content, navigationPath = "") {
      const head = `<ha-icon icon="${icon}"></ha-icon><h3 class="group-title">${title}</h3>`;
      const header = navigationPath
        ? `<a class="group-head group-link" href="${escapeHtml(navigationPath)}">${head}</a>`
        : `<header class="group-head">${head}</header>`;
      if (!title && !icon) {
        return `<section class="group"><div class="${className}">${content}</div></section>`;
      }
      return `<section class="group">
        ${header}
        <div class="${className}">${content}</div>
      </section>`;
    }

    _activityButton(entityId, name) {
      return `<button class="tile-activity" type="button" data-action="activity" data-entity="${escapeHtml(entityId)}" title="View activity for ${escapeHtml(name)}" aria-label="View activity for ${escapeHtml(name)}"><ha-icon icon="mdi:chart-timeline-variant"></ha-icon></button>`;
    }

    _icon(name) {
      return `<ha-icon icon="${name}"></ha-icon>`;
    }

    _lightHtml(entityId) {
      const name = this._names.get(entityId) || this._displayName(entityId, "light");
      const icon = this._icons.get(entityId) || "mdi:lightbulb";
      return `<div class="tile light-tile" role="button" tabindex="0" data-action="toggle" data-domain="light" data-entity="${escapeHtml(entityId)}" aria-label="${escapeHtml(name)}" aria-pressed="false">
        ${this._activityButton(entityId, name)}
        <div class="tile-top"><span class="icon-wrap">${this._icon(icon)}</span></div>
        <div class="tile-meta"><div class="tile-name">${escapeHtml(name)}</div><div class="tile-state">Off</div></div>
        <div class="brightness"><input class="brightness-slider" type="range" min="0" max="100" step="1" data-entity="${escapeHtml(entityId)}" aria-label="${escapeHtml(name)} brightness" disabled></div>
      </div>`;
    }

    _outletHtml(entityId) {
      const name = this._names.get(entityId) || this._displayName(entityId, "switch");
      const icon = this._icons.get(entityId) || "mdi:power-socket";
      return `<div class="tile outlet-tile" role="button" tabindex="0" data-action="toggle" data-domain="switch" data-entity="${escapeHtml(entityId)}" aria-label="${escapeHtml(name)}" aria-pressed="false">
        ${this._activityButton(entityId, name)}
        <div class="tile-top"><span class="icon-wrap">${this._icon(icon)}</span></div>
        <div class="tile-meta"><div class="tile-name">${escapeHtml(name)}</div><div class="tile-state">Off</div></div>
      </div>`;
    }

    _toggleHtml(entityId) {
      const name = this._names.get(entityId) || this._displayName(entityId, "switch");
      const domain = entityId.split(".")[0];
      const icon = this._icons.get(entityId) || "mdi:toggle-switch-off-outline";
      return `<div class="tile toggle-tile" role="button" tabindex="0" data-action="toggle" data-domain="${escapeHtml(domain)}" data-entity="${escapeHtml(entityId)}" aria-label="${escapeHtml(name)}" aria-pressed="false">
        ${this._activityButton(entityId, name)}
        <div class="tile-top"><span class="icon-wrap">${this._icon(icon)}</span></div>
        <div class="tile-meta"><div class="tile-name">${escapeHtml(name)}</div><div class="tile-state">Off</div></div>
      </div>`;
    }

    _linkHtml(item) {
      return `<a class="tile button-tile link-tile" href="${escapeHtml(item.navigationPath)}" aria-label="${escapeHtml(item.name)}">
        <div class="tile-top"><span class="icon-wrap">${this._icon(item.icon)}</span></div>
        <div class="tile-meta"><div class="tile-name">${escapeHtml(item.name)}</div><div class="tile-state">${escapeHtml(item.opts.action_label || "Open")}</div></div>
      </a>`;
    }

    _buttonHtml(entityId, opts = {}) {
      const name = this._names.get(entityId) || entityId;
      const icon = this._icons.get(entityId) || "mdi:gesture-tap-button";
      const actionLabel = opts.action_label || "Tap to run";
      return `<div class="tile button-tile" role="button" tabindex="0" data-action="press" data-entity="${escapeHtml(entityId)}" aria-label="${escapeHtml(name)}">
        <div class="tile-top"><span class="icon-wrap">${this._icon(icon)}</span></div>
        <div class="tile-meta"><div class="tile-name">${escapeHtml(name)}</div><div class="tile-state">${escapeHtml(actionLabel)}</div></div>
      </div>`;
    }

    _selectHtml(entityId) {
      const name = this._names.get(entityId) || entityId;
      const icon = this._icons.get(entityId) || "mdi:format-list-bulleted";
      const st = this._hass.states?.[entityId];
      const options = Array.isArray(st?.attributes?.options) ? st.attributes.options : [];
      const markup = options
        .map(
          (option) =>
            `<option value="${escapeHtml(String(option))}">${escapeHtml(titleCase(String(option).replace(/_/g, " ")))}</option>`,
        )
        .join("");
      const current = st?.state ? titleCase(String(st.state).replace(/_/g, " ")) : "—";
      return `<div class="tile control-tile select-tile" data-entity="${escapeHtml(entityId)}">
        <div class="control-head"><span class="icon-wrap">${this._icon(icon)}</span><div class="tile-meta"><div class="tile-name">${escapeHtml(name)}</div><div class="tile-state">${escapeHtml(current)}</div></div></div>
        <select class="hk-select" data-entity="${escapeHtml(entityId)}" aria-label="${escapeHtml(name)}">${markup}</select>
      </div>`;
    }

    _numberHtml(entityId) {
      const name = this._names.get(entityId) || entityId;
      const icon = this._icons.get(entityId) || "mdi:tune-variant";
      const st = this._hass.states?.[entityId];
      const attrs = st?.attributes || {};
      const min = num(attrs.min) ?? 0;
      const max = num(attrs.max) ?? 100;
      const step = num(attrs.step) ?? 1;
      const value = num(st?.state) ?? min;
      return `<div class="tile control-tile number-tile" data-entity="${escapeHtml(entityId)}">
        <div class="control-head"><span class="icon-wrap">${this._icon(icon)}</span><div class="tile-meta"><div class="tile-name">${escapeHtml(name)}</div><div class="tile-state">—</div></div></div>
        <input class="number-range" type="range" data-entity="${escapeHtml(entityId)}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${escapeHtml(name)}">
      </div>`;
    }

    _lockHtml(entityId) {
      const name = this._names.get(entityId) || this._displayName(entityId, "lock");
      const icon = this._icons.get(entityId) || "mdi:lock";
      return `<div class="tile lock-tile" role="button" tabindex="0" data-action="toggle" data-domain="lock" data-entity="${escapeHtml(entityId)}" aria-label="${escapeHtml(name)}" aria-pressed="false">
        ${this._activityButton(entityId, name)}
        <div class="tile-top"><span class="icon-wrap">${this._icon(icon)}</span></div>
        <div class="tile-meta"><div class="tile-name">${escapeHtml(name)}</div><div class="tile-state">Locked</div></div>
      </div>`;
    }

    _coverHtml(entityId) {
      const name = this._names.get(entityId) || this._displayName(entityId, "cover");
      const icon = this._icons.get(entityId) || "mdi:garage";
      return `<div class="tile cover-tile" role="button" tabindex="0" data-action="toggle" data-domain="cover" data-entity="${escapeHtml(entityId)}" aria-label="${escapeHtml(name)}" aria-pressed="false">
        ${this._activityButton(entityId, name)}
        <div class="tile-top"><span class="icon-wrap">${this._icon(icon)}</span></div>
        <div class="tile-meta"><div class="tile-name">${escapeHtml(name)}</div><div class="tile-state">Closed</div></div>
      </div>`;
    }

    _climateHtml(entityId) {
      const st = this._hass.states[entityId];
      const attrs = st?.attributes || {};
      const name = this._names.get(entityId) || this._displayName(entityId, "climate");
      const modes = Array.isArray(attrs.hvac_modes) && attrs.hvac_modes.length ? attrs.hvac_modes : ALL_CLIMATE_MODES;
      const chips = modes
        .map((mode) => `<button class="mode-chip" type="button" data-action="climate-mode" data-entity="${escapeHtml(entityId)}" data-mode="${escapeHtml(mode)}" aria-pressed="false">${escapeHtml(MODE_LABELS[mode] || titleCase(mode))}</button>`)
        .join("");
      return `<div class="climate-tile" data-entity="${escapeHtml(entityId)}" data-mode="off">
        ${this._activityButton(entityId, name)}
        <div class="dial" role="slider" tabindex="0" data-entity="${escapeHtml(entityId)}" aria-label="${escapeHtml(name)} target temperature" aria-valuemin="7" aria-valuemax="35" aria-valuenow="20" aria-valuetext="Target temperature">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle class="dial-track" cx="60" cy="60" r="${ARC_RADIUS}" transform="rotate(135 60 60)" stroke-dasharray="${ARC_LENGTH} ${ARC_CIRCUMFERENCE}"></circle>
            <circle class="dial-value" cx="60" cy="60" r="${ARC_RADIUS}" transform="rotate(135 60 60)" stroke-dasharray="0 ${ARC_CIRCUMFERENCE}"></circle>
            <g class="dial-knob"><circle cx="60" cy="${60 - ARC_RADIUS}" r="5.5"></circle></g>
          </svg>
          <div class="dial-center"><span class="dial-target">—</span><span class="dial-current">Off</span></div>
        </div>
        <div class="climate-info">
          <div class="climate-heading">
            <span class="climate-icon">${this._icon(this._icons.get(entityId) || "mdi:thermostat")}</span>
            <div><div class="climate-name">${escapeHtml(name)}</div><div class="climate-status">Off</div></div>
          </div>
          <div class="mode-row">${chips}</div>
          <div class="climate-detail" hidden></div>
          <div class="climate-foot">
            <div class="climate-metrics">
              <span class="climate-humidity" title="Humidity" hidden>${this._icon("mdi:water-percent")}<span class="climate-humidity-value">—</span></span>
              <span class="climate-power" title="Power" hidden>${this._icon("mdi:flash")}<span class="climate-power-value">—</span></span>
            </div>
            <div class="step-btns">
              <button class="round-btn" type="button" data-action="climate-step" data-entity="${escapeHtml(entityId)}" data-delta="-1" aria-label="Decrease ${escapeHtml(name)} target temperature">−</button>
              <button class="round-btn" type="button" data-action="climate-step" data-entity="${escapeHtml(entityId)}" data-delta="1" aria-label="Increase ${escapeHtml(name)} target temperature">+</button>
            </div>
          </div>
        </div>
      </div>`;
    }

    _sensorHtml(sensor) {
      const name = this._names.get(sensor.eid) || this._displayName(sensor.eid, "binary_sensor", sensor.kind);
      let icon = this._icons.get(sensor.eid);
      if (!icon) {
        icon =
          sensor.kind === "moisture"
            ? "mdi:water-check"
            : sensor.kind === "motion"
              ? "mdi:motion-sensor"
              : sensor.kind === "occupancy"
                ? "mdi:radar"
                : sensor.kind === "person"
                  ? "mdi:account"
                  : sensor.kind === "status"
                    ? "mdi:information-outline"
                    : sensor.kind === "binary"
                      ? "mdi:checkbox-blank-circle-outline"
                      : /window/i.test(name)
                        ? "mdi:window-closed-variant"
                        : "mdi:door-closed";
      }
      return `<div class="status-tile" data-kind="${escapeHtml(sensor.kind)}" data-entity="${escapeHtml(sensor.eid)}">
        ${this._activityButton(sensor.eid, name)}
        <span class="status-icon">${this._icon(icon)}</span>
        <div class="status-copy"><div class="status-name">${escapeHtml(name)}</div><div class="status-state">—</div></div>
      </div>`;
    }

    _metricHtml(entry) {
      return `<div class="metric-tile" data-metric="${escapeHtml(entry.key)}" data-tone="neutral">
        ${entry.eid && entry.eid.includes(".") ? this._activityButton(entry.eid, entry.label) : ""}
        <span class="metric-icon">${this._icon(entry.icon)}</span>
        <div class="metric-copy"><div class="metric-label">${escapeHtml(entry.label)}</div><div class="metric-value">—</div></div>
      </div>`;
    }

    _boardMetricHtml(entry) {
      return `<div class="metric-tile" data-metric="${escapeHtml(entry.key)}" data-entity="${escapeHtml(entry.eid)}" data-tone="neutral" title="${escapeHtml(entry.label)}">
        ${entry.eid ? this._activityButton(entry.eid, entry.label) : ""}
        <span class="metric-icon">${this._icon(entry.icon)}</span>
        <div class="metric-copy"><div class="metric-label">${escapeHtml(entry.label)}</div><div class="metric-value">—</div></div>
      </div>`;
    }

    _cameraHtml(entityId) {
      const name = this._names.get(entityId) || this._displayName(entityId, "camera");
      return `<div class="camera-slot" data-entity="${escapeHtml(entityId)}">
        <div class="camera-placeholder" role="button" tabindex="0" data-camera="${escapeHtml(entityId)}" aria-label="Open ${escapeHtml(name)} camera">
          ${this._icon("mdi:cctv")}
          <span>${escapeHtml(name)}</span>
        </div>
      </div>`;
    }

    _collectRefs() {
      const root = this._root;
      const refs = {
        toast: root.querySelector(".toast"),
        lights: new Map(),
        outlets: new Map(),
        locks: new Map(),
        covers: new Map(),
        climate: new Map(),
        sensors: new Map(),
        env: new Map(),
        toggles: new Map(),
        metrics: new Map(),
        selects: new Map(),
        numbers: new Map(),
        buttons: new Map(),
      };
      const inv = this._inv;
      const selector = (entityId) => `[data-entity="${entityId}"]`;
      for (const entityId of inv.lights) {
        const el = root.querySelector(`.light-tile${selector(entityId)}`);
        refs.lights.set(entityId, {
          el,
          stateEl: el?.querySelector(".tile-state"),
          iconEl: el?.querySelector(".icon-wrap ha-icon"),
          slider: el?.querySelector(".brightness-slider"),
          sliderWrap: el?.querySelector(".brightness"),
        });
      }
      for (const entityId of inv.outlets) {
        const el = root.querySelector(`.outlet-tile${selector(entityId)}`);
        refs.outlets.set(entityId, {
          el,
          stateEl: el?.querySelector(".tile-state"),
          iconEl: el?.querySelector(".icon-wrap ha-icon"),
        });
      }
      for (const entityId of inv.toggles || []) {
        const el = root.querySelector(`.toggle-tile${selector(entityId)}`);
        refs.toggles.set(entityId, {
          el,
          stateEl: el?.querySelector(".tile-state"),
          iconEl: el?.querySelector(".icon-wrap ha-icon"),
        });
      }
      for (const entityId of inv.locks) {
        const el = root.querySelector(`.lock-tile${selector(entityId)}`);
        refs.locks.set(entityId, {
          el,
          stateEl: el?.querySelector(".tile-state"),
          iconEl: el?.querySelector(".icon-wrap ha-icon"),
        });
      }
      for (const entityId of inv.covers) {
        const el = root.querySelector(`.cover-tile${selector(entityId)}`);
        refs.covers.set(entityId, {
          el,
          stateEl: el?.querySelector(".tile-state"),
          iconEl: el?.querySelector(".icon-wrap ha-icon"),
        });
      }
      for (const entityId of inv.climate) {
        const el = root.querySelector(`.climate-tile${selector(entityId)}`);
        refs.climate.set(entityId, {
          el,
          dialEl: el?.querySelector(".dial"),
          valueArc: el?.querySelector(".dial-value"),
          knob: el?.querySelector(".dial-knob"),
          targetEl: el?.querySelector(".dial-target"),
          currentEl: el?.querySelector(".dial-current"),
          statusEl: el?.querySelector(".climate-status"),
          humidityEl: el?.querySelector(".climate-humidity"),
          humidityValueEl: el?.querySelector(".climate-humidity-value"),
          powerEl: el?.querySelector(".climate-power"),
          powerValueEl: el?.querySelector(".climate-power-value"),
          detailEl: el?.querySelector(".climate-detail"),
          modeBtns: el ? [...el.querySelectorAll(".mode-chip")] : [],
          stepBtns: el ? [...el.querySelectorAll(".round-btn")] : [],
        });
      }
      for (const sensor of inv.sensors) {
        const el = root.querySelector(`.status-tile[data-entity="${sensor.eid}"]`);
        refs.sensors.set(sensor.eid, {
          el,
          kind: sensor.kind,
          nameEl: el?.querySelector(".status-name"),
          stateEl: el?.querySelector(".status-state"),
          iconEl: el?.querySelector(".status-icon ha-icon"),
        });
      }
      for (const entry of inv.env) {
        const el = root.querySelector(`.metric-tile[data-metric="${entry.key}"]`);
        refs.env.set(entry.key, { el, valueEl: el?.querySelector(".metric-value") });
      }
      for (const entry of inv.metrics || []) {
        const el = root.querySelector(`.metric-tile[data-entity="${entry.eid}"]`);
        refs.metrics.set(entry.eid, {
          el,
          entry,
          valueEl: el?.querySelector(".metric-value"),
          iconEl: el?.querySelector(".metric-icon ha-icon"),
        });
      }
      for (const entityId of inv.selects || []) {
        const el = root.querySelector(`.select-tile${selector(entityId)}`);
        refs.selects.set(entityId, {
          el,
          selectEl: el?.querySelector(".hk-select"),
          stateEl: el?.querySelector(".tile-state"),
        });
      }
      for (const entityId of inv.numbers || []) {
        const el = root.querySelector(`.number-tile${selector(entityId)}`);
        refs.numbers.set(entityId, {
          el,
          rangeEl: el?.querySelector(".number-range"),
          stateEl: el?.querySelector(".tile-state"),
        });
      }
      for (const entityId of inv.buttons || []) {
        const el = root.querySelector(`.button-tile${selector(entityId)}`);
        refs.buttons.set(entityId, { el });
      }
      return refs;
    }

    _bindDials() {
      for (const [entityId, ref] of this._refs.climate) {
        if (!ref.dialEl) continue;
        const dial = ref.dialEl;
        dial.addEventListener("pointerdown", (event) => {
          if (event.pointerType === "mouse" && event.button !== 0) return;
          const st = this._hass.states?.[entityId];
          if (!isAvailableState(st)) return;
          const rect = dial.getBoundingClientRect();
          const width = rect.width || 132;
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dx = event.clientX - cx;
          const dy = event.clientY - cy;
          const ratio = Math.hypot(dx, dy) / width;
          if (ratio < 0.17 || ratio > 0.68) return;
          event.preventDefault();
          event.stopPropagation();
          try {
            dial.setPointerCapture(event.pointerId);
          } catch (_) {
            /* pointer capture is best effort */
          }
          const attrs = st.attributes || {};
          const min = num(attrs.min_temp) ?? 7;
          const max = num(attrs.max_temp) ?? 35;
          const step = num(attrs.target_temp_step) ?? 0.5;
          const pending = this._pending.get(entityId);
          const startTarget = pending?.temperature ?? num(attrs.temperature) ?? num(attrs.current_temperature) ?? min;
          const drag = {
            pointerId: event.pointerId,
            entityId,
            dial,
            min,
            max,
            step,
            target: this._roundTemp(startTarget, min, max, step),
            startTarget: this._roundTemp(startTarget, min, max, step),
          };
          this._dialDrag = drag;
          this._interacting = true;
          dial.classList.add("dragging");
          this._previewDialFromEvent(entityId, dial, event, drag);

          const onMove = (moveEvent) => {
            if (moveEvent.pointerId !== drag.pointerId) return;
            this._previewDialFromEvent(entityId, dial, moveEvent, drag);
          };
          const finish = (endEvent) => {
            if (endEvent.pointerId !== drag.pointerId) return;
            dial.removeEventListener("pointermove", onMove);
            dial.removeEventListener("pointerup", finish);
            dial.removeEventListener("pointercancel", finish);
            dial.classList.remove("dragging");
            this._dialDrag = null;
            this._interacting = false;
            try {
              dial.releasePointerCapture(drag.pointerId);
            } catch (_) {
              /* already released */
            }
            if (endEvent.type === "pointerup" && drag.target !== drag.startTarget) {
              this._setClimateTarget(entityId, drag.target);
            } else {
              this._updateAll();
            }
          };
          dial.addEventListener("pointermove", onMove);
          dial.addEventListener("pointerup", finish);
          dial.addEventListener("pointercancel", finish);
        });
      }
    }

    _previewDialFromEvent(entityId, dial, event, drag) {
      const rect = dial.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = event.clientX - cx;
      const dy = event.clientY - cy;
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < 0) angle += 360;
      let rel = (angle - 135 + 360) % 360;
      if (rel > ARC_SWEEP) rel = rel > (ARC_SWEEP + 45) ? 0 : ARC_SWEEP;
      const fraction = clamp(rel / ARC_SWEEP, 0, 1);
      const value = this._roundTemp(drag.min + fraction * (drag.max - drag.min), drag.min, drag.max, drag.step);
      if (value === drag.target && drag.previewed) return;
      drag.target = value;
      drag.previewed = true;
      this._paintDialPreview(entityId, value, drag.min, drag.max);
    }

    _paintDialPreview(entityId, target, min, max) {
      const ref = this._refs?.climate.get(entityId);
      if (!ref) return;
      const st = this._hass.states?.[entityId];
      const current = num(st?.attributes?.current_temperature);
      const fraction = clamp((target - min) / (max - min || 1), 0, 1);
      ref.targetEl.textContent = `${formatTemp(target)}°`;
      ref.currentEl.textContent = current !== null ? `Now ${formatTemp(current)}°` : "";
      ref.valueArc.style.strokeDasharray = `${fraction * ARC_LENGTH} ${ARC_CIRCUMFERENCE}`;
      ref.knob.style.transform = `rotate(${225 + fraction * ARC_SWEEP}deg)`;
      ref.dialEl?.setAttribute("aria-valuenow", String(target));
      ref.dialEl?.setAttribute("aria-valuetext", `Target ${formatTemp(target)} degrees`);
    }

    _roundTemp(value, min, max, step) {
      const n = num(value) ?? min;
      const safeStep = step > 0 ? step : 0.5;
      const rounded = Math.round(n / safeStep) * safeStep;
      const clamped = clamp(rounded, min, max);
      return Number(clamped.toFixed(2));
    }

    _setPending(entityId, patch) {
      const current = this._pending.get(entityId) || {};
      const next = { ...current, ...patch, kind: patch.kind || current.kind || "state" };
      this._pending.set(entityId, next);
      clearTimeout(this._pendingTimers.get(entityId));
      this._pendingTimers.set(
        entityId,
        setTimeout(() => {
          this._pendingTimers.delete(entityId);
          if (this._pending.get(entityId) === next) {
            this._pending.delete(entityId);
            if (this._built && !this._interacting) this._updateAll();
          }
        }, 4000),
      );
      return next;
    }

    _clearPending(entityId) {
      this._pending.delete(entityId);
      clearTimeout(this._pendingTimers.get(entityId));
      this._pendingTimers.delete(entityId);
    }

    _cleanupPending() {
      for (const [entityId, pending] of [...this._pending.entries()]) {
        const st = this._hass.states?.[entityId];
        if (!st) continue;
        if (pending.kind === "climate") {
          const attrs = st.attributes || {};
          const modeOk = pending.mode == null || st.state === pending.mode;
          const tempOk =
            pending.temperature == null ||
            (num(attrs.temperature) !== null && Math.abs(num(attrs.temperature) - pending.temperature) <= 0.01);
          if (modeOk && tempOk) this._clearPending(entityId);
        } else if (pending.kind === "brightness") {
          const brightness = num(st.attributes?.brightness);
          const pct = brightness === null ? null : Math.round((brightness / 255) * 100);
          if (
            (pending.state === "on" && st.state === "on" && pct !== null && Math.abs(pct - pending.pct) <= 3) ||
            (pending.state === "off" && st.state === "off")
          ) {
            this._clearPending(entityId);
          }
        } else if (entityId.startsWith("number.") || entityId.startsWith("input_number.")) {
          const actual = num(st.state);
          const wanted = num(pending.state);
          if (actual !== null && wanted !== null && Math.abs(actual - wanted) <= 1e-6) {
            this._clearPending(entityId);
          }
        } else if (entityId.startsWith("cover.")) {
          if (
            (pending.state === "open" && (st.state === "open" || st.state === "opening")) ||
            (pending.state === "closed" && (st.state === "closed" || st.state === "closing"))
          ) {
            this._clearPending(entityId);
          }
        } else if (st.state === pending.state) {
          this._clearPending(entityId);
        }
      }
    }

    async _call(domain, service, data, entityId, message) {
      try {
        await this._hass.callService(domain, service, data);
        return true;
      } catch (error) {
        console.error("homekit-room-card service call failed", { domain, service, data, error });
        if (entityId) this._clearPending(entityId);
        this._toast(message || "Couldn’t reach Home Assistant. Try again.");
        this._lastSig = "";
        if (this._built) this._updateAll();
        return false;
      }
    }

    _toast(message) {
      const el = this._refs?.toast || this._root.querySelector(".toast");
      if (!el) return;
      el.textContent = message;
      el.classList.add("show");
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
    }

    _openMoreInfo(entityId) {
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          detail: { entityId },
          bubbles: true,
          composed: true,
        }),
      );
    }

    _openActivity(entityId) {
      const path = `/dashboard-activity/overview?entity=${encodeURIComponent(entityId)}`;
      window.history.pushState(null, "", path);
      window.dispatchEvent(new CustomEvent("location-changed", { bubbles: true, composed: true }));
    }

    _pulseTile(entityId) {
      const el = this._root.querySelector(`.tile[data-entity="${entityId}"]`);
      if (!el || !el.animate) return;
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      if (reduce) return;
      el.animate(
        [
          { transform: "scale(1)" },
          { transform: "scale(1.035)" },
          { transform: "scale(1)" },
        ],
        { duration: 280, easing: "cubic-bezier(0.22, 0.9, 0.3, 1)" },
      );
    }

    _climateHumiditySensorId(entityId) {
      const states = this._hass?.states || {};
      const objectId = String(entityId || "").replace(/^climate\./, "");
      if (!objectId) return null;
      const base = objectId.replace(/_thermostat$/, "");
      const candidates = [
        `sensor.${objectId}_humidity`,
        `sensor.${objectId}_current_humidity`,
        `sensor.${base}_humidity`,
        `sensor.${base}_current_humidity`,
      ];
      const direct = candidates.find((id) => !!states[id]);
      if (direct) return direct;
      const deviceId = this._hass?.entities?.[entityId]?.device_id;
      if (!deviceId) return null;
      for (const [id, reg] of Object.entries(this._hass?.entities || {})) {
        if (!id.startsWith("sensor.") || reg?.device_id !== deviceId || !states[id]) continue;
        const attrs = states[id].attributes || {};
        if (attrs.device_class === "humidity" || /(?:^|_)(?:current_)?humidity$/.test(id)) return id;
      }
      return null;
    }

    _climateHumidity(entityId, attrs = {}) {
      const direct = num(attrs.current_humidity);
      if (direct !== null) return { value: direct, unit: "%" };
      const sensorId = this._climateHumiditySensorId(entityId);
      const st = sensorId ? this._hass?.states?.[sensorId] : null;
      if (!sensorId || !isAvailableState(st)) return null;
      const value = num(st.state);
      if (value === null) return null;
      return { value, unit: st.attributes?.unit_of_measurement || "%" };
    }

    _climatePowerSensorId(entityId) {
      const states = this._hass?.states || {};
      const objectId = String(entityId || "").replace(/^climate\./, "");
      if (!objectId) return null;
      const base = objectId.replace(/_thermostat$/, "");
      const candidates = [
        `sensor.${objectId}_real_time_power`,
        `sensor.${objectId}_power`,
        `sensor.${base}_real_time_power`,
        `sensor.${base}_power`,
      ];
      const direct = candidates.find((id) => !!states[id]);
      if (direct) return direct;
      const deviceId = this._hass?.entities?.[entityId]?.device_id;
      if (!deviceId) return null;
      for (const [id, reg] of Object.entries(this._hass?.entities || {})) {
        if (!id.startsWith("sensor.") || reg?.device_id !== deviceId || !states[id]) continue;
        const attrs = states[id].attributes || {};
        if (attrs.device_class === "power" || /(?:^|_)(?:real_time_)?power$/.test(id)) return id;
      }
      return null;
    }

    _climatePower(entityId) {
      const sensorId = this._climatePowerSensorId(entityId);
      const st = sensorId ? this._hass?.states?.[sensorId] : null;
      if (!sensorId || !isAvailableState(st)) return null;
      const value = num(st.state);
      if (value === null) return null;
      return { value, unit: st.attributes?.unit_of_measurement || "W" };
    }

    _climateAuxIds(climateIds) {
      const ids = [];
      for (const entityId of climateIds) {
        const humidityId = this._climateHumiditySensorId(entityId);
        if (humidityId) ids.push(humidityId);
        const powerId = this._climatePowerSensorId(entityId);
        if (powerId) ids.push(powerId);
      }
      return ids;
    }

    _effectiveState(entityId) {
      const pending = this._pending.get(entityId);
      if (pending && (pending.kind === "state" || pending.kind === "brightness") && pending.state) {
        return pending.state;
      }
      return this._hass.states?.[entityId]?.state;
    }

    _effectiveClimate(entityId) {
      const st = this._hass.states?.[entityId];
      const attrs = st?.attributes || {};
      const pending = this._pending.get(entityId);
      const min = num(attrs.min_temp) ?? 7;
      const max = num(attrs.max_temp) ?? 35;
      const step = num(attrs.target_temp_step) ?? 0.5;
      const current = num(attrs.current_temperature);
      const actualTarget = num(attrs.temperature);
      const target = pending?.kind === "climate" && pending.temperature != null ? pending.temperature : actualTarget;
      const mode = pending?.kind === "climate" && pending.mode ? pending.mode : st?.state;
      return { st, attrs, min, max, step, current, actualTarget, target, mode, available: isAvailableState(st) };
    }

    _queueClimate(entityId, run) {
      const previous = this._climateQueues.get(entityId) || Promise.resolve();
      const next = previous
        .catch(() => {})
        .then(run)
        .finally(() => {
          if (this._climateQueues.get(entityId) === next) {
            this._climateQueues.delete(entityId);
          }
        });
      this._climateQueues.set(entityId, next);
      return next;
    }

    _setClimateTarget(entityId, value) {
      const model = this._effectiveClimate(entityId);
      if (!model.available) return Promise.resolve();
      const target = this._roundTemp(value, model.min, model.max, model.step);
      const pending = this._pending.get(entityId);
      const previous = pending?.kind === "climate" ? { ...pending } : {};
      if (model.target !== null && Math.abs(model.target - target) <= 0.001 && !previous.mode) {
        return Promise.resolve();
      }
      const modes = Array.isArray(model.attrs.hvac_modes) ? model.attrs.hvac_modes : [];
      // HomeKit Controller drops HeaterCooler setpoint writes while the unit
      // is off; wake it briefly and restore off afterward. Matter/Midea accept
      // setpoints without changing power state.
      const isHomeKit = this._hass.entities?.[entityId]?.platform === "homekit_controller";
      const heatMode =
        isHomeKit && model.mode === "off"
          ? ["heat", "heat_cool", "auto"].find((mode) => modes.includes(mode)) || null
          : null;
      this._setPending(entityId, {
        ...previous,
        kind: "climate",
        temperature: target,
        ...(heatMode ? { mode: "off" } : {}),
      });
      this._updateAll();
      const name = this._names.get(entityId) || "the thermostat";
      return this._queueClimate(entityId, async () => {
        if (heatMode) {
          const modeOk = await this._call(
            "climate",
            "set_hvac_mode",
            { entity_id: entityId, hvac_mode: heatMode },
            entityId,
            `Couldn’t turn on ${name}.`,
          );
          if (!modeOk) return;
        }
        try {
          await this._call(
            "climate",
            "set_temperature",
            { entity_id: entityId, temperature: target },
            entityId,
            `Couldn’t set ${name} temperature.`,
          );
        } finally {
          if (heatMode) {
            await this._call(
              "climate",
              "set_hvac_mode",
              { entity_id: entityId, hvac_mode: "off" },
              entityId,
              `Couldn’t turn off ${name}.`,
            );
          }
        }
      });
    }

    _setClimateMode(entityId, mode) {
      const model = this._effectiveClimate(entityId);
      if (!model.available) return;
      const pending = this._pending.get(entityId);
      if (model.mode === mode && !(pending?.kind === "climate" && pending.mode)) return;
      const previous = pending?.kind === "climate" ? { ...pending } : {};
      this._setPending(entityId, { ...previous, kind: "climate", mode });
      this._updateAll();
      return this._queueClimate(entityId, () =>
        this._call(
          "climate",
          "set_hvac_mode",
          { entity_id: entityId, hvac_mode: mode },
          entityId,
          `Couldn’t change ${this._names.get(entityId) || "the thermostat"} mode.`,
        ),
      );
    }

    _handleClick(event) {
      const activityButton = event.target.closest?.("[data-action='activity']");
      if (activityButton) {
        event.preventDefault();
        event.stopPropagation();
        this._openActivity(activityButton.dataset.entity);
        return;
      }

      const modeButton = event.target.closest?.("[data-action='climate-mode']");
      if (modeButton) {
        event.preventDefault();
        this._setClimateMode(modeButton.dataset.entity, modeButton.dataset.mode);
        return;
      }

      const stepButton = event.target.closest?.("[data-action='climate-step']");
      if (stepButton) {
        event.preventDefault();
        const entityId = stepButton.dataset.entity;
        const model = this._effectiveClimate(entityId);
        if (!model.available) return;
        const base = model.target ?? model.current ?? model.min;
        const delta = model.step * Number(stepButton.dataset.delta || 1);
        this._setClimateTarget(entityId, base + delta);
        return;
      }

      const cameraButton = event.target.closest?.("[data-camera]");
      if (cameraButton) {
        this._openMoreInfo(cameraButton.dataset.camera);
        return;
      }

      const pressTile = event.target.closest?.(".button-tile[data-action='press']");
      if (pressTile) {
        this._pressButton(pressTile.dataset.entity);
        return;
      }

      const tile = event.target.closest?.(".tile[data-action='toggle']");
      if (!tile) return;
      if (
        this._suppressClickEntity === tile.dataset.entity &&
        Date.now() < this._suppressClickUntil
      ) {
        this._suppressClickUntil = 0;
        this._suppressClickEntity = null;
        return;
      }
      if (event.target.closest?.("input, button")) return;
      this._toggleTile(tile.dataset.entity, tile.dataset.domain);
    }

    _toggleTile(entityId, domain) {
      const st = this._hass.states?.[entityId];
      if (!isAvailableState(st)) return;
      const name = this._names.get(entityId) || entityId;
      if (domain === "light") {
        const currentlyOn = this._effectiveState(entityId) === "on";
        const next = currentlyOn ? "off" : "on";
        this._setPending(entityId, { kind: "state", state: next });
        this._pulseTile(entityId);
        this._updateAll();
        this._call("light", "toggle", { entity_id: entityId }, entityId, `Couldn’t toggle ${name}.`);
      } else if (domain === "switch" || domain === "input_boolean" || domain === "automation" || domain === "fan") {
        const currentlyOn = this._effectiveState(entityId) === "on";
        const next = currentlyOn ? "off" : "on";
        this._setPending(entityId, { kind: "state", state: next });
        this._pulseTile(entityId);
        this._updateAll();
        this._call(domain, "toggle", { entity_id: entityId }, entityId, `Couldn’t toggle ${name}.`);
      } else if (domain === "lock") {
        if (st.state === "locking" || st.state === "unlocking") return;
        const effective = this._effectiveState(entityId);
        const next = effective === "unlocked" || effective === "open" ? "locked" : "unlocked";
        this._setPending(entityId, { kind: "state", state: next });
        this._pulseTile(entityId);
        this._updateAll();
        if (next === "locked") {
          this._call("lock", "lock", { entity_id: entityId }, entityId, `Couldn’t lock ${name}.`);
        } else {
          this._call("lock", "unlock", { entity_id: entityId }, entityId, `Couldn’t unlock ${name}.`);
        }
      } else if (domain === "cover") {
        if (st.state === "opening" || st.state === "closing") return;
        if (this._pending.has(entityId)) return;
        const open = this._effectiveState(entityId) === "open";
        const next = open ? "closed" : "open";
        this._setPending(entityId, { kind: "state", state: next });
        this._pulseTile(entityId);
        this._updateAll();
        if (open) {
          this._call("cover", "close_cover", { entity_id: entityId }, entityId, `Couldn’t close ${name}.`);
        } else {
          this._call("cover", "open_cover", { entity_id: entityId }, entityId, `Couldn’t open ${name}.`);
        }
      }
    }

    _pressButton(entityId) {
      const st = this._hass.states?.[entityId];
      if (!st || st.state === "unavailable") return;
      const name = this._names.get(entityId) || entityId;
      this._pulseTile(entityId);
      this._call("button", "press", { entity_id: entityId }, null, `Couldn’t press ${name}.`);
    }

    _handleInput(event) {
      const range = event.target.closest?.(".number-range");
      if (range) {
        const entityId = range.dataset.entity;
        this._rangeActive = entityId;
        this._interacting = true;
        const value = Number(range.value);
        const attrs = this._hass.states?.[entityId]?.attributes || {};
        const min = num(attrs.min) ?? 0;
        const max = num(attrs.max) ?? 100;
        const pct = max > min ? clamp(((value - min) / (max - min)) * 100, 0, 100) : 0;
        range.style.setProperty("--pct", `${pct}%`);
        range.setAttribute("aria-valuetext", `${value}`);
        const ref = this._refs.numbers.get(entityId);
        if (ref?.stateEl) {
          ref.stateEl.textContent = this._formatNumberState(value, attrs);
        }
        return;
      }
      const slider = event.target.closest?.(".brightness-slider");
      if (!slider) return;
      const entityId = slider.dataset.entity;
      this._sliderActive = entityId;
      this._interacting = true;
      const pct = clamp(Number(slider.value) || 0, 0, 100);
      slider.style.setProperty("--pct", `${pct}%`);
      slider.setAttribute("aria-valuetext", `${pct}% brightness`);
      const ref = this._refs.lights.get(entityId);
      if (ref) {
        ref.el.classList.toggle("active", pct > 0);
        if (ref.stateEl) ref.stateEl.textContent = pct > 0 ? `On · ${pct}%` : "Off";
      }
    }

    _handleChange(event) {
      const selectEl = event.target.closest?.(".hk-select");
      if (selectEl) {
        const entityId = selectEl.dataset.entity;
        const value = selectEl.value;
        this._setPending(entityId, { kind: "state", state: value });
        this._pulseTile(entityId);
        this._updateAll();
        const name = this._names.get(entityId) || entityId;
        this._call(
          "select",
          "select_option",
          { entity_id: entityId, option: value },
          entityId,
          `Couldn’t change ${name}.`,
        );
        return;
      }
      const range = event.target.closest?.(".number-range");
      if (range) {
        const entityId = range.dataset.entity;
        const value = Number(range.value);
        this._rangeActive = null;
        this._interacting = false;
        this._setPending(entityId, { kind: "state", state: String(value) });
        this._pulseTile(entityId);
        this._updateAll();
        const name = this._names.get(entityId) || entityId;
        this._call(
          "number",
          "set_value",
          { entity_id: entityId, value },
          entityId,
          `Couldn’t set ${name}.`,
        );
        return;
      }
      const slider = event.target.closest?.(".brightness-slider");
      if (!slider) return;
      const entityId = slider.dataset.entity;
      const pct = clamp(Math.round(Number(slider.value) || 0), 0, 100);
      this._sliderActive = null;
      this._interacting = false;
      const name = this._names.get(entityId) || entityId;
      if (pct <= 0) {
        this._setPending(entityId, { kind: "state", state: "off" });
        this._call("light", "turn_off", { entity_id: entityId }, entityId, `Couldn’t turn off ${name}.`);
      } else {
        this._setPending(entityId, { kind: "brightness", state: "on", pct });
        this._call(
          "light",
          "turn_on",
          { entity_id: entityId, brightness_pct: pct },
          entityId,
          `Couldn’t set ${name} brightness.`,
        );
      }
      this._updateAll();
    }

    _handleKeydown(event) {
      const tile = event.target.closest?.(".tile[data-action='toggle']");
      if (tile && event.target === tile && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        this._toggleTile(tile.dataset.entity, tile.dataset.domain);
        return;
      }
      const pressTile = event.target.closest?.(".button-tile[data-action='press']");
      if (pressTile && event.target === pressTile && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        this._pressButton(pressTile.dataset.entity);
        return;
      }
      const cameraButton = event.target.closest?.("[data-camera]");
      if (cameraButton && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        this._openMoreInfo(cameraButton.dataset.camera);
        return;
      }
      const dial = event.target.closest?.(".dial");
      if (!dial) return;
      const keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"];
      if (!keys.includes(event.key)) return;
      const entityId = dial.dataset.entity;
      const model = this._effectiveClimate(entityId);
      if (!model.available) return;
      event.preventDefault();
      if (event.key === "Home") {
        this._setClimateTarget(entityId, model.min);
        return;
      }
      if (event.key === "End") {
        this._setClimateTarget(entityId, model.max);
        return;
      }
      const base = model.target ?? model.current ?? model.min;
      const direction = event.key === "ArrowUp" || event.key === "ArrowRight" ? 1 : -1;
      const multiplier = event.key === "PageUp" || event.key === "PageDown" ? 2 : 1;
      this._setClimateTarget(entityId, base + direction * model.step * multiplier);
    }

    _handlePointerDown(event) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (event.target.closest?.("input, button, .dial")) return;
      const tile = event.target.closest?.(".tile[data-action='toggle']");
      if (!tile) return;
      const entityId = tile.dataset.entity;
      if (!isAvailableState(this._hass.states?.[entityId])) return;
      clearTimeout(this._longPressTimer);
      this._longPress = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        entityId,
      };
      this._longPressTimer = setTimeout(() => {
        const press = this._longPress;
        if (!press) return;
        this._longPress = null;
        this._suppressClickEntity = press.entityId;
        this._suppressClickUntil = Date.now() + 700;
        this._openMoreInfo(press.entityId);
      }, 560);
    }

    _handlePointerMove(event) {
      if (!this._longPress) return;
      if (event.pointerId !== this._longPress.pointerId) return;
      const dx = event.clientX - this._longPress.x;
      const dy = event.clientY - this._longPress.y;
      if (Math.hypot(dx, dy) > 8) {
        clearTimeout(this._longPressTimer);
        this._longPress = null;
      }
    }

    _handlePointerUp(event) {
      if (this._longPress && event.pointerId === this._longPress.pointerId) {
        clearTimeout(this._longPressTimer);
        this._longPress = null;
      }
      if (this._sliderActive || this._rangeActive) {
        // A range input that receives a pointer but never fires change would
        // otherwise leave live updates paused.
        const activeSlider = this._sliderActive;
        const activeRange = this._rangeActive;
        setTimeout(() => {
          if (this._sliderActive === activeSlider && this._rangeActive === activeRange) {
            this._sliderActive = null;
            this._rangeActive = null;
            this._interacting = false;
            if (this._built) this._updateAll();
          }
        }, 350);
      }
    }

    _handleContextMenu(event) {
      const tile = event.target.closest?.(".tile[data-action='toggle']");
      if (!tile) return;
      event.preventDefault();
      this._openMoreInfo(tile.dataset.entity);
    }

    _signature() {
      if (!this._allIds) return "";
      const states = this._hass.states || {};
      const parts = [];
      for (const entityId of this._allIds) {
        const st = states[entityId];
        if (!st) {
          parts.push(`${entityId}:~`);
          continue;
        }
        const attrs = st.attributes || {};
        parts.push(
          [
            entityId,
            st.state,
            attrs.brightness ?? "",
            attrs.temperature ?? "",
            attrs.current_temperature ?? "",
            attrs.hvac_action ?? "",
            attrs.fan_mode ?? "",
            attrs.preset_mode ?? "",
            attrs.swing_mode ?? "",
            attrs.current_humidity ?? "",
            attrs.current_position ?? "",
            attrs.device_class ?? "",
            attrs.unit_of_measurement ?? "",
            Array.isArray(attrs.options) ? attrs.options.join("~") : "",
            Array.isArray(attrs.hvac_modes) ? attrs.hvac_modes.join("~") : "",
            Array.isArray(attrs.supported_color_modes) ? attrs.supported_color_modes.join("~") : "",
            attrs.min ?? "",
            attrs.max ?? "",
            attrs.step ?? "",
            attrs.target_temp_step ?? "",
          ].join(":"),
        );
      }
      const pending = [...this._pending.entries()]
        .map(([entityId, p]) => `${entityId}:${p.kind}:${p.state ?? ""}:${p.temperature ?? ""}:${p.mode ?? ""}:${p.pct ?? ""}`)
        .join(",");
      const uptimeBucket = this._inv?.metrics?.some((entry) => entry.format === "uptime") || this._inv?.env?.some((entry) => entry.eid?.includes("uptime"))
        ? `|uptime:${Math.floor(Date.now() / 60000)}`
        : "";
      return `${parts.join("|")}||${pending}${uptimeBucket}`;
    }

    _updateAll() {
      if (!this._built || !this._hass) return;
      if (this._interacting) {
        this._dirty = true;
        return;
      }
      this._cleanupPending();
      this._updateLights();
      this._updateOutlets();
      this._updateToggles();
      this._updateLocks();
      this._updateCovers();
      this._updateClimate();
      this._updateSensors();
      this._updateEnvironment();
      this._updateBoardMetrics();
      this._updateControls();
      this._lastSig = this._signature();
      if (this._dirty) this._dirty = false;
    }

    _updateLights() {
      const states = this._hass.states || {};
      for (const [entityId, ref] of this._refs.lights) {
        const st = states[entityId];
        if (!ref.el || !st) continue;
        const available = isAvailableState(st);
        const pending = this._pending.get(entityId);
        const on = available && this._effectiveState(entityId) === "on";
        const modes = Array.isArray(st.attributes?.supported_color_modes)
          ? st.attributes.supported_color_modes
          : [];
        const dimmable = modes.some((mode) => mode !== "onoff");
        let pct = null;
        if (dimmable) {
          if (pending?.kind === "brightness" && pending.pct != null) {
            pct = pending.pct;
          } else if (on) {
            const brightness = num(st.attributes?.brightness);
            pct = brightness !== null ? Math.round((brightness / 255) * 100) : null;
          }
        }
        ref.el.classList.toggle("dimmable", dimmable);
        ref.el.classList.toggle("active", on);
        ref.el.classList.toggle("unavailable", !available);
        ref.el.classList.toggle("pending", !!pending);
        ref.el.setAttribute("aria-pressed", String(on));
        ref.el.setAttribute("aria-disabled", String(!available));
        ref.el.tabIndex = available ? 0 : -1;
        if (ref.stateEl) {
          ref.stateEl.textContent = !available ? "Unavailable" : on ? (pct !== null ? `On · ${pct}%` : "On") : "Off";
        }
        if (ref.iconEl) {
          ref.iconEl.setAttribute(
            "icon",
            this._icons.get(entityId) || (on ? "mdi:lightbulb-on" : "mdi:lightbulb"),
          );
        }
        if (ref.slider) {
          const isActive = this._sliderActive === entityId;
          const canSlide = available && on && pct !== null;
          ref.slider.disabled = !canSlide;
          if (!isActive) {
            const value = pct ?? 0;
            if (Number(ref.slider.value) !== value) ref.slider.value = String(value);
            ref.slider.style.setProperty("--pct", `${value}%`);
            ref.slider.setAttribute("aria-valuetext", `${value}% brightness`);
          }
          if (ref.sliderWrap) ref.sliderWrap.classList.toggle("is-disabled", !canSlide);
        }
      }
    }

    _updateOutlets() {
      const states = this._hass.states || {};
      for (const [entityId, ref] of this._refs.outlets) {
        const st = states[entityId];
        if (!ref.el || !st) continue;
        const available = isAvailableState(st);
        const pending = this._pending.get(entityId);
        const on = available && this._effectiveState(entityId) === "on";
        const powerId = this._inv.outletPower.get(entityId);
        let powerText = "";
        if (on && powerId) {
          const powerState = states[powerId];
          const watts = num(powerState?.state);
          if (watts !== null && watts > 0.05 && isAvailableState(powerState)) {
            powerText = ` · ${formatNumber(watts, watts >= 10 ? 0 : 1)} W`;
          }
        }
        ref.el.classList.toggle("active", on);
        ref.el.classList.toggle("unavailable", !available);
        ref.el.classList.toggle("pending", !!pending);
        ref.el.setAttribute("aria-pressed", String(on));
        ref.el.setAttribute("aria-disabled", String(!available));
        ref.el.tabIndex = available ? 0 : -1;
        if (ref.stateEl) ref.stateEl.textContent = !available ? "Unavailable" : on ? `On${powerText}` : "Off";
        if (ref.iconEl) {
          ref.iconEl.setAttribute("icon", this._icons.get(entityId) || "mdi:power-socket");
        }
      }
    }

    _updateToggles() {
      const states = this._hass.states || {};
      for (const [entityId, ref] of this._refs.toggles) {
        const st = states[entityId];
        if (!ref.el || !st) continue;
        const available = isAvailableState(st);
        const pending = this._pending.get(entityId);
        const on = available && this._effectiveState(entityId) === "on";
        ref.el.classList.toggle("active", on);
        ref.el.classList.toggle("unavailable", !available);
        ref.el.classList.toggle("pending", !!pending);
        ref.el.setAttribute("aria-pressed", String(on));
        ref.el.setAttribute("aria-disabled", String(!available));
        ref.el.tabIndex = available ? 0 : -1;
        if (ref.stateEl) ref.stateEl.textContent = !available ? "Unavailable" : on ? "On" : "Off";
        if (ref.iconEl) {
          ref.iconEl.setAttribute(
            "icon",
            this._icons.get(entityId) || (on ? "mdi:toggle-switch" : "mdi:toggle-switch-off-outline"),
          );
        }
      }
    }

    _updateLocks() {
      const states = this._hass.states || {};
      for (const [entityId, ref] of this._refs.locks) {
        const st = states[entityId];
        if (!ref.el || !st) continue;
        const available = isAvailableState(st);
        const pending = this._pending.get(entityId);
        const raw = String(st.state || "");
        const rawMoving = raw === "locking" || raw === "unlocking";
        const target = pending?.kind === "state" && pending.state ? pending.state : null;
        const effective = target || raw;
        let stateText = "Unavailable";
        let stateClass = "";
        if (available) {
          if (raw === "jammed" && !target) {
            stateText = "Jammed";
            stateClass = "jammed";
          } else if (raw === "locking" || (target === "locked" && raw !== "locked")) {
            stateText = "Locking…";
            stateClass = "moving";
          } else if (raw === "unlocking" || (target === "unlocked" && raw !== "unlocked")) {
            stateText = "Unlocking…";
            stateClass = "moving";
          } else if (effective === "locked") {
            stateText = "Locked";
            stateClass = "locked";
          } else if (effective === "unlocked") {
            stateText = "Unlocked";
            stateClass = "unlocked";
          } else if (effective === "jammed") {
            stateText = "Jammed";
            stateClass = "jammed";
          } else if (effective === "open") {
            stateText = "Open";
            stateClass = "unlocked";
          } else {
            stateText = titleCase(raw) || "—";
            stateClass = "unlocked";
          }
        }
        const locked = available && stateClass === "locked";
        const moving = available && stateClass === "moving";
        const jammed = available && stateClass === "jammed";
        const canToggle = available && !rawMoving;
        ref.el.classList.toggle("locked", locked);
        ref.el.classList.toggle("unlocked", available && stateClass === "unlocked");
        ref.el.classList.toggle("moving", moving);
        ref.el.classList.toggle("jammed", jammed);
        ref.el.classList.toggle("unavailable", !available);
        ref.el.classList.toggle("pending", !!pending);
        ref.el.setAttribute("aria-pressed", String(locked));
        ref.el.setAttribute("aria-disabled", String(!canToggle));
        ref.el.setAttribute("aria-label", `${this._names.get(entityId) || "Lock"}: ${stateText}`);
        ref.el.tabIndex = canToggle ? 0 : -1;
        if (ref.stateEl) ref.stateEl.textContent = stateText;
        if (ref.iconEl) {
          const fallback =
            stateClass === "jammed" && !target
              ? "mdi:lock-alert"
              : effective === "locked"
                ? "mdi:lock"
                : "mdi:lock-open-variant";
          ref.iconEl.setAttribute("icon", this._icons.get(entityId) || fallback);
        }
      }
    }

    _updateCovers() {
      const states = this._hass.states || {};
      for (const [entityId, ref] of this._refs.covers) {
        const st = states[entityId];
        if (!ref.el || !st) continue;
        const available = isAvailableState(st);
        const pending = this._pending.get(entityId);
        const raw = st.state;
        const effective = this._effectiveState(entityId);
        const movingState = raw === "opening" || raw === "closing";
        const moving = movingState || !!pending;
        const open = effective === "open" || effective === "opening";
        let stateText;
        if (!available) {
          stateText = "Unavailable";
        } else if (raw === "opening" || (pending?.state === "open" && raw !== "open")) {
          stateText = "Opening…";
        } else if (raw === "closing" || (pending?.state === "closed" && raw !== "closed")) {
          stateText = "Closing…";
        } else {
          stateText = raw === "open" ? "Open" : raw === "closed" ? "Closed" : titleCase(raw);
        }
        ref.el.classList.toggle("open", available && open && raw === "open");
        ref.el.classList.toggle("moving", available && moving);
        ref.el.classList.toggle("unavailable", !available);
        ref.el.classList.toggle("pending", !!pending);
        const canToggle = available && !pending && raw !== "opening" && raw !== "closing";
        ref.el.setAttribute("aria-pressed", String(available && open));
        ref.el.setAttribute("aria-disabled", String(!canToggle));
        ref.el.setAttribute("aria-label", `${this._names.get(entityId) || "Door"}: ${stateText}`);
        ref.el.tabIndex = canToggle ? 0 : -1;
        if (ref.stateEl) ref.stateEl.textContent = stateText;
        if (ref.iconEl) {
          ref.iconEl.setAttribute(
            "icon",
            this._icons.get(entityId) || (open ? "mdi:garage-open" : "mdi:garage"),
          );
        }
      }
    }

    _updateClimate() {
      const states = this._hass.states || {};
      for (const [entityId, ref] of this._refs.climate) {
        const model = this._effectiveClimate(entityId);
        const { st, attrs, min, max, step, current, target, mode, available } = model;
        if (!st || !ref.el) continue;
        const pending = this._pending.get(entityId);
        const pendingMode = pending?.kind === "climate" && pending.mode ? pending.mode : null;
        const humidity = available ? this._climateHumidity(entityId, attrs) : null;
        const power = available ? this._climatePower(entityId) : null;
        const hasTarget = target !== null;
        const dialValue = hasTarget ? target : current !== null ? current : min;
        const fraction = clamp((dialValue - min) / (max - min || 1), 0, 1);
        const modeForDisplay = mode || "off";
        const actionForDisplay = !available
          ? "unavailable"
          : pendingMode
            ? "pending"
            : String(attrs.hvac_action || (modeForDisplay === "off" ? "off" : "idle"));
        ref.el.dataset.mode = modeForDisplay;
        ref.el.dataset.action = actionForDisplay;
        ref.el.classList.toggle("unavailable", !available);
        ref.el.classList.toggle("pending", !!pending);
        if (ref.dialEl) {
          ref.dialEl.tabIndex = available ? 0 : -1;
          ref.dialEl.setAttribute("aria-disabled", String(!available));
          ref.dialEl.setAttribute("aria-valuemin", String(min));
          ref.dialEl.setAttribute("aria-valuemax", String(max));
          ref.dialEl.setAttribute("aria-valuenow", String(dialValue));
          ref.dialEl.setAttribute(
            "aria-valuetext",
            !available ? "Unavailable" : hasTarget ? `Target ${formatTemp(target)} degrees` : "No target set",
          );
        }
        if (!available) {
          if (ref.targetEl) ref.targetEl.textContent = "—";
          if (ref.currentEl) ref.currentEl.textContent = "Unavailable";
          if (ref.statusEl) ref.statusEl.textContent = "Unavailable";
          if (ref.valueArc) ref.valueArc.style.strokeDasharray = `0 ${ARC_CIRCUMFERENCE}`;
          if (ref.knob) ref.knob.style.transform = "rotate(225deg)";
        } else {
          if (ref.targetEl) {
            ref.targetEl.textContent = hasTarget
              ? `${formatTemp(target)}°`
              : current !== null
                ? `${formatTemp(current)}°`
                : "—";
          }
          if (ref.currentEl) {
            ref.currentEl.textContent = hasTarget
              ? current !== null
                ? `Now ${formatTemp(current)}°`
                : ""
              : current !== null
                ? modeForDisplay === "off"
                  ? "Off"
                  : "Current"
                : "";
          }
          let status = "Off";
          if (modeForDisplay !== "off") {
            if (pendingMode && st.state !== pendingMode) {
              status = `${MODE_LABELS[pendingMode] || titleCase(pendingMode)}…`;
            } else {
              const action = attrs.hvac_action;
              status = ACTION_LABELS[action] || MODE_LABELS[modeForDisplay] || titleCase(modeForDisplay);
            }
          }
          if (ref.statusEl) ref.statusEl.textContent = available ? status : "Unavailable";
          if (ref.valueArc) ref.valueArc.style.strokeDasharray = `${fraction * ARC_LENGTH} ${ARC_CIRCUMFERENCE}`;
          if (ref.knob) ref.knob.style.transform = `rotate(${225 + fraction * ARC_SWEEP}deg)`;
        }
        if (ref.humidityEl) {
          ref.humidityEl.hidden = !humidity;
          if (humidity && ref.humidityValueEl) {
            const unit = humidity.unit === "%" || !humidity.unit ? "%" : ` ${humidity.unit}`;
            const text = `${Math.round(humidity.value)}${unit}`;
            ref.humidityValueEl.textContent = text;
            ref.humidityEl.setAttribute("title", `Humidity ${text}`);
          }
        }
        if (ref.powerEl) {
          const showPower = power && power.value >= 5;
          ref.powerEl.hidden = !showPower;
          if (showPower && ref.powerValueEl) {
            const text = `${formatNumber(power.value, power.value >= 10 ? 0 : 1)} ${power.unit}`;
            ref.powerValueEl.textContent = text;
            ref.powerEl.setAttribute("title", `Power ${text}`);
          }
        }
        if (ref.detailEl) {
          const details = [];
          if (attrs.fan_mode) details.push(`Fan ${titleCase(attrs.fan_mode)}`);
          if (attrs.preset_mode && attrs.preset_mode !== "none") details.push(titleCase(attrs.preset_mode));
          if (attrs.swing_mode) details.push(`Swing ${titleCase(attrs.swing_mode)}`);
          ref.detailEl.textContent = details.join(" · ");
          ref.detailEl.hidden = details.length === 0;
        }
        const activeModes =
          Array.isArray(attrs.hvac_modes) && attrs.hvac_modes.length ? attrs.hvac_modes : ["off", "heat"];
        for (const button of ref.modeBtns) {
          const supported = activeModes.includes(button.dataset.mode);
          button.hidden = !supported;
          const selected = supported && button.dataset.mode === modeForDisplay;
          button.classList.toggle("selected", selected);
          button.setAttribute("aria-pressed", String(selected));
          button.disabled = !available || !supported;
        }
        for (const button of ref.stepBtns) {
          button.disabled = !available;
        }
      }
    }

    _updateSensors() {
      const states = this._hass.states || {};
      for (const [entityId, ref] of this._refs.sensors) {
        const st = states[entityId];
        if (!ref.el) continue;
        const available = !!st && st.state !== "unavailable" && st.state !== "unknown";
        let active = available && st.state === "on";
        let text = "Unavailable";
        let icon = "mdi:help-circle-outline";
        if (available) {
          if (ref.kind === "moisture") {
            text = active ? "Leak detected" : "Dry";
            icon = active ? "mdi:water-alert" : "mdi:water-check";
          } else if (ref.kind === "motion") {
            text = active ? "Motion" : "Clear";
            icon = active ? "mdi:motion-sensor" : "mdi:motion-sensor-off";
          } else if (ref.kind === "occupancy") {
            text = active ? "Occupied" : "Clear";
            icon = active ? "mdi:radar" : "mdi:radar";
          } else if (ref.kind === "person") {
            active = st.state === "home";
            text = titleCase(String(st.state || "").replace(/_/g, " "));
            icon = active ? "mdi:account" : "mdi:account-outline";
          } else if (ref.kind === "status") {
            active = ["home", "on", "available"].includes(st.state);
            text = titleCase(String(st.state || "").replace(/_/g, " "));
            icon = active ? "mdi:check-circle-outline" : "mdi:information-outline";
          } else if (ref.kind === "binary") {
            text = active ? "On" : "Off";
            icon = active ? "mdi:alert-circle" : "mdi:check-circle-outline";
          } else {
            text = active ? "Open" : "Closed";
            const isWindow = /window/i.test(this._names.get(entityId) || "");
            if (isWindow) icon = active ? "mdi:window-open-variant" : "mdi:window-closed-variant";
            else icon = active ? "mdi:door-open" : "mdi:door-closed";
          }
        }
        ref.el.classList.toggle("active", active);
        ref.el.classList.toggle("unavailable", !available);
        if (ref.stateEl) ref.stateEl.textContent = text;
        if (ref.iconEl) ref.iconEl.setAttribute("icon", this._icons.get(entityId) || icon);
      }
    }

    _formatNumberState(value, attrs = {}) {
      const decimal = num(value);
      if (decimal === null) return "—";
      const step = num(attrs.step);
      let decimals = 0;
      if (step !== null && step > 0 && step < 1) {
        decimals = Math.min(2, (String(step).split(".")[1] || "").length || 1);
      }
      const unit = attrs.unit_of_measurement || "";
      if (unit === "%") return `${formatNumber(decimal, decimals)}%`;
      return `${formatNumber(decimal, decimals)}${unit ? ` ${unit}` : ""}`;
    }

    _batteryBand(value) {
      if (!Number.isFinite(value)) return "neutral";
      if (value < 25) return "bad";
      if (value < 50) return "orange";
      if (value < 75) return "yellow";
      return "good";
    }

    _batteryIcon(value) {
      if (!Number.isFinite(value)) return "mdi:battery-unknown";
      const pct = clamp(value, 0, 100);
      if (pct >= 100) return "mdi:battery";
      if (pct < 10) return "mdi:battery-outline";
      const level = Math.min(90, Math.max(10, Math.round(pct / 10) * 10));
      return `mdi:battery-${level}`;
    }

    _boardStateTone(raw) {
      const value = String(raw ?? "").toLowerCase();
      if (!value) return "neutral";
      if (/(?:^|\b)(?:error|fault|failed|failure|jammed|stuck|blocked)(?:\b|$)/.test(value)) return "bad";
      if (/(?:^|\b)(?:offline|unavailable|unknown|disconnected|not[_ ]home|away)(?:\b|$)/.test(value)) {
        return "muted";
      }
      if (/(?:^|\b)(?:charging|charged|home|docked|healthy|good|available)(?:\b|$)/.test(value)) return "good";
      return "neutral";
    }

    _formatBoardMetric(entry, st) {
      const attrs = st.attributes || {};
      const raw = st.state;
      const numeric = num(raw);
      const unit = entry.unit != null ? entry.unit : attrs.unit_of_measurement || "";
      if (entry.format === "uptime" || attrs.device_class === "uptime") {
        const started = Date.parse(String(raw));
        if (Number.isFinite(started)) {
          const seconds = Math.max(0, Math.floor((Date.now() - started) / 1000));
          const days = Math.floor(seconds / 86400);
          const hours = Math.floor((seconds % 86400) / 3600);
          const minutes = Math.floor((seconds % 3600) / 60);
          const text = days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
          return { text, tone: entry.tone || "neutral" };
        }
      }
      if (entry.format === "state" || numeric === null) {
        const mapped = entry.value_map && entry.value_map[raw] != null ? entry.value_map[raw] : null;
        const text = mapped != null ? String(mapped) : titleCase(String(raw ?? "—").replace(/_/g, " "));
        return { text, tone: entry.tone || this._boardStateTone(raw) };
      }
      let decimals = entry.decimals;
      if (decimals == null) {
        if (unit === "%") decimals = entry.key === "battery" ? 0 : 1;
        else if (unit === "min" || unit === "h" || unit === "s") decimals = 0;
        else decimals = Math.abs(numeric) < 100 ? 1 : 0;
      }
      const valueText =
        unit === "%"
          ? `${formatNumber(numeric, decimals)}%`
          : `${formatNumber(numeric, decimals)}${unit ? ` ${unit}` : ""}`;
      let tone = entry.tone || "neutral";
      let thresholdMatched = false;
      if (Array.isArray(entry.thresholds)) {
        for (const item of entry.thresholds) {
          if (!item) continue;
          const minOk = item.min == null || numeric >= item.min;
          const maxOk = item.max == null || numeric <= item.max;
          const aboveOk = item.above == null || numeric > item.above;
          const belowOk = item.below == null || numeric < item.below;
          if (minOk && maxOk && aboveOk && belowOk) {
            tone = item.tone || tone;
            thresholdMatched = true;
            break;
          }
        }
      }
      if (!thresholdMatched && entry.key === "battery") {
        tone = this._batteryBand(numeric);
      } else if (
        !thresholdMatched &&
        Array.isArray(entry.thresholds) &&
        entry.thresholds.length &&
        entry.default_tone
      ) {
        tone = entry.default_tone;
      }
      return { text: valueText, tone };
    }

    _updateBoardMetrics() {
      const states = this._hass.states || {};
      for (const [entityId, ref] of this._refs.metrics) {
        const st = states[entityId];
        if (!ref.el) continue;
        const available = isAvailableState(st);
        const pending = this._pending.get(entityId);
        ref.el.classList.toggle("unavailable", !available);
        ref.el.classList.toggle("pending", !!pending);
        if (!available) {
          ref.el.dataset.tone = "neutral";
          if (ref.valueEl) ref.valueEl.textContent = "—";
          if (ref.iconEl && ref.entry.key === "battery") {
            ref.iconEl.setAttribute("icon", this._batteryIcon(null));
          }
          continue;
        }
        const formatted = this._formatBoardMetric(ref.entry, st);
        ref.el.dataset.tone = formatted.tone;
        if (ref.valueEl) ref.valueEl.textContent = formatted.text;
        if (ref.iconEl && ref.entry.key === "battery") {
          ref.iconEl.setAttribute("icon", this._batteryIcon(num(st.state)));
        }
      }
    }

    _updateControls() {
      const states = this._hass.states || {};
      for (const [entityId, ref] of this._refs.selects) {
        const st = states[entityId];
        if (!ref.el) continue;
        const available = isAvailableState(st);
        const pending = this._pending.get(entityId);
        const effective = pending?.kind === "state" ? pending.state : st?.state;
        ref.el.classList.toggle("unavailable", !available);
        ref.el.classList.toggle("pending", !!pending);
        const options = Array.isArray(st?.attributes?.options) ? st.attributes.options : [];
        if (ref.selectEl) {
          const optionValues = options.map((option) => String(option));
          const currentValues = [...ref.selectEl.options].map((option) => option.value);
          const changed =
            currentValues.length !== optionValues.length ||
            currentValues.some((value, index) => value !== optionValues[index]);
          if (changed) {
            ref.selectEl.innerHTML = options
              .map(
                (option) =>
                  `<option value="${escapeHtml(String(option))}">${escapeHtml(titleCase(String(option).replace(/_/g, " ")))}</option>`,
              )
              .join("");
          }
          ref.selectEl.value = String(effective ?? "");
          ref.selectEl.disabled = !available || !!pending;
        }
        if (ref.stateEl) {
          if (!available) ref.stateEl.textContent = "Unavailable";
          else {
            const label = titleCase(String(effective ?? "—").replace(/_/g, " "));
            ref.stateEl.textContent = pending ? `${label}…` : label;
          }
        }
      }
      for (const [entityId, ref] of this._refs.numbers) {
        const st = states[entityId];
        if (!ref.el) continue;
        const attrs = st?.attributes || {};
        const available = isAvailableState(st);
        const pending = this._pending.get(entityId);
        const rawValue = pending?.kind === "state" ? pending.state : st?.state;
        const value = num(rawValue);
        const min = num(attrs.min) ?? 0;
        const max = num(attrs.max) ?? 100;
        const step = num(attrs.step) ?? 1;
        ref.el.classList.toggle("unavailable", !available);
        ref.el.classList.toggle("pending", !!pending);
        if (ref.rangeEl) {
          ref.rangeEl.min = String(min);
          ref.rangeEl.max = String(max);
          ref.rangeEl.step = String(step);
          const active = this._rangeActive === entityId;
          if (!active && value !== null) {
            if (Number(ref.rangeEl.value) !== value) ref.rangeEl.value = String(value);
            const pct = max > min ? clamp(((value - min) / (max - min)) * 100, 0, 100) : 0;
            ref.rangeEl.style.setProperty("--pct", `${pct}%`);
            ref.rangeEl.setAttribute("aria-valuetext", `${value}`);
          }
          ref.rangeEl.disabled = !available || !!pending || max <= min;
        }
        if (ref.stateEl) {
          const formatted = available ? this._formatNumberState(value, attrs) : "Unavailable";
          ref.stateEl.textContent = pending && formatted !== "—" ? `${formatted}…` : formatted;
        }
      }
      for (const [entityId, ref] of this._refs.buttons) {
        const st = states[entityId];
        if (!ref.el) continue;
        const available = !!st && st.state !== "unavailable";
        ref.el.classList.toggle("unavailable", !available);
        ref.el.setAttribute("aria-disabled", String(!available));
        ref.el.tabIndex = available ? 0 : -1;
      }
    }

    _metricSource(entry) {
      const states = this._hass.states || {};
      const st = states[entry.eid];
      if (!st) return null;
      if (entry.source === "climate") {
        if (!isAvailableState(st)) return null;
        const value = num(st.attributes?.[entry.attr]);
        if (value === null) return null;
        return { value, unit: entry.unit || (entry.attr === "current_temperature" ? st.attributes?.temperature_unit : "%") || "" };
      }
      if (!isAvailableState(st)) return null;
      return { value: st.state, unit: st.attributes?.unit_of_measurement || entry.unit || "" };
    }

    _formatMetric(entry, source) {
      if (!source) return null;
      if (entry.key === "air_quality") {
        const raw = String(source.value).toLowerCase();
        const mapped = AIR_QUALITY[raw] || { label: titleCase(raw.replace(/_/g, " ")), tone: "neutral" };
        return { text: mapped.label, tone: mapped.tone };
      }
      const n = num(source.value);
      if (n === null) return { text: String(source.value), tone: "neutral" };
      const unit = source.unit || "";
      if (entry.key === "temperature") {
        const joined = unit.startsWith("°") ? `${n.toFixed(1)}${unit}` : unit ? `${n.toFixed(1)} ${unit}` : `${n.toFixed(1)}°`;
        return { text: joined, tone: "neutral" };
      }
      if (entry.key === "humidity") {
        return { text: `${Math.round(n)}${unit === "%" || !unit ? "%" : ` ${unit}`}`, tone: "neutral" };
      }
      if (entry.key === "carbon_dioxide") {
        return {
          text: `${Math.round(n)}${unit ? ` ${unit}` : " ppm"}`,
          tone: n > 1500 ? "bad" : n > 1000 ? "warn" : "good",
        };
      }
      if (entry.key === "pm25") {
        const value = Number.isInteger(n) ? String(n) : n.toFixed(1);
        return {
          text: `${value}${unit ? ` ${unit}` : " µg/m³"}`,
          tone: n > 35 ? "bad" : n > 15 ? "warn" : "good",
        };
      }
      if (entry.key === "lux") {
        const value = n >= 10 ? String(Math.round(n)) : formatNumber(n, 1);
        return { text: `${value}${unit ? ` ${unit}` : " lx"}`, tone: "neutral" };
      }
      return { text: `${formatNumber(n, 1)}${unit ? ` ${unit}` : ""}`, tone: "neutral" };
    }

    _updateEnvironment() {
      for (const [key, ref] of this._refs.env) {
        const entry = this._inv.env.find((item) => item.key === key);
        if (!entry || !ref.el) continue;
        const source = this._metricSource(entry);
        const formatted = source ? this._formatMetric(entry, source) : null;
        ref.el.classList.toggle("unavailable", !formatted);
        ref.el.dataset.tone = formatted?.tone || "neutral";
        if (ref.valueEl) ref.valueEl.textContent = formatted?.text ?? "—";
      }
    }

    _updateCameraHass() {
      if (!this._hass) return;
      for (const card of this._cameraCards) {
        if (card && "hass" in card) card.hass = this._hass;
      }
    }

    async _mountCameras() {
      if (!this._inv?.cameras?.length) return;
      const token = this._buildToken;
      const helpers = await window.loadCardHelpers?.();
      if (this._buildToken !== token || !this._built || !this.isConnected) return;
      if (!helpers?.createCardElement) return;
      for (const entityId of this._inv.cameras) {
        const slot = this._root.querySelector(`.camera-slot[data-entity="${entityId}"]`);
        if (!slot || slot.dataset.mounted === "1") continue;
        try {
          const card = helpers.createCardElement({
            type: "picture-entity",
            entity: entityId,
            camera_view: "auto",
            show_state: false,
            show_name: false,
          });
          card.hass = this._hass;
          slot.replaceChildren(card);
          slot.dataset.mounted = "1";
          this._cameraCards.push(card);
        } catch (error) {
          console.warn("homekit-room-card: camera card failed", entityId, error);
        }
      }
    }
  }

  if (!customElements.get(CARD_TAG)) {
    customElements.define(CARD_TAG, HomekitRoomCard);
  }
  if (!customElements.get(BOARD_TAG)) {
    customElements.define(BOARD_TAG, class extends HomekitRoomCard {});
  }

  window.customCards = window.customCards || [];
  if (!window.customCards.some((card) => card.type === CARD_TAG)) {
    window.customCards.push({
      type: CARD_TAG,
      name: "HomeKit Room Card",
      description: "Grouped, HomeKit-style room controls shared by room pages and the 3D model.",
      preview: false,
    });
  }
  if (!window.customCards.some((card) => card.type === BOARD_TAG)) {
    window.customCards.push({
      type: BOARD_TAG,
      name: "HomeKit Board Card",
      description: "HomeKit-style sections and controls for general dashboards.",
      preview: false,
    });
  }
})();
