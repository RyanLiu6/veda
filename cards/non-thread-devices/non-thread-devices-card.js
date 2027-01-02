/* Non-Thread Devices Card
 * Auto-discovers smart-home devices that are not part of the Thread mesh and
 * renders native Home Assistant tile cards grouped by floor and room, labeled
 * with device name, type, and protocol in a responsive grid.
 *
 * Thread devices are identified by their Matter Thread diagnostic entities in
 * the entity registry (including disabled diagnostics), so discovery does not
 * depend on the routing-role entity being enabled.
 */
import {
  displayDeviceName,
  displayEntityName,
  getDisplayLabels,
  onDisplayLabels,
} from "/local/community/shared/display-labels.js";

const THREAD_ROLE_RE = /_thread_routing_role(?:_\d+)?$/;

const DOMAINS = [
  { domain: "climate", group: "climate", priority: 0, displayOrder: 0 },
  { domain: "vacuum", group: "devices", priority: 1, displayOrder: 10 },
  { domain: "cover", group: "devices", priority: 2, displayOrder: 12 },
  { domain: "lock", group: "devices", priority: 3, displayOrder: 13 },
  { domain: "light", group: "devices", priority: 4, displayOrder: 11 },
  { domain: "camera", group: "cameras", priority: 5, displayOrder: 20 },
  { domain: "fan", group: "devices", priority: 6, displayOrder: 14 },
  { domain: "media_player", group: "devices", priority: 7, displayOrder: 15 },
  { domain: "water_heater", group: "devices", priority: 8, displayOrder: 16 },
  { domain: "humidifier", group: "devices", priority: 9, displayOrder: 17 },
  { domain: "lawn_mower", group: "devices", priority: 10, displayOrder: 18 },
  { domain: "siren", group: "devices", priority: 11, displayOrder: 19 },
  { domain: "valve", group: "devices", priority: 12, displayOrder: 21 },
  { domain: "switch", group: "devices", priority: 13, displayOrder: 22 },
];
const DOMAIN_MAP = Object.fromEntries(DOMAINS.map((d) => [d.domain, d]));

const TYPE_DEFS = {
  light: { key: "light", label: "Lights", singular: "Light", icon: "mdi:lightbulb-group-outline", order: 10, color: "amber" },
  climate: { key: "climate", label: "Climate", singular: "Climate", icon: "mdi:thermostat", order: 20, color: "deep-orange" },
  switch: { key: "switch", label: "Switches", singular: "Switch", icon: "mdi:power-socket", order: 30, color: "teal" },
  cover: { key: "cover", label: "Covers", singular: "Cover", icon: "mdi:garage", order: 40, color: "blue" },
  lock: { key: "lock", label: "Locks", singular: "Lock", icon: "mdi:lock", order: 50, color: "indigo" },
  camera: { key: "camera", label: "Cameras", singular: "Camera", icon: "mdi:cctv", order: 60, color: "purple" },
  vacuum: { key: "vacuum", label: "Vacuums", singular: "Vacuum", icon: "mdi:robot-vacuum", order: 70, color: "green" },
  fan: { key: "fan", label: "Fans", singular: "Fan", icon: "mdi:fan", order: 80, color: "cyan" },
  media_player: { key: "media", label: "Media players", singular: "Media Player", icon: "mdi:cast-connected", order: 90, color: "pink" },
  water_heater: { key: "water_heater", label: "Water heaters", singular: "Water Heater", icon: "mdi:water-boiler", order: 100, color: "orange" },
  humidifier: { key: "humidifier", label: "Humidifiers", singular: "Humidifier", icon: "mdi:air-humidifier", order: 110, color: "light-blue" },
  lawn_mower: { key: "lawn_mower", label: "Lawn mowers", singular: "Lawn Mower", icon: "mdi:robot-mower", order: 120, color: "lime" },
  siren: { key: "siren", label: "Sirens", singular: "Siren", icon: "mdi:alarm-light", order: 130, color: "red" },
  valve: { key: "valve", label: "Valves", singular: "Valve", icon: "mdi:valve", order: 140, color: "light-blue" },
};

const TYPE_COLOR_HEX = {
  amber: "#ffc107",
  "deep-orange": "#ff5722",
  teal: "#009688",
  blue: "#2196f3",
  indigo: "#3f51b5",
  purple: "#9c27b0",
  green: "#4caf50",
  cyan: "#00bcd4",
  pink: "#e91e63",
  orange: "#ff9800",
  "light-blue": "#039be5",
  lime: "#cddc39",
  red: "#f44336",
  gray: "#9aa0a6",
};

const ICONS = {
  "mdi:air-conditioner": { icon: "mdi:air-conditioner", color: "blue" },
  "mdi:thermostat": { icon: "mdi:thermostat", color: "deep-orange" },
  "mdi:robot-vacuum": { icon: "mdi:robot-vacuum", color: "teal" },
  "mdi:led-strip-variant": { icon: "mdi:led-strip-variant", color: "amber" },
  "mdi:lightbulb": { icon: "mdi:lightbulb", color: "amber" },
  "mdi:lamp": { icon: "mdi:lamp", color: "amber" },
  "mdi:garage": { icon: "mdi:garage", color: "blue" },
  "mdi:cctv": { icon: "mdi:cctv", color: "purple" },
  "mdi:doorbell-video": { icon: "mdi:doorbell-video", color: "green" },
  "mdi:lock": { icon: "mdi:lock", color: "indigo" },
  "mdi:fan": { icon: "mdi:fan", color: "teal" },
  "mdi:cast-connected": { icon: "mdi:cast-connected", color: "purple" },
  "mdi:toggle-switch-outline": { icon: "mdi:toggle-switch-outline", color: "teal" },
  "mdi:devices": { icon: "mdi:devices", color: "blue" },
};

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

const esc = (x) =>
  String(x ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

class NonThreadDevicesCard extends HTMLElement {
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
    this._exclude = new Set();
    this._include = new Set();
    this._registryThreadIds = new Set();
    this._registryThreadRequested = false;
    this._floors = new Map();
    this._floorsRequested = false;
    this._statsEl = null;
    this._filters = { status: new Set(), transport: new Set(), type: new Set() };
    this._labels = getDisplayLabels();
    this._labelsOff = null;
  }

  setConfig(config) {
    this._config = config || {};
    this._exclude = new Set(
      Array.isArray(this._config.exclude) ? this._config.exclude.map(String) : []
    );
    this._include = new Set(
      Array.isArray(this._config.include) ? this._config.include.map(String) : []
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
    this._loadRegistryThreadIds();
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
    this._loadRegistryThreadIds();
    this._loadFloors();
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      this._refresh();
      this._applyFilters();
    });
  }

  _isExcluded(entityId) {
    return this._exclude.has(entityId);
  }

  _isIncluded(entityId) {
    return this._include.has(entityId);
  }

  _isThreadRoleEntity(entityId) {
    return THREAD_ROLE_RE.test(entityId);
  }

  _loadRegistryThreadIds() {
    if (this._registryThreadRequested || !this._hass?.callWS) return;
    this._registryThreadRequested = true;
    this._hass
      .callWS({ type: "config/entity_registry/list" })
      .then((registry) => {
        const ids = new Set();
        for (const ent of registry || []) {
          if (ent?.device_id && this._isThreadRoleEntity(ent.entity_id || "")) {
            ids.add(ent.device_id);
          }
        }
        if (ids.size) {
          this._registryThreadIds = ids;
          this._regKey = "";
          this._refresh(true);
        }
      })
      .catch(() => {
        // Keep the request flag set; enabled Thread diagnostics still work.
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
        // Fall back to the known floor ids until the registry is available.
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
    const fallbackLevel = floorId === "downstairs" ? 1 : floorId === "upstairs" ? 2 : 99;
    const level = Number.isFinite(Number(floor.level))
      ? Number(floor.level)
      : fallbackLevel;
    const knownIcon =
      floorId === "downstairs"
        ? "mdi:home-floor-1"
        : floorId === "upstairs"
          ? "mdi:home-floor-2"
          : "mdi:layers-outline";
    const icon =
      typeof floor.icon === "string" && floor.icon
        ? floor.icon
        : Number.isInteger(level) && level >= 0 && level < 10
          ? `mdi:home-floor-${level}`
          : knownIcon;
    return { id: floorId, name: floor.name || fallbackName, order: level, icon };
  }

  _typeFor(item) {
    return (
      TYPE_DEFS[item.domain] || {
        key: item.domain,
        label: `${item.domain.replace(/_/g, " ")} devices`,
        singular: this._typeLabel(item.domain),
        icon: "mdi:devices",
        order: 999,
        color: "gray",
      }
    );
  }

  _typeLabel(domain) {
    const def = TYPE_DEFS[domain];
    if (def?.singular) return def.singular;
    return String(domain || "")
      .split("_")
      .filter(Boolean)
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join(" ");
  }

  _typeColor(domain) {
    return TYPE_DEFS[domain]?.color || "gray";
  }

  _areaForItem(item) {
    const area = item.areaId ? this._hass?.areas?.[item.areaId] : null;
    return {
      id: item.areaId || "",
      name: area?.name || "Unassigned",
      icon: area?.icon || "mdi:map-marker-question-outline",
    };
  }

  _groupedItems(items) {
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
      String(a.name || "").localeCompare(String(b.name || "")) ||
      String(a.entityId || "").localeCompare(String(b.entityId || ""));
    const typeOrder = (item) => this._typeFor(item).order;
    const floorRank = (floor) => {
      if (!floor.id) return Number.MAX_SAFE_INTEGER;
      const id = String(floor.id).toLowerCase();
      const name = String(floor.name || "").toLowerCase();
      if (id === "downstairs" || name === "ground" || name.startsWith("ground ")) return 0;
      if (id === "upstairs" || name === "upper" || name.startsWith("upper ")) return 1;
      const order = Number(floor.order);
      return Number.isFinite(order) ? 10 + order : Number.MAX_SAFE_INTEGER;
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
            const rankA = ROOM_RANK.has(a.id) ? ROOM_RANK.get(a.id) : Number.MAX_SAFE_INTEGER;
            const rankB = ROOM_RANK.has(b.id) ? ROOM_RANK.get(b.id) : Number.MAX_SAFE_INTEGER;
            if (rankA !== rankB) return rankA - rankB;
            if (!a.id && b.id) return 1;
            if (a.id && !b.id) return -1;
            return String(a.name || "").localeCompare(String(b.name || ""));
          })
          .map((area) => ({
            ...area,
            items: [...area.items].sort(
              (a, b) => typeOrder(a) - typeOrder(b) || byName(a, b)
            ),
          })),
      }));
  }

  _threadDeviceIds(hass) {
    const ids = new Set();
    const entities = hass.entities || {};
    const states = hass.states || {};
    const add = (eid) => {
      if (!this._isThreadRoleEntity(eid)) return;
      const ent = entities[eid];
      if (ent?.device_id) ids.add(ent.device_id);
    };
    for (const eid of Object.keys(entities)) add(eid);
    for (const eid of Object.keys(states)) add(eid);
    for (const id of this._registryThreadIds) ids.add(id);
    return ids;
  }

  _isVacuumMapCamera(ent) {
    return !!ent && ent.platform === "dreame_vacuum";
  }

  _transportFor(ent, dev) {
    if (ent?.platform === "matter") return "matter";
    const identifiers = Array.isArray(dev?.identifiers) ? dev.identifiers : [];
    return identifiers.some(
      (identifier) => Array.isArray(identifier) && identifier[0] === "matter"
    )
      ? "matter"
      : "wifi";
  }

  _nameFor(ent, dev, state, areaName, domain) {
    let raw = String(
      state?.attributes?.friendly_name ||
        ent?.original_name ||
        ent?.name ||
        dev?.name_by_user ||
        dev?.name ||
        ent?.entity_id ||
        ""
    )
      .replace(/\s+/g, " ")
      .trim();
    if (!raw) raw = ent?.entity_id || "";

    const mapped =
      (dev?.id ? displayDeviceName(dev.id, "", true) : "") ||
      displayEntityName(ent?.entity_id || "", true);
    let name = raw;
    if (domain === "cover") {
      const coverName = ent?.name || ent?.original_name;
      if (coverName) name = String(coverName).trim();
    }
    if (domain === "climate") {
      if (/ Air Conditioner$/i.test(raw)) {
        const shortArea = String(areaName || "")
          .replace(/\s*\[[UG]\]\s*$/i, "")
          .trim();
        name = shortArea ? `${shortArea} AC` : raw.replace(/\s+[A-Z0-9]{6,}\s+Air Conditioner$/i, " AC");
      } else if (/MYSA BB V\d+/i.test(raw)) {
        name = raw.replace(/\s+MYSA BB V\d+(?:\s+Thermostat)?$/i, " Mysa");
      }
    }
    if (domain === "cover" || domain === "climate") {
      return mapped || name || ent?.entity_id || "";
    }
    return mapped || name || ent?.entity_id || "";
  }

  _iconFor(item, ent, state, name) {
    const domain = item.domain;
    if (domain === "climate") {
      const raw = String(state?.attributes?.friendly_name || name || "");
      return / Air Conditioner$| AC$/i.test(raw) || / AC$/i.test(name)
        ? ICONS["mdi:air-conditioner"]
        : ICONS["mdi:thermostat"];
    }
    if (domain === "vacuum") return ICONS["mdi:robot-vacuum"];
    if (domain === "light") {
      const text = `${name || ""} ${ent?.entity_id || ""}`;
      if (/strip|led/i.test(text)) return ICONS["mdi:led-strip-variant"];
      if (/lamp/i.test(text)) return ICONS["mdi:lamp"];
      return ICONS["mdi:lightbulb"];
    }
    if (domain === "cover") {
      const dc = state?.attributes?.device_class;
      return dc === "garage" || /garage|gdo/i.test(name) ? ICONS["mdi:garage"] : ICONS["mdi:devices"];
    }
    if (domain === "camera") {
      const text = `${name} ${ent?.entity_id || ""}`;
      return /doorbell|door.?bell/i.test(text) ? ICONS["mdi:doorbell-video"] : ICONS["mdi:cctv"];
    }
    if (domain === "lock") return ICONS["mdi:lock"];
    if (domain === "fan") return ICONS["mdi:fan"];
    if (domain === "media_player") return ICONS["mdi:cast-connected"];
    if (domain === "switch") return ICONS["mdi:toggle-switch-outline"];
    return ICONS["mdi:devices"];
  }

  _discover(hass) {
    const entities = hass.entities || {};
    const devices = hass.devices || {};
    const states = hass.states || {};
    const areas = hass.areas || {};
    const threadIds = this._threadDeviceIds(hass);

    // One representative entity per non-Thread device. This mirrors the
    // existing curated list (for example, a garage opener appears once as its
    // door rather than as separate light/lock/switch tiles).
    const bestByDevice = new Map();

    for (const [eid, ent] of Object.entries(entities)) {
      if (!ent || ent.disabled_by || ent.hidden_by) continue;
      if (ent.platform === "keyframe_lights") continue;
      if (ent.entity_category) continue;
      const dot = eid.indexOf(".");
      if (dot < 1) continue;
      const domain = eid.slice(0, dot);
      const def = DOMAIN_MAP[domain];
      if (!def) continue;

      const did = ent.device_id;
      if (!did) continue;
      const dev = devices[did];
      if (!dev || dev.disabled_by) continue;
      if (threadIds.has(did)) continue;
      if (this._isExcluded(eid)) continue;
      if (domain === "camera" && this._isVacuumMapCamera(ent)) continue;

      const state = states[eid];
      const areaId = ent.area_id || dev.area_id || null;
      const area = areaId ? areas[areaId] : null;
      const areaName = area?.name || "";
      const name = this._nameFor(ent, dev, state, areaName, domain);
      const icon = this._iconFor({ domain }, ent, state, name);

      const candidate = {
        entity: eid,
        entityId: eid,
        domain,
        def,
        deviceId: did,
        areaId,
        name,
        icon: icon.icon,
        color: this._typeColor(domain),
        transport: this._transportFor(ent, dev),
        areaName,
        stateName: state?.attributes?.friendly_name || "",
        state: state?.state ?? "unavailable",
        typeLabel: this._typeLabel(domain),
        explicit: this._isIncluded(eid),
      };

      const prev = bestByDevice.get(did);
      if (!prev) {
        bestByDevice.set(did, candidate);
        continue;
      }
      const curRank = candidate.explicit ? -1 : candidate.def.priority;
      const prevRank = prev.explicit ? -1 : prev.def.priority;
      if (
        curRank < prevRank ||
        (curRank === prevRank && candidate.entityId.localeCompare(prev.entityId) < 0)
      ) {
        bestByDevice.set(did, candidate);
      }
    }

    // Explicitly included entities that were not captured above (for example,
    // an entity on a device that also has a higher-priority domain).
    const items = [...bestByDevice.values()];
    const seen = new Set(items.map((x) => x.entityId));
    for (const eid of this._include) {
      if (seen.has(eid)) continue;
      const ent = entities[eid];
      if (!ent || ent.disabled_by || ent.hidden_by || ent.entity_category) continue;
      if (ent.platform === "keyframe_lights") continue;
      const dot = eid.indexOf(".");
      if (dot < 1) continue;
      const domain = eid.slice(0, dot);
      const def = DOMAIN_MAP[domain];
      if (!def) continue;
      const did = ent.device_id;
      if (!did || !devices[did] || threadIds.has(did)) continue;
      if (domain === "camera" && this._isVacuumMapCamera(ent)) continue;
      const dev = devices[did];
      const state = states[eid];
      const areaId = ent.area_id || dev.area_id || null;
      const area = areaId ? areas[areaId] : null;
      const areaName = area?.name || "";
      const name = this._nameFor(ent, dev, state, areaName, domain);
      const icon = this._iconFor({ domain }, ent, state, name);
      items.push({
        entity: eid,
        entityId: eid,
        domain,
        def,
        deviceId: did,
        areaId,
        name,
        icon: icon.icon,
        color: this._typeColor(domain),
        transport: this._transportFor(ent, dev),
        areaName,
        stateName: state?.attributes?.friendly_name || "",
        state: state?.state ?? "unavailable",
        typeLabel: this._typeLabel(domain),
        explicit: true,
      });
      seen.add(eid);
    }

    const byName = (a, b) => String(a.name || "").localeCompare(String(b.name || ""));
    const climate = items
      .filter((x) => x.def.group === "climate")
      .sort((a, b) => {
        const ak = a.icon === "mdi:air-conditioner" ? 0 : 1;
        const bk = b.icon === "mdi:air-conditioner" ? 0 : 1;
        return ak - bk || byName(a, b);
      });
    const devicesList = items
      .filter((x) => x.def.group === "devices")
      .sort((a, b) => a.def.displayOrder - b.def.displayOrder || byName(a, b));
    const cameras = items.filter((x) => x.def.group === "cameras").sort(byName);

    return { items, climate, devices: devicesList, cameras };
  }

  _transportLabel(transport) {
    return transport === "matter" ? "Matter over Wi-Fi" : "Wi-Fi";
  }

  _toneFor(item, state) {
    const raw = String(state?.state ?? "").toLowerCase();
    if (!state || ["unavailable", "unknown", "none", ""].includes(raw)) return "muted";
    if (/(?:^|\b)(?:error|fault|failed|failure|jammed|stuck|blocked)(?:\b|$)/.test(raw)) {
      return "bad";
    }
    if (item.domain === "lock" && raw === "unlocked") return "warn";
    if (item.domain === "cover" && ["open", "opening"].includes(raw)) return "warn";
    return "good";
  }


  _hasFilters() {
    return (
      this._filters.status.size > 0 ||
      this._filters.transport.size > 0 ||
      this._filters.type.size > 0
    );
  }

  _matchesFilters(item) {
    const tone = this._toneFor(item, this._hass?.states?.[item.entity]);
    if (this._filters.status.size && !this._filters.status.has(tone)) return false;
    if (
      this._filters.transport.size &&
      !this._filters.transport.has(item.transport)
    ) {
      return false;
    }
    const typeKey = this._typeFor(item).key;
    if (this._filters.type.size && !this._filters.type.has(typeKey)) {
      return false;
    }
    return true;
  }

  _visibleItems() {
    return (this._items?.items || []).filter((item) => this._matchesFilters(item));
  }

  _counts(items = this._visibleItems()) {
    const states = this._hass?.states || {};
    let matter = 0;
    let attention = 0;
    for (const item of items) {
      if (item.transport === "matter") matter += 1;
      const tone = this._toneFor(item, states[item.entity]);
      if (["warn", "bad", "muted"].includes(tone)) attention += 1;
    }
    return {
      total: items.length,
      matter,
      wifi: items.length - matter,
      attention,
    };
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
    const { total, matter, wifi, attention } = this._counts(visibleItems);
    const totalLabel =
      visibleItems.length === allItems.length
        ? `<strong>${total}</strong> devices`
        : `<strong>${total}</strong> of ${allItems.length} devices`;
    this._statsEl.innerHTML = [
      `<span class="chip"><span class="dot good"></span>${totalLabel}</span>`,
      `<span class="chip"><span class="dot matter"></span><strong>${matter}</strong> Matter over Wi-Fi</span>`,
      `<span class="chip"><span class="dot wifi"></span><strong>${wifi}</strong> Wi-Fi</span>`,
      `<span class="chip"><span class="dot ${attention ? "warn" : "muted"}"></span><strong>${attention}</strong> need attention</span>`,
    ].join("");
  }

  _typeLegend(model) {
    const types = new Map();
    for (const item of model.items) {
      const def = this._typeFor(item);
      let entry = types.get(def.key);
      if (!entry) {
        entry = {
          key: def.key,
          label: def.singular || def.label,
          order: def.order,
          color: def.color,
          count: 0,
        };
        types.set(def.key, entry);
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

  _formatState(item, state) {
    if (!state) return "Unavailable";
    const raw = String(state.state ?? "unavailable");
    let label = "";
    try {
      if (typeof this._hass?.formatEntityState === "function") {
        label = this._hass.formatEntityState(state);
      }
    } catch (_err) {
      label = "";
    }
    if (!label) {
      label = raw.replace(/_/g, " ");
      if (label) label = label[0].toUpperCase() + label.slice(1);
    }
    if (
      item.domain === "climate" &&
      !["unavailable", "unknown", "none", ""].includes(raw.toLowerCase())
    ) {
      const current = state.attributes?.current_temperature;
      if (current !== null && current !== undefined && current !== "") {
        const unit =
          state.attributes?.temperature_unit ||
          this._hass?.config?.unit_system?.temperature ||
          "";
        const unitText = unit
          ? String(unit).includes("°")
            ? String(unit)
            : `°${unit}`
          : "";
        label = `${label} · ${current}${unitText ? ` ${unitText}` : ""}`;
      }
    }
    return String(label || "Unavailable");
  }

  _syncTile(tile, item) {
    if (!tile) return;
    const state = this._hass?.states?.[item.entity];
    const tone = this._toneFor(item, state);
    const stateText = this._formatState(item, state);
    tile.dataset.tone = tone;
    const stateEl = tile.querySelector(".state-text");
    if (stateEl) stateEl.textContent = stateText;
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
    const transport = document.createElement("span");
    transport.className = `transport-dot ${item.transport}`;
    transport.title = this._transportLabel(item.transport);
    transport.setAttribute("role", "img");
    transport.setAttribute("aria-label", this._transportLabel(item.transport));
    head.append(name, transport);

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
        [
          x.entityId,
          x.name,
          x.icon,
          x.color,
          x.transport,
          x.typeLabel,
          x.areaId,
        ].join("|")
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
    const floors = this._groupedItems(model.items);
    const title = this._config.title || "Non-Thread Devices";
    const subtitle =
      this._config.subtitle || "Smart-home devices connected outside the Thread mesh";
    const icon = this._config.icon || "mdi:wifi";
    const counts = this._counts(model.items);
    const statusCounts = this._statusCounts(model.items);
    root.innerHTML = `
      <style>
        :host { display: block; }
        .wrap {
          --nt-bg: var(--glass-base, var(--ha-card-background, var(--card-background-color, #1c1c1e)));
          --nt-fg: var(--primary-text-color, #e8e8e8);
          --nt-muted: var(--secondary-text-color, #9aa0a6);
          --nt-line: color-mix(in srgb, var(--nt-fg) 9%, transparent);
          --nt-primary: var(--primary-color, #03a9f4);
          --nt-good: var(--success-color, #43a047);
          --nt-warn: var(--amber-color, var(--warning-color, #fb8c00));
          --nt-bad: var(--error-color, #e53935);
          --nt-tile-w: clamp(200px, 13.4vw, 240px);
          display: flex;
          flex-direction: column;
          overflow: visible;
          background: transparent;
          -webkit-backdrop-filter: none;
          backdrop-filter: none;
          color: var(--nt-fg);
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
          border-bottom: 1px solid var(--nt-line);
        }
        .heading { display: flex; align-items: center; gap: 9px; min-width: 0; }
        .heading ha-icon {
          box-sizing: border-box;
          flex: none;
          width: 32px;
          height: 32px;
          padding: 7px;
          border-radius: 10px;
          color: var(--nt-primary);
          background: color-mix(in srgb, var(--nt-primary) 13%, transparent);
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
          color: var(--nt-muted);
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
          background: color-mix(in srgb, var(--nt-fg) 6%, transparent);
          color: var(--nt-muted);
          font-size: 11.5px;
          font-weight: 500;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .chip strong { color: var(--nt-fg); font-weight: 600; }
        .chip .dot, .legend .sw { width: 9px; height: 9px; border-radius: 50%; background: var(--nt-muted); flex: none; }
        .dot.good, .sw.good { background: var(--nt-good); }
        .dot.warn, .sw.warn { background: var(--nt-warn); }
        .dot.bad, .sw.bad { background: var(--nt-bad); }
        .dot.muted, .sw.muted { background: var(--nt-muted); }
        .dot.wifi, .sw.wifi { background: #2196f3; }
        .dot.matter, .sw.matter { background: #9c27b0; }
        .legend {
          display: flex;
          flex: 1 1 100%;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px 14px;
          color: var(--nt-muted);
          font-size: 11px;
        }
        .legend + .legend { padding-top: 1px; }
        .legend .item { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
        .legend .legend-label {
          color: var(--nt-muted);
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
          color: var(--nt-fg);
          background: color-mix(in srgb, var(--nt-fg) 7%, transparent);
        }
        .legend button.item:not(.type-pill)[aria-pressed="true"] {
          color: var(--nt-fg);
          background: color-mix(in srgb, var(--nt-primary) 16%, transparent);
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--nt-primary) 38%, transparent);
        }
        .legend .legend-reset {
          min-height: 22px;
          padding: 2px 8px;
          border: 0;
          border-radius: 999px;
          background: color-mix(in srgb, var(--nt-fg) 8%, transparent);
          color: var(--nt-fg);
          font: inherit;
          cursor: pointer;
        }
        .legend .legend-reset:hover { background: color-mix(in srgb, var(--nt-fg) 14%, transparent); }
        .legend .legend-reset[hidden] {
          display: inline-flex;
          visibility: hidden;
          pointer-events: none;
        }
        .type-pill {
          padding: 2px 8px;
          border-radius: 999px;
          gap: 5px;
          color: color-mix(in srgb, var(--tc) 72%, var(--nt-fg));
          background: color-mix(in srgb, var(--tc) 16%, transparent);
          border: 1px solid color-mix(in srgb, var(--tc) 38%, transparent);
        }
        .type-pill[aria-pressed="true"] {
          color: color-mix(in srgb, var(--tc) 88%, var(--nt-fg));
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
          border-bottom: 1px solid var(--nt-line);
          color: var(--nt-fg);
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
        .floor-head .floor-title ha-icon { --mdc-icon-size: 23px; color: var(--nt-primary); }
        .floor-head .floor-count {
          margin-left: auto;
          color: var(--nt-muted);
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
              var(--room-cols, 1) * var(--nt-tile-w) +
                (var(--room-cols, 1) - 1) * 10px + 22px
            )
          );
          min-width: 0;
          padding: 10px;
          border-radius: 16px;
          background: color-mix(in srgb, var(--nt-fg) 3.2%, transparent);
          border: 1px solid color-mix(in srgb, var(--nt-fg) 6%, transparent);
        }
        .area-head {
          display: flex;
          align-items: center;
          gap: 6px;
          margin: 0 0 8px 2px;
          color: var(--nt-muted);
          font-size: 11.5px;
          font-weight: 650;
          letter-spacing: 0.06em;
          line-height: 1.2;
          text-transform: uppercase;
        }
        .area-head ha-icon { --mdc-icon-size: 16px; color: var(--nt-primary); }
        .grid {
          display: grid;
          gap: 10px;
          grid-template-columns: repeat(
            auto-fill,
            minmax(min(100%, var(--nt-tile-w)), 1fr)
          );
        }
        .grid > * { min-width: 0; }
        .device-tile {
          --type-color: var(--nt-primary);
          position: relative;
          display: flex;
          align-items: center;
          gap: 12px;
          width: 100%;
          min-height: 82px;
          margin: 0;
          padding: 12px 14px;
          border-radius: 15px;
          border: 1px solid color-mix(in srgb, var(--nt-fg) 10%, transparent);
          background:
            linear-gradient(150deg, var(--glass-sheen, rgba(255, 255, 255, 0.09)), transparent 58%),
            color-mix(in srgb, var(--nt-bg) 76%, transparent);
          box-shadow:
            inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
            0 8px 20px -16px rgba(0, 0, 0, 0.55);
          color: var(--nt-fg);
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
          border-color: color-mix(in srgb, var(--nt-fg) 20%, transparent);
          transform: translateY(-1px);
          box-shadow:
            inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
            0 12px 24px -16px rgba(0, 0, 0, 0.55);
        }
        .device-tile:focus-visible { outline: 2px solid var(--nt-primary); outline-offset: 2px; }
        .device-tile[data-tone="warn"] {
          border-color: color-mix(in srgb, var(--nt-warn) 38%, transparent);
          background:
            linear-gradient(150deg, var(--glass-sheen, rgba(255, 255, 255, 0.08)), transparent 58%),
            color-mix(in srgb, var(--nt-warn) 10%, color-mix(in srgb, var(--nt-bg) 74%, transparent));
        }
        .device-tile[data-tone="bad"] {
          border-color: color-mix(in srgb, var(--nt-bad) 44%, transparent);
          background:
            linear-gradient(150deg, var(--glass-sheen, rgba(255, 255, 255, 0.08)), transparent 58%),
            color-mix(in srgb, var(--nt-bad) 12%, color-mix(in srgb, var(--nt-bg) 72%, transparent));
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
          color: color-mix(in srgb, var(--type-color) 72%, var(--nt-fg));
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
        .transport-dot {
          flex: none;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          box-shadow: 0 0 0 2px color-mix(in srgb, var(--nt-fg) 8%, transparent);
        }
        .transport-dot.wifi { background: #2196f3; }
        .transport-dot.matter { background: #9c27b0; }
        .tile-sub {
          display: flex;
          align-items: center;
          min-width: 0;
          color: color-mix(in srgb, var(--nt-fg) 78%, var(--nt-muted));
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
        .empty { color: var(--nt-muted); padding: 8px 0; }
        @media (max-width: 700px) {
          .wrap { --nt-tile-w: 150px; }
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
              minmax(min(100%, var(--nt-tile-w)), 1fr)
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
            <button type="button" class="item" data-filter-dim="status" data-filter-value="good" aria-pressed="${this._filters.status.has("good")}"><span class="sw good"></span>Normal<span class="count">${statusCounts.good}</span></button>
            <button type="button" class="item" data-filter-dim="status" data-filter-value="warn" aria-pressed="${this._filters.status.has("warn")}"><span class="sw warn"></span>Attention<span class="count">${statusCounts.warn}</span></button>
            <button type="button" class="item" data-filter-dim="status" data-filter-value="bad" aria-pressed="${this._filters.status.has("bad")}"><span class="sw bad"></span>Error<span class="count">${statusCounts.bad}</span></button>
            <button type="button" class="item" data-filter-dim="status" data-filter-value="muted" aria-pressed="${this._filters.status.has("muted")}"><span class="sw muted"></span>Unavailable<span class="count">${statusCounts.muted}</span></button>
            <button type="button" class="item" data-filter-dim="transport" data-filter-value="wifi" aria-pressed="${this._filters.transport.has("wifi")}"><span class="sw wifi"></span>Wi-Fi<span class="count">${counts.wifi}</span></button>
            <button type="button" class="item" data-filter-dim="transport" data-filter-value="matter" aria-pressed="${this._filters.transport.has("matter")}"><span class="sw matter"></span>Matter over Wi-Fi<span class="count">${counts.matter}</span></button>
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
                <span class="floor-count" data-total="${floorTotal}">${floorTotal} devices</span>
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
          }).join("") : `<div class="empty">No non-Thread smart devices found.</div>`}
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
      this._filters.transport.clear();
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
          visible === total ? `${total} devices` : `${visible} of ${total} devices`;
      }
    }
    const visibleItems = this._visibleItems();
    const empty = root.querySelector(".filter-empty");
    if (empty) {
      const show = this._hasFilters() && visibleItems.length === 0;
      empty.hidden = !show;
      empty.textContent = show ? "No devices match the selected filters." : "";
    }
    this._syncFilterButtons();
    this._updateHeader();
  }
}

if (!customElements.get("non-thread-devices-card")) {
  customElements.define("non-thread-devices-card", NonThreadDevicesCard);
}
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "non-thread-devices-card")) {
  window.customCards.push({
    type: "non-thread-devices-card",
    name: "Non-Thread Devices",
    description: "Auto-discovers non-Thread smart-home devices and groups them by floor, type, and protocol.",
  });
}
