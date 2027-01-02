/* Batteries & Plugs Overview Card
 * Auto-discovers battery sensors and smart plugs, groups them by floor and
 * room, and renders frosted glass device tiles with clickable status and type
 * filters matching the Security Overview and Non-Thread Devices cards.
 */
import {
  displayDeviceName,
  displayEntityName,
  getDisplayLabels,
  onDisplayLabels,
} from "/local/community/shared/display-labels.js";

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

const TYPE_DEFS = {
  battery: {
    key: "battery",
    label: "Battery",
    order: 10,
    icon: "mdi:battery",
    color: "amber",
  },
  plug: {
    key: "plug",
    label: "Plug",
    order: 20,
    icon: "mdi:power-socket",
    color: "teal",
  },
};

const TYPE_COLOR_HEX = {
  amber: "#ffc107",
  teal: "#009688",
  gray: "#9aa0a6",
};

const esc = (x) =>
  String(x ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

function batteryIcon(pct) {
  if (pct === null) return "mdi:battery-unknown";
  if (pct >= 95) return "mdi:battery";
  if (pct >= 85) return "mdi:battery-90";
  if (pct >= 75) return "mdi:battery-80";
  if (pct >= 65) return "mdi:battery-70";
  if (pct >= 55) return "mdi:battery-60";
  if (pct >= 45) return "mdi:battery-50";
  if (pct >= 35) return "mdi:battery-40";
  if (pct >= 25) return "mdi:battery-30";
  if (pct >= 15) return "mdi:battery-20";
  if (pct >= 5) return "mdi:battery-10";
  return "mdi:battery-alert";
}

class BatteriesOverviewCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._items = null;
    this._sig = "";
    this._regKey = "";
    this._raf = null;
    this._tileEls = new Map();
    this._tileItems = new WeakMap();
    this._built = false;
    this._config = {};
    this._exclude = [];
    this._plugs = new Set();
    this._floors = new Map();
    this._floorsRequested = false;
    this._statsEl = null;
    this._filters = { status: new Set(), type: new Set() };
    this._labels = getDisplayLabels();
    this._labelsOff = null;
  }

  setConfig(config) {
    this._config = config || {};
    this._exclude = Array.isArray(this._config.exclude)
      ? this._config.exclude.map(String)
      : [];
    this._plugs = new Set(
      Array.isArray(this._config.plugs) ? this._config.plugs.map(String) : []
    );
    if (this._built) this._refresh(true);
  }

  connectedCallback() {
    this._built = true;
    if (!this._labelsOff) {
      this._labelsOff = onDisplayLabels(() => {
        this._labels = getDisplayLabels();
        if (this._built && this._hass) this._refresh(true);
      });
    }
    this._loadFloors();
    if (this._hass) this._refresh(true);
  }

  disconnectedCallback() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    if (this._labelsOff) {
      this._labelsOff();
      this._labelsOff = null;
    }
  }

  getCardSize() {
    return 12;
  }

  set hass(hass) {
    this._hass = hass;
    this._updateTilesState();
    this._updateHeader();
    if (!this._built) return;
    this._loadFloors();
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      this._refresh();
      this._applyFilters();
    });
  }

  _loadFloors() {
    if (this._floorsRequested || !this._hass?.callWS) return;
    this._floorsRequested = true;
    this._hass
      .callWS({ type: "config/floor_registry/list" })
      .then((floors) => {
        const next = new Map();
        for (const floor of floors || []) {
          if (floor?.floor_id) next.set(floor.floor_id, floor);
        }
        if (next.size) {
          this._floors = next;
          this._regKey = "";
          this._refresh(true);
        }
      })
      .catch(() => {
        // Fall back to known floor ids until the registry is available.
      });
  }

  _floorForArea(areaId) {
    const area = areaId ? this._hass?.areas?.[areaId] : null;
    const floorId = area?.floor_id || null;
    if (!floorId) {
      return {
        id: "",
        name: "Unassigned",
        order: Number.MAX_SAFE_INTEGER,
        icon: "mdi:map-marker-question-outline",
      };
    }
    const floor =
      this._floors.get(floorId) || this._hass?.floors?.[floorId] || {};
    const fallbackName =
      floorId === "downstairs"
        ? "Ground"
        : floorId === "upstairs"
          ? "Upper"
          : floorId;
    return {
      id: floorId,
      name: floor.name || fallbackName,
      order: Number.isFinite(Number(floor.level))
        ? Number(floor.level)
        : Number.MAX_SAFE_INTEGER,
      icon:
        floor.icon ||
        (floorId === "upstairs"
          ? "mdi:home-floor-2"
          : floorId === "downstairs"
            ? "mdi:home-floor-1"
            : "mdi:home-floor-0"),
    };
  }

  _areaForItem(item) {
    const area = item.areaId ? this._hass?.areas?.[item.areaId] : null;
    return {
      id: item.areaId || "",
      name: area?.name || "Unassigned",
      icon: area?.icon || "mdi:map-marker-question-outline",
    };
  }

  _excluded(entityId, ent) {
    if (this._exclude.some((pattern) => this._glob(pattern, entityId))) return true;
    if (
      ent &&
      ["sensor"].includes(entityId.split(".")[0]) &&
      /(?:pixel|iphone|phone)/i.test(entityId)
    ) {
      return true;
    }
    return false;
  }

  _glob(pattern, value) {
    const regex = new RegExp(
      `^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`
    );
    return regex.test(value);
  }

  _isCandidate(entityId, ent, state) {
    if (!ent || ent.disabled_by) return false;
    const dot = entityId.indexOf(".");
    if (dot < 1) return false;
    const domain = entityId.slice(0, dot);
    if (this._excluded(entityId, ent)) return false;
    if (domain === "sensor") {
      if (ent.hidden_by || ent.entity_category === "config") return false;
      const deviceClass =
        state?.attributes?.device_class ||
        ent.original_device_class ||
        ent.device_class ||
        null;
      return deviceClass === "battery";
    }
    if (domain === "switch") {
      const explicit = this._plugs.has(entityId);
      if (!explicit) {
        if (ent.hidden_by || ent.entity_category) return false;
        if (!/plug/i.test(entityId)) return false;
      }
      return true;
    }
    return false;
  }

  _nameFor(entityId, ent, dev, state, kind) {
    if (kind === "battery") {
      const deviceName = dev?.id ? displayDeviceName(dev.id, "", true) : "";
      if (deviceName) return deviceName;
      const mapped = displayEntityName(entityId, "", true);
      const raw = String(
        mapped ||
          state?.attributes?.friendly_name ||
          ent?.original_name ||
          ent?.name ||
          entityId
      )
        .replace(/\s+/g, " ")
        .trim();
      return raw.replace(/\s+battery(?:\s+level)?$/i, "").trim() || raw;
    }
    const deviceName = dev?.id ? displayDeviceName(dev.id, "", true) : "";
    if (deviceName) return deviceName;
    const mapped = displayEntityName(entityId, "", true);
    const raw = String(
      mapped ||
        state?.attributes?.friendly_name ||
        ent?.original_name ||
        ent?.name ||
        entityId
    )
      .replace(/\s+/g, " ")
      .trim();
    return raw || entityId;
  }

  _discover(hass) {
    const entities = hass.entities || {};
    const devices = hass.devices || {};
    const states = hass.states || {};
    const items = [];
    for (const [entityId, ent] of Object.entries(entities)) {
      const state = states[entityId];
      if (!this._isCandidate(entityId, ent, state)) continue;
      const domain = entityId.slice(0, entityId.indexOf("."));
      const device = ent.device_id ? devices[ent.device_id] : null;
      if (device?.disabled_by) continue;
      const kind = domain === "sensor" ? "battery" : "plug";
      const type = TYPE_DEFS[kind];
      const areaId = ent.area_id || device?.area_id || null;
      const name = this._nameFor(entityId, ent, device, state, kind);
      items.push({
        entity: entityId,
        entityId,
        domain,
        kind,
        deviceId: ent.device_id || null,
        areaId,
        name,
        icon: kind === "battery" ? "mdi:battery" : type.icon,
        typeKey: kind,
        typeLabel: type.label,
        typeOrder: type.order,
        color: type.color,
      });
    }
    return { items };
  }

  _grouped(items) {
    const floors = new Map();
    for (const item of items) {
      const floor = this._floorForArea(item.areaId);
      const area = this._areaForItem(item);
      const floorKey = floor.id || "__unassigned";
      let floorGroup = floors.get(floorKey);
      if (!floorGroup) {
        floorGroup = { ...floor, areas: new Map() };
        floors.set(floorKey, floorGroup);
      }
      const areaKey = area.id || "__unassigned";
      let areaGroup = floorGroup.areas.get(areaKey);
      if (!areaGroup) {
        areaGroup = { ...area, items: [] };
        floorGroup.areas.set(areaKey, areaGroup);
      }
      areaGroup.items.push(item);
    }
    const byName = (a, b) =>
      a.typeOrder - b.typeOrder ||
      String(a.name || "").localeCompare(String(b.name || "")) ||
      String(a.entityId || "").localeCompare(String(b.entityId || ""));
    const floorRank = (floor) => {
      if (!floor.id) return Number.MAX_SAFE_INTEGER;
      const id = String(floor.id).toLowerCase();
      const name = String(floor.name || "").toLowerCase();
      if (id === "downstairs" || name === "ground" || name.startsWith("ground ")) return 0;
      if (id === "upstairs" || name === "upper" || name.startsWith("upper ")) return 1;
      const order = Number(floor.order);
      return Number.isFinite(order) ? 10 + order : Number.MAX_SAFE_INTEGER;
    };
    const areaRank = (area) => {
      const rank = ROOM_RANK.get(area.id);
      return rank === undefined ? Number.MAX_SAFE_INTEGER : rank;
    };
    return [...floors.values()]
      .sort(
        (a, b) =>
          floorRank(a) - floorRank(b) ||
          String(a.name || "").localeCompare(String(b.name || "")),
      )
      .map((floor) => ({
        ...floor,
        areas: [...floor.areas.values()]
          .sort((a, b) => {
            const rankA = areaRank(a);
            const rankB = areaRank(b);
            if (rankA !== rankB) return rankA - rankB;
            if (!a.id && b.id) return 1;
            if (a.id && !b.id) return -1;
            return String(a.name || "").localeCompare(String(b.name || ""));
          })
          .map((area) => ({
            ...area,
            items: [...area.items].sort(byName),
          })),
      }));
  }

  _batteryPct(item, state) {
    if (item.kind !== "battery") return null;
    if (!state || ["unavailable", "unknown", "none", ""].includes(String(state.state).toLowerCase())) {
      return null;
    }
    const pct = num(state.state);
    if (pct === null) return null;
    return Math.max(0, Math.min(100, pct));
  }

  _toneFor(item, state) {
    if (!state || ["unavailable", "unknown", "none", ""].includes(String(state.state).toLowerCase())) {
      return "muted";
    }
    if (item.kind === "plug") return "good";
    const pct = this._batteryPct(item, state);
    if (pct === null) return "muted";
    if (pct < 25) return "bad";
    if (pct < 75) return "warn";
    return "good";
  }

  _formatState(item, state) {
    if (!state || ["unavailable", "unknown", "none", ""].includes(String(state.state).toLowerCase())) {
      return "Unavailable";
    }
    if (item.kind === "plug") {
      const raw = String(state.state).toLowerCase();
      if (raw === "on") return "On";
      if (raw === "off") return "Off";
      return this._fallbackState(state);
    }
    const pct = this._batteryPct(item, state);
    if (pct !== null) return `${Math.round(pct)}%`;
    return this._fallbackState(state);
  }

  _fallbackState(state) {
    try {
      if (typeof this._hass?.formatEntityState === "function") {
        const formatted = this._hass.formatEntityState(state);
        if (formatted) return String(formatted);
      }
    } catch (_err) {
      // Fall back to the raw state below.
    }
    const raw = String(state?.state ?? "unavailable").replace(/_/g, " ");
    return raw ? raw[0].toUpperCase() + raw.slice(1) : "Unavailable";
  }

  _hasFilters() {
    return this._filters.status.size > 0 || this._filters.type.size > 0;
  }

  _matchesFilters(item) {
    const tone = this._toneFor(item, this._hass?.states?.[item.entity]);
    if (this._filters.status.size && !this._filters.status.has(tone)) return false;
    if (this._filters.type.size && !this._filters.type.has(item.typeKey)) return false;
    return true;
  }

  _visibleItems() {
    return (this._items?.items || []).filter((item) => this._matchesFilters(item));
  }

  _counts(items = this._visibleItems()) {
    const states = this._hass?.states || {};
    let low = 0;
    let critical = 0;
    let offline = 0;
    const types = { battery: 0, plug: 0 };
    for (const item of items) {
      const state = states[item.entity];
      const tone = this._toneFor(item, state);
      if (tone === "muted") offline += 1;
      else if (item.kind === "battery") {
        const pct = this._batteryPct(item, state);
        if (pct !== null && pct < 75) low += 1;
        if (pct !== null && pct < 25) critical += 1;
      }
      types[item.typeKey] = (types[item.typeKey] || 0) + 1;
    }
    return { total: items.length, low, critical, offline, types };
  }

  _statusCounts(items = this._items?.items || []) {
    const states = this._hass?.states || {};
    const counts = { good: 0, warn: 0, bad: 0, muted: 0 };
    for (const item of items) {
      const tone = this._toneFor(item, states[item.entity]);
      if (counts[tone] !== undefined) counts[tone] += 1;
    }
    return counts;
  }

  _updateHeader() {
    if (!this._statsEl) return;
    const allItems = this._items?.items || [];
    const visibleItems = this._visibleItems();
    const { total, low, critical, offline } = this._counts(visibleItems);
    const totalLabel =
      visibleItems.length === allItems.length
        ? `<strong>${total}</strong> items`
        : `<strong>${total}</strong> of ${allItems.length} items`;
    this._statsEl.innerHTML = [
      `<span class="chip"><span class="dot good"></span>${totalLabel}</span>`,
      `<span class="chip"><span class="dot warn"></span><strong>${low}</strong> below 75%</span>`,
      `<span class="chip"><span class="dot bad"></span><strong>${critical}</strong> below 25%</span>`,
      `<span class="chip"><span class="dot muted"></span><strong>${offline}</strong> unavailable</span>`,
    ].join("");
  }

  _typeLegend(model) {
    const types = new Map();
    for (const item of model.items) {
      let entry = types.get(item.typeKey);
      if (!entry) {
        entry = {
          key: item.typeKey,
          label: item.typeLabel,
          order: item.typeOrder,
          color: item.color,
          count: 0,
        };
        types.set(item.typeKey, entry);
      }
      entry.count += 1;
    }
    const entries = [...types.values()].sort(
      (a, b) => a.order - b.order || a.label.localeCompare(b.label)
    );
    if (!entries.length) return "";
    return `<div class="legend type-legend">
      <span class="legend-label">Types</span>
      ${entries
        .map((entry) => {
          const color = TYPE_COLOR_HEX[entry.color] || TYPE_COLOR_HEX.gray;
          return `<button type="button" class="item type-pill" style="--tc:${color}" data-filter-dim="type" data-filter-value="${esc(entry.key)}" aria-pressed="${this._filters.type.has(entry.key)}"><span class="tsw"></span><span>${esc(entry.label)}</span><span class="count">${entry.count}</span></button>`;
        })
        .join("")}
    </div>`;
  }

  _syncTile(tile, item) {
    if (!tile) return;
    const state = this._hass?.states?.[item.entity];
    const tone = this._toneFor(item, state);
    const stateText = this._formatState(item, state);
    tile.dataset.tone = tone;
    const stateEl = tile.querySelector(".state-text");
    if (stateEl) stateEl.textContent = stateText;
    const iconEl = tile.querySelector(".tile-icon ha-icon");
    if (iconEl) {
      const pct = this._batteryPct(item, state);
      iconEl.setAttribute("icon", item.kind === "battery" ? batteryIcon(pct) : item.icon);
    }
    tile.setAttribute(
      "aria-label",
      `${item.name}, ${item.typeLabel}, ${stateText}`
    );
    tile.title = `${item.name} (${item.typeLabel}) · ${stateText}`;
  }

  _updateTilesState() {
    for (const tile of this._tileEls.values()) {
      if (!tile.isConnected) continue;
      const item = this._tileItems.get(tile);
      if (item) this._syncTile(tile, item);
    }
  }

  _createTile(item) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "device-tile";
    tile.dataset.entity = item.entity;
    tile.dataset.type = item.typeKey;
    tile.style.setProperty(
      "--type-color",
      TYPE_COLOR_HEX[item.color] || TYPE_COLOR_HEX.gray
    );

    const icon = document.createElement("span");
    icon.className = "tile-icon";
    const haIcon = document.createElement("ha-icon");
    haIcon.setAttribute("icon", item.icon);
    icon.appendChild(haIcon);

    const main = document.createElement("span");
    main.className = "tile-main";
    const head = document.createElement("span");
    head.className = "tile-head";
    const name = document.createElement("span");
    name.className = "tile-name";
    name.textContent = item.name;
    name.title = item.name;
    const statusDot = document.createElement("span");
    statusDot.className = "status-dot";
    statusDot.setAttribute("aria-hidden", "true");
    head.append(name, statusDot);

    const sub = document.createElement("span");
    sub.className = "tile-sub";
    const stateText = document.createElement("span");
    stateText.className = "state-text";
    sub.append(stateText);
    main.append(head, sub);
    tile.append(icon, main);

    tile.addEventListener("click", () => {
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          bubbles: true,
          composed: true,
          detail: { entityId: item.entity },
        })
      );
    });

    this._tileItems.set(tile, item);
    this._tileEls.set(item.entity, tile);
    this._syncTile(tile, item);
    return tile;
  }

  _signature(model) {
    return model.items
      .map((x) =>
        [x.entityId, x.name, x.typeKey, x.typeLabel, x.areaId].join("|")
      )
      .join(";");
  }

  _refresh(force = false) {
    if (!this._hass || !this._built) return;
    const hass = this._hass;
    const states = hass.states || {};
    const entities = hass.entities || {};
    const devices = hass.devices || {};
    const areas = hass.areas || {};
    const floors = hass.floors || {};
    const regKey = [
      Object.keys(entities).length,
      Object.keys(devices).length,
      Object.keys(states).length,
      Object.values(areas).map((a) => `${a.area_id}:${a.name}:${a.floor_id}`).join(","),
      Object.values(floors).map((f) => `${f.floor_id}:${f.name}:${f.level}`).join(","),
    ].join("|");
    if (!force && regKey === this._regKey && this._items) return;
    this._regKey = regKey;

    const model = this._discover(hass);
    const sig = this._signature(model);
    if (!force && sig === this._sig && this._items) return;
    this._sig = sig;
    this._items = model;
    this._render(model);
  }

  _render(model) {
    const root = this.shadowRoot;
    const floors = this._grouped(model.items);
    const title = this._config.title || "Batteries & Plugs";
    const subtitle =
      this._config.subtitle || "Battery levels and smart plugs by room";
    const icon = this._config.icon || "mdi:battery-charging";
    const statusCounts = this._statusCounts(model.items);
    root.innerHTML = `
      <style>
        :host { display: block; }
        .wrap {
          --bp-bg: var(--glass-base, var(--ha-card-background, var(--card-background-color, #1c1c1e)));
          --bp-fg: var(--primary-text-color, #e8e8e8);
          --bp-muted: var(--secondary-text-color, #9aa0a6);
          --bp-line: color-mix(in srgb, var(--bp-fg) 9%, transparent);
          --bp-primary: var(--primary-color, #03a9f4);
          --bp-good: var(--success-color, #43a047);
          --bp-warn: var(--amber-color, var(--warning-color, #fb8c00));
          --bp-bad: var(--error-color, #e53935);
          --bp-tile-w: clamp(200px, 13.4vw, 240px);
          display: flex;
          flex-direction: column;
          overflow: visible;
          background: transparent;
          -webkit-backdrop-filter: none;
          backdrop-filter: none;
          color: var(--bp-fg);
          border: 0;
          border-radius: 0;
          box-shadow: none;
        }
        .topbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 12px 16px;
          padding: 16px 20px 14px;
          border-bottom: 1px solid var(--bp-line);
        }
        .heading { display: flex; align-items: center; gap: 9px; min-width: 0; }
        .heading ha-icon {
          box-sizing: border-box;
          flex: none;
          width: 32px;
          height: 32px;
          padding: 7px;
          border-radius: 10px;
          color: var(--bp-primary);
          background: color-mix(in srgb, var(--bp-primary) 13%, transparent);
          --mdc-icon-size: 18px;
        }
        h1 {
          margin: 0;
          font-size: 20px;
          font-weight: 600;
          line-height: 1.2;
          letter-spacing: -0.025em;
          white-space: nowrap;
        }
        .sub {
          font-size: 12px;
          color: var(--bp-muted);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .stats { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1 1 auto; }
        .chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 10px;
          border-radius: 999px;
          background: color-mix(in srgb, var(--bp-fg) 6%, transparent);
          color: var(--bp-muted);
          font-size: 11.5px;
          font-weight: 500;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .chip strong { color: var(--bp-fg); font-weight: 600; }
        .chip .dot, .legend .sw { width: 9px; height: 9px; border-radius: 50%; background: var(--bp-muted); flex: none; }
        .dot.good, .sw.good { background: var(--bp-good); }
        .dot.warn, .sw.warn { background: var(--bp-warn); }
        .dot.bad, .sw.bad { background: var(--bp-bad); }
        .dot.muted, .sw.muted { background: var(--bp-muted); }
        .legend {
          display: flex;
          flex: 1 1 100%;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px 14px;
          color: var(--bp-muted);
          font-size: 11px;
        }
        .legend + .legend { padding-top: 1px; }
        .legend .item { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
        .legend .legend-label {
          color: var(--bp-muted);
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .legend .count { opacity: 0.75; font-variant-numeric: tabular-nums; }
        .legend button.item {
          padding: 2px 6px;
          border: 0;
          border-radius: 999px;
          background: transparent;
          color: inherit;
          font: inherit;
          cursor: pointer;
          transition: background-color 150ms ease, color 150ms ease, box-shadow 150ms ease;
        }
        .legend button.item:hover {
          color: var(--bp-fg);
          background: color-mix(in srgb, var(--bp-fg) 7%, transparent);
        }
        .legend button.item:not(.type-pill)[aria-pressed="true"] {
          color: var(--bp-fg);
          background: color-mix(in srgb, var(--bp-primary) 16%, transparent);
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bp-primary) 38%, transparent);
        }
        .legend .legend-reset {
          min-height: 22px;
          padding: 2px 8px;
          border: 0;
          border-radius: 999px;
          background: color-mix(in srgb, var(--bp-fg) 8%, transparent);
          color: var(--bp-fg);
          font: inherit;
          cursor: pointer;
        }
        .legend .legend-reset:hover { background: color-mix(in srgb, var(--bp-fg) 14%, transparent); }
        .legend .legend-reset[hidden] {
          display: inline-flex;
          visibility: hidden;
          pointer-events: none;
        }
        .type-pill {
          padding: 2px 8px;
          border-radius: 999px;
          gap: 5px;
          color: color-mix(in srgb, var(--tc) 72%, var(--bp-fg));
          background: color-mix(in srgb, var(--tc) 16%, transparent);
          border: 1px solid color-mix(in srgb, var(--tc) 38%, transparent);
        }
        .type-pill[aria-pressed="true"] {
          color: color-mix(in srgb, var(--tc) 88%, var(--bp-fg));
          background: color-mix(in srgb, var(--tc) 26%, transparent);
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tc) 58%, transparent);
        }
        .type-pill .tsw { background: var(--tc); }
        .tsw { width: 9px; height: 9px; border-radius: 50%; flex: none; }
        .content { padding: 18px 20px 22px; }
        .floor + .floor { margin-top: 24px; }
        .floor-head {
          display: flex;
          align-items: center;
          gap: 9px;
          margin: 0 0 12px;
          padding-bottom: 10px;
          border-bottom: 1px solid var(--bp-line);
          color: var(--bp-fg);
          font-size: 20px;
          font-weight: 650;
          line-height: 1.25;
          letter-spacing: -0.02em;
        }
        .floor-head .floor-title {
          display: inline-flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
        }
        .floor-head .floor-title ha-icon { --mdc-icon-size: 23px; color: var(--bp-primary); }
        .floor-head .floor-count {
          margin-left: auto;
          color: var(--bp-muted);
          font-size: 11.5px;
          font-weight: 500;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .rooms {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          gap: 12px;
        }
        .area {
          flex: 0 1 auto;
          box-sizing: border-box;
          width: min(
            100%,
            calc(
              var(--room-cols, 1) * var(--bp-tile-w) +
                (var(--room-cols, 1) - 1) * 10px + 22px
            )
          );
          min-width: 0;
          padding: 10px;
          border-radius: 16px;
          background: color-mix(in srgb, var(--bp-fg) 3.2%, transparent);
          border: 1px solid color-mix(in srgb, var(--bp-fg) 6%, transparent);
        }
        .area-head {
          display: flex;
          align-items: center;
          gap: 6px;
          margin: 0 0 8px 2px;
          color: var(--bp-muted);
          font-size: 11.5px;
          font-weight: 650;
          letter-spacing: 0.06em;
          line-height: 1.2;
          text-transform: uppercase;
        }
        .area-head ha-icon { --mdc-icon-size: 16px; color: var(--bp-primary); }
        .grid {
          display: grid;
          gap: 10px;
          grid-template-columns: repeat(
            auto-fill,
            minmax(min(100%, var(--bp-tile-w)), 1fr)
          );
        }
        .grid > * { min-width: 0; }
        .device-tile {
          --type-color: var(--bp-primary);
          position: relative;
          display: flex;
          align-items: center;
          gap: 12px;
          width: 100%;
          min-height: 82px;
          margin: 0;
          padding: 12px 14px;
          border-radius: 15px;
          border: 1px solid color-mix(in srgb, var(--bp-fg) 10%, transparent);
          background:
            linear-gradient(150deg, var(--glass-sheen, rgba(255, 255, 255, 0.09)), transparent 58%),
            color-mix(in srgb, var(--bp-bg) 76%, transparent);
          box-shadow:
            inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
            0 8px 20px -16px rgba(0, 0, 0, 0.55);
          color: var(--bp-fg);
          font: inherit;
          text-align: left;
          cursor: pointer;
          appearance: none;
          transition:
            background-color 0.18s ease,
            border-color 0.18s ease,
            box-shadow 0.18s ease,
            transform 0.12s ease,
            opacity 0.18s ease;
        }
        .device-tile:hover {
          border-color: color-mix(in srgb, var(--bp-fg) 20%, transparent);
          transform: translateY(-1px);
          box-shadow:
            inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
            0 12px 24px -16px rgba(0, 0, 0, 0.55);
        }
        .device-tile:focus-visible { outline: 2px solid var(--bp-primary); outline-offset: 2px; }
        .device-tile[data-tone="warn"] {
          border-color: color-mix(in srgb, var(--bp-warn) 38%, transparent);
          background:
            linear-gradient(150deg, var(--glass-sheen, rgba(255, 255, 255, 0.08)), transparent 58%),
            color-mix(in srgb, var(--bp-warn) 10%, color-mix(in srgb, var(--bp-bg) 74%, transparent));
        }
        .device-tile[data-tone="bad"] {
          border-color: color-mix(in srgb, var(--bp-bad) 44%, transparent);
          background:
            linear-gradient(150deg, var(--glass-sheen, rgba(255, 255, 255, 0.08)), transparent 58%),
            color-mix(in srgb, var(--bp-bad) 12%, color-mix(in srgb, var(--bp-bg) 72%, transparent));
        }
        .device-tile[data-tone="muted"] { opacity: 0.58; }
        .device-tile[hidden] { display: none; }
        .tile-icon {
          flex: none;
          width: 40px;
          height: 40px;
          display: grid;
          place-items: center;
          border-radius: 12px;
          color: color-mix(in srgb, var(--type-color) 72%, var(--bp-fg));
          background: color-mix(in srgb, var(--type-color) 16%, transparent);
          border: 1px solid color-mix(in srgb, var(--type-color) 26%, transparent);
          --mdc-icon-size: 20px;
        }
        .tile-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
        .tile-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .tile-name {
          flex: 1;
          min-width: 0;
          display: -webkit-box;
          overflow: hidden;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
          font-size: 14px;
          font-weight: 600;
          line-height: 1.25;
          letter-spacing: -0.01em;
        }
        .status-dot {
          flex: none;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--bp-good);
          box-shadow: 0 0 0 2px color-mix(in srgb, var(--bp-fg) 8%, transparent);
        }
        .device-tile[data-tone="warn"] .status-dot { background: var(--bp-warn); }
        .device-tile[data-tone="bad"] .status-dot { background: var(--bp-bad); }
        .device-tile[data-tone="muted"] .status-dot { background: var(--bp-muted); }
        .tile-sub {
          display: flex;
          align-items: center;
          min-width: 0;
          color: color-mix(in srgb, var(--bp-fg) 78%, var(--bp-muted));
          font-size: 11.5px;
          line-height: 1.25;
        }
        .state-text {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .device-tile[data-tone="warn"] .state-text {
          color: color-mix(in srgb, var(--bp-warn) 75%, var(--bp-fg));
        }
        .device-tile[data-tone="bad"] .state-text {
          color: color-mix(in srgb, var(--bp-bad) 78%, var(--bp-fg));
        }
        .empty { color: var(--bp-muted); padding: 8px 0; }
        @media (max-width: 700px) {
          .wrap { --bp-tile-w: 150px; }
          .topbar { padding: 13px 14px 11px; }
          .heading h1 { font-size: 18px; }
          .sub { display: none; }
          .content { padding: 14px 14px 16px; }
          .floor + .floor { margin-top: 20px; }
          .floor-head { font-size: 18px; margin-bottom: 10px; padding-bottom: 8px; }
          .area { width: 100%; padding: 10px; border-radius: 15px; }
          .grid {
            gap: 8px;
            grid-template-columns: repeat(
              auto-fill,
              minmax(min(100%, var(--bp-tile-w)), 1fr)
            );
          }
          .device-tile { gap: 9px; min-height: 72px; padding: 9px 10px; border-radius: 13px; }
          .tile-icon { width: 34px; height: 34px; border-radius: 10px; --mdc-icon-size: 17px; }
          .tile-name { font-size: 13px; }
          .tile-sub { font-size: 11px; }
        }
      </style>
      <div class="wrap">
        <div class="topbar">
          <div class="heading">
            <ha-icon icon="${esc(icon)}"></ha-icon>
            <div style="min-width:0">
              <h1>${esc(title)}</h1>
              <div class="sub">${esc(subtitle)}</div>
            </div>
          </div>
          <div class="stats"></div>
          <div class="legend">
            <button type="button" class="item" data-filter-dim="status" data-filter-value="good" aria-pressed="${this._filters.status.has("good")}"><span class="sw good"></span>OK<span class="count">${statusCounts.good}</span></button>
            <button type="button" class="item" data-filter-dim="status" data-filter-value="warn" aria-pressed="${this._filters.status.has("warn")}"><span class="sw warn"></span>Low<span class="count">${statusCounts.warn}</span></button>
            <button type="button" class="item" data-filter-dim="status" data-filter-value="bad" aria-pressed="${this._filters.status.has("bad")}"><span class="sw bad"></span>Critical<span class="count">${statusCounts.bad}</span></button>
            <button type="button" class="item" data-filter-dim="status" data-filter-value="muted" aria-pressed="${this._filters.status.has("muted")}"><span class="sw muted"></span>Unavailable<span class="count">${statusCounts.muted}</span></button>
            <button type="button" class="legend-reset"${this._hasFilters() ? "" : " hidden"}>Show all</button>
          </div>
          ${this._typeLegend(model)}
        </div>
        <div class="content">
          ${floors.length ? floors.map((floor) => {
            const floorTotal = floor.areas.reduce((sum, area) => sum + area.items.length, 0);
            return `
            <section class="floor" data-floor="${esc(floor.id || "unassigned")}">
              <div class="floor-head">
                <span class="floor-title"><ha-icon icon="${esc(floor.icon)}"></ha-icon><span>${esc(floor.name)}</span></span>
                <span class="floor-count" data-total="${floorTotal}">${floorTotal} item${floorTotal === 1 ? "" : "s"}</span>
              </div>
              <div class="rooms">
                ${floor.areas.map((area) => {
                  const cols = Math.min(Math.max(area.items.length, 1), 4);
                  return `<section class="area" data-area="${esc(area.id || "unassigned")}" style="--room-cols:${cols}">
                    <div class="area-head"><ha-icon icon="${esc(area.icon)}"></ha-icon><span>${esc(area.name)}</span></div>
                    <div class="grid" data-grid="${esc(`${floor.id || "unassigned"}:${area.id || "unassigned"}`)}"></div>
                  </section>`;
                }).join("")}
              </div>
            </section>`;
          }).join("") : `<div class="empty">No batteries or smart plugs found.</div>`}
          <div class="empty filter-empty" hidden></div>
        </div>
      </div>
    `;
    this._statsEl = root.querySelector(".stats");
    root.querySelector(".topbar").addEventListener("click", (event) => {
      this._handleLegendClick(event);
    });
    this._updateHeader();
    this._tileEls.clear();
    const grids = new Map(
      [...root.querySelectorAll(".grid[data-grid]")].map((grid) => [
        grid.dataset.grid,
        grid,
      ])
    );
    for (const floor of floors) {
      for (const area of floor.areas) {
        const gridKey = `${floor.id || "unassigned"}:${area.id || "unassigned"}`;
        const grid = grids.get(gridKey);
        if (!grid) continue;
        for (const item of area.items) grid.appendChild(this._createTile(item));
      }
    }
    this._syncFilterButtons();
    this._applyFilters();
  }

  _syncFilterButtons() {
    if (!this.shadowRoot) return;
    for (const button of this.shadowRoot.querySelectorAll(
      "[data-filter-dim][data-filter-value]"
    )) {
      const dim = button.getAttribute("data-filter-dim");
      const value = button.getAttribute("data-filter-value");
      const set = this._filters[dim];
      if (set) button.setAttribute("aria-pressed", String(set.has(value)));
    }
    const reset = this.shadowRoot.querySelector(".legend-reset");
    if (reset) reset.hidden = !this._hasFilters();
  }

  _handleLegendClick(event) {
    if (event.target.closest?.(".legend-reset")) {
      this._filters.status.clear();
      this._filters.type.clear();
      this._syncFilterButtons();
      this._applyFilters();
      return;
    }
    const button = event.target.closest?.("[data-filter-dim][data-filter-value]");
    if (!button) return;
    const dim = button.getAttribute("data-filter-dim");
    const value = button.getAttribute("data-filter-value");
    const set = this._filters[dim];
    if (!set) return;
    if (set.has(value)) set.delete(value);
    else set.add(value);
    this._syncFilterButtons();
    this._applyFilters();
  }

  _applyFilters() {
    if (!this.shadowRoot) return;
    const root = this.shadowRoot;
    for (const tile of this._tileEls.values()) {
      const item = this._tileItems.get(tile);
      if (!item) continue;
      tile.hidden = !this._matchesFilters(item);
    }
    for (const area of root.querySelectorAll(".area")) {
      const visible = [...area.querySelectorAll(".device-tile")].some(
        (el) => !el.hidden
      );
      area.hidden = !visible;
    }
    for (const floor of root.querySelectorAll(".floor")) {
      const tiles = [...floor.querySelectorAll(".device-tile")];
      const visible = tiles.filter((el) => !el.hidden).length;
      floor.hidden = visible === 0;
      const count = floor.querySelector(".floor-count");
      if (count) {
        const total = Number(count.dataset.total || tiles.length);
        count.textContent =
          visible === total
            ? `${total} item${total === 1 ? "" : "s"}`
            : `${visible} of ${total} items`;
      }
    }
    const visibleItems = this._visibleItems();
    const empty = root.querySelector(".filter-empty");
    if (empty) {
      const show = this._hasFilters() && visibleItems.length === 0;
      empty.hidden = !show;
      empty.textContent = show
        ? "No batteries or plugs match the selected filters."
        : "";
    }
    this._syncFilterButtons();
    this._updateHeader();
  }
}

if (!customElements.get("batteries-overview-card")) {
  customElements.define("batteries-overview-card", BatteriesOverviewCard);
}
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "batteries-overview-card")) {
  window.customCards.push({
    type: "batteries-overview-card",
    name: "Batteries & Plugs Overview",
    description:
      "Auto-discovers battery sensors and smart plugs, grouped by floor and room with clickable status and type filters.",
  });
}
