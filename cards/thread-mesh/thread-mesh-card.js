/* Thread Mesh Lovelace card
 * OpenThread topology as a filterable room-grouped list. Shows role, signal
 * (best LQI), average link rating, and current battery for each Thread node.
 * Links to the OpenThread Border Router web UI when the sensor exposes it.
 */
import {
  displayDeviceName,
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

const ROLE_META = {
  leader: { label: "Leader", cls: "leader", icon: "mdi:crown-outline", order: 0 },
  router: { label: "Router", cls: "router", icon: "mdi:router-wireless", order: 1 },
  sleepy_end_device: { label: "Sleepy end device", cls: "sleepy", icon: "mdi:power-sleep", order: 2 },
  end_device: { label: "End device", cls: "end", icon: "mdi:devices", order: 3 },
  reed: { label: "Reed", cls: "end", icon: "mdi:devices", order: 4 },
  unassigned: { label: "Unassigned", cls: "other", icon: "mdi:help-circle-outline", order: 5 },
  unspecified: { label: "Unspecified", cls: "other", icon: "mdi:help-circle-outline", order: 6 },
  unknown: { label: "Unknown", cls: "other", icon: "mdi:help-circle-outline", order: 7 },
  offline: { label: "Offline", cls: "offline", icon: "mdi:lan-disconnect", order: 8 },
};

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);

const floorSortRank = (id, name, level) => {
  const floorId = String(id || "").toLowerCase();
  const floorName = String(name || "").toLowerCase();
  if (floorId === "downstairs" || floorName === "ground" || floorName.startsWith("ground ")) return 0;
  if (floorId === "upstairs" || floorName === "upper" || floorName.startsWith("upper ")) return 1;
  if (floorId === "thread_mesh_backbone") return 100;
  if (floorId === "other" || floorName === "other") return 90;
  const number = Number(level);
  return Number.isFinite(number) ? 10 + number : 95;
};

const signalTone = (lqi) => {
  if (lqi == null) return "muted";
  if (lqi >= 3) return "good";
  if (lqi >= 2) return "warn";
  return "bad";
};

const ratingTone = (rating) => {
  if (rating == null) return "muted";
  if (rating >= 2.5) return "good";
  if (rating >= 1.5) return "warn";
  return "bad";
};

const batteryTone = (value) => {
  if (value == null) return "muted";
  if (value >= 75) return "good";
  if (value >= 50) return "warn";
  return "bad";
};

const batteryIcon = (value) => {
  if (value == null) return "mdi:battery-unknown";
  if (value >= 95) return "mdi:battery";
  if (value >= 85) return "mdi:battery-90";
  if (value >= 75) return "mdi:battery-80";
  if (value >= 65) return "mdi:battery-70";
  if (value >= 55) return "mdi:battery-60";
  if (value >= 45) return "mdi:battery-50";
  if (value >= 35) return "mdi:battery-40";
  if (value >= 25) return "mdi:battery-30";
  if (value >= 15) return "mdi:battery-20";
  if (value >= 5) return "mdi:battery-10";
  return "mdi:battery-alert";
};

class ThreadMeshCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._model = null;
    this._signature = "";
    this._filters = { role: new Set() };
    this._built = false;
    this._raf = null;
    this._scanning = false;
    this._scanTimer = null;
    this._labels = getDisplayLabels();
    this._labelsOff = null;
  }

  setConfig(config) {
    this._config = config || {};
    if (this._built) this._refresh(true);
  }

  connectedCallback() {
    this._built = true;
    if (!this._labelsOff) {
      this._labelsOff = onDisplayLabels(() => {
        this._labels = getDisplayLabels();
        if (this._built) this._refresh(true);
      });
    }
    if (this._hass) this._refresh(true);
  }

  disconnectedCallback() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    clearTimeout(this._scanTimer);
    this._scanTimer = null;
    if (this._labelsOff) {
      this._labelsOff();
      this._labelsOff = null;
    }
  }

  getCardSize() {
    return 10;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) return;
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      this._refresh();
    });
  }

  _entityId() {
    return this._config.entity || "sensor.thread_mesh_topology";
  }

  _discoverNodes() {
    const hass = this._hass;
    if (!hass || !hass.states) {
      return {
        nodes: [],
        edges: [],
        network: null,
        board: null,
        leader: null,
        error: null,
        scanState: "missing",
        ageS: null,
      };
    }
    const stateObj = hass.states[this._entityId()];
    const attrs = stateObj?.attributes || {};
    const devices = hass.devices || {};
    const entities = hass.entities || {};
    const areas = hass.areas || {};
    const floors = hass.floors || {};

    const matterByNode = new Map();
    for (const dev of Object.values(devices)) {
      for (const ident of dev.identifiers || []) {
        const value = Array.isArray(ident) ? ident[1] : ident;
        if (typeof value !== "string") continue;
        const match = value.match(/^deviceid_[0-9A-Fa-f]+-([0-9A-Fa-f]{16})-MatterNodeDevice$/);
        if (match) matterByNode.set(parseInt(match[1], 16), dev);
      }
    }

    const entityByDevice = new Map();
    for (const [entityId, ent] of Object.entries(entities)) {
      const deviceId = ent?.device_id;
      if (!deviceId) continue;
      if (!entityByDevice.has(deviceId) || entityId.endsWith("_thread_routing_role")) {
        entityByDevice.set(deviceId, entityId);
      }
    }

    const batteryByDevice = new Map();
    for (const [entityId, ent] of Object.entries(entities)) {
      const deviceId = ent?.device_id;
      if (!deviceId || ent?.disabled_by || !entityId.startsWith("sensor.")) continue;
      const stateObjBattery = hass.states[entityId];
      const deviceClass =
        stateObjBattery?.attributes?.device_class ||
        ent.original_device_class ||
        ent.device_class;
      if (deviceClass !== "battery") continue;
      const numeric = Number(stateObjBattery?.state);
      const entry = {
        value: Number.isFinite(numeric) ? numeric : null,
        entityId,
      };
      const current = batteryByDevice.get(deviceId);
      if (!current || (current.value == null && entry.value != null)) {
        batteryByDevice.set(deviceId, entry);
      }
    }

    const network = attrs.network && typeof attrs.network === "object" ? attrs.network : null;
    const rawBoard = attrs.board && typeof attrs.board === "object" ? attrs.board : null;
    const board = rawBoard
      ? {
          name: typeof rawBoard.name === "string" ? rawBoard.name : null,
          url: typeof rawBoard.url === "string" ? rawBoard.url : null,
        }
      : null;
    const networkName = network?.name || "";
    const channel = network?.channel ?? "";
    const rawNodes = Array.isArray(attrs.nodes) ? attrs.nodes : [];

    const nodes = rawNodes.map((raw) => {
      const matterId =
        raw.matter_node_id != null && raw.matter_node_id !== ""
          ? Number(raw.matter_node_id)
          : null;
      const dev =
        matterId != null && Number.isFinite(matterId)
          ? matterByNode.get(matterId)
          : null;
      const role = ROLE_META[raw.role] ? raw.role : "unknown";
      const offline = !!raw.offline;
      let name;
      let areaId;
      let areaName;
      let floorId;
      let floorName;
      let floorLevel;
      let entityId;
      let battery = null;
      if (dev) {
        name = displayDeviceName(
          dev.id,
          dev.name_by_user || dev.name || raw.name || raw.id,
          true,
        );
        const entityRef = entityByDevice.get(dev.id);
        const registeredEntity = entityRef ? entities[entityRef] : null;
        const areaIdValue = dev.area_id || registeredEntity?.area_id || null;
        const area = areaIdValue ? areas[areaIdValue] : null;
        const floor = area?.floor_id ? floors[area.floor_id] : null;
        areaId = areaIdValue;
        areaName = area?.name || "Other";
        floorId = floor?.floor_id || area?.floor_id || "other";
        floorName = floor?.name || "Other";
        floorLevel = floor?.level ?? -999;
        entityId = entityRef || null;
        battery = batteryByDevice.get(dev.id) || null;
      } else {
        name = raw.name || `Thread node ${raw.rloc16 ?? raw.id}`;
        if (raw.border_router) {
          areaId = "thread_mesh_border_routers";
          areaName = "Border routers";
          floorId = "thread_mesh_backbone";
          floorName = "Thread backbone";
          floorLevel = -1000;
        } else {
          areaId = "thread_mesh_other";
          areaName = "Other Thread nodes";
          floorId = "other";
          floorName = "Other";
          floorLevel = -999;
        }
        entityId = null;
      }
      return {
        id: String(raw.id),
        name,
        rawName: raw.name || name,
        matterNodeId: matterId,
        isHaDevice: !!dev,
        borderRouter: !!raw.border_router,
        entityId,
        offline,
        role,
        roleMeta: ROLE_META[role] || ROLE_META.unknown,
        areaId,
        areaName,
        floorId,
        floorName,
        floorLevel,
        vendor: dev?.manufacturer || raw.vendor || null,
        model: dev?.model || raw.model || null,
        batteryValue: battery?.value ?? null,
        batteryEntity: battery?.entityId || null,
        signalLqi: null,
        linkCount: 0,
        linkRating: null,
      };
    });

    const edges = (Array.isArray(attrs.edges) ? attrs.edges : []).map((edge) => ({
      a: String(edge.a),
      b: String(edge.b),
      lq: Number.isFinite(Number(edge.lq))
        ? Math.max(0, Math.min(3, Number(edge.lq)))
        : 0,
      kind: edge.kind || "router",
      trel: !!edge.trel,
    }));

    const incident = new Map(nodes.map((node) => [node.id, []]));
    for (const edge of edges) {
      if (incident.has(edge.a)) incident.get(edge.a).push(edge.lq);
      if (incident.has(edge.b)) incident.get(edge.b).push(edge.lq);
    }
    for (const node of nodes) {
      const qualities = incident.get(node.id) || [];
      node.linkCount = qualities.length;
      node.signalLqi = qualities.length ? Math.max(...qualities) : null;
      node.linkRating = qualities.length
        ? qualities.reduce((sum, value) => sum + value, 0) / qualities.length
        : null;
    }

    return {
      nodes,
      edges,
      network: network ? { ...network, name: networkName, channel } : null,
      board,
      leader: attrs.leader != null ? String(attrs.leader) : null,
      error: attrs.error || null,
      scanState: stateObj ? String(stateObj.state) : "missing",
      ageS: attrs.age_s ?? null,
    };
  }

  _signatureFor(model) {
    return JSON.stringify({
      nodes: model.nodes.map((node) => [
        node.id,
        node.name,
        node.role,
        node.borderRouter,
        node.offline,
        node.areaId,
        node.areaName,
        node.floorId,
        node.floorName,
        node.floorLevel,
        node.entityId,
        node.batteryValue,
        node.batteryEntity,
        node.signalLqi,
        node.linkCount,
        node.linkRating == null ? null : node.linkRating.toFixed(3),
        node.vendor,
        node.model,
      ]),
      edges: model.edges.length,
      network: model.network?.name || "",
      channel: model.network?.channel ?? "",
      board: model.board ? [model.board.name, model.board.url] : null,
      partial: !!model.network?.partial,
      scanPartial: !!model.network?.scan_partial,
      leader: model.leader,
      error: model.error,
      scanState: model.scanState,
      entityCount: Object.keys(this._hass?.entities || {}).length,
    });
  }

  _refresh(force = false) {
    if (!this._built || !this._hass) return;
    const model = this._discoverNodes();
    const signature = this._signatureFor(model);
    if (!force && signature === this._signature && this._model) {
      this._model = model;
      this._updateHeader();
      return;
    }
    this._signature = signature;
    this._model = model;
    this._render();
  }

  _roleTags(node) {
    const tags = new Set();
    if (node.role === "leader") tags.add("leader");
    else if (node.role === "router") tags.add("router");
    else if (node.role === "sleepy_end_device") tags.add("sleepy");
    else if (node.role === "end_device" || node.role === "reed") tags.add("end");
    if (node.borderRouter) tags.add("border");
    if (node.offline) tags.add("offline");
    return tags;
  }

  _matchesFilter(node) {
    if (!this._filters.role.size) return true;
    const tags = this._roleTags(node);
    for (const selected of this._filters.role) {
      if (tags.has(selected)) return true;
    }
    return false;
  }

  _roleLabel(node) {
    return node.borderRouter ? "Border router" : node.roleMeta.label;
  }

  _roleTone(node) {
    if (node.offline) return "offline";
    if (node.borderRouter) return "router";
    return node.roleMeta.cls;
  }

  _grouped(nodes) {
    const floors = new Map();
    for (const node of nodes) {
      const floorKey = `${node.floorId}|${node.floorName}`;
      if (!floors.has(floorKey)) {
        floors.set(floorKey, {
          id: node.floorId,
          name: node.floorName,
          rank: floorSortRank(node.floorId, node.floorName, node.floorLevel),
          areas: new Map(),
        });
      }
      const floor = floors.get(floorKey);
      const areaKey = node.areaId || "__unassigned";
      if (!floor.areas.has(areaKey)) {
        floor.areas.set(areaKey, {
          id: node.areaId || "",
          name: node.areaName || "Unassigned",
          rank: ROOM_RANK.has(node.areaId) ? ROOM_RANK.get(node.areaId) : Number.MAX_SAFE_INTEGER,
          nodes: [],
        });
      }
      floor.areas.get(areaKey).nodes.push(node);
    }
    return [...floors.values()]
      .sort((a, b) => a.rank - b.rank || String(a.name).localeCompare(String(b.name)))
      .map((floor) => ({
        ...floor,
        areas: [...floor.areas.values()]
          .sort((a, b) => a.rank - b.rank || String(a.name).localeCompare(String(b.name)))
          .map((area) => ({
            ...area,
            nodes: [...area.nodes].sort(
              (a, b) =>
                a.roleMeta.order - b.roleMeta.order ||
                String(a.name || "").localeCompare(String(b.name || "")),
            ),
          })),
      }));
  }

  _render() {
    const model = this._model;
    if (!model) return;
    const grouped = this._grouped(model.nodes);
    const title = this._config.title || "Thread Mesh";
    const icon = this._config.icon || "mdi:lan";
    const scanning = this._scanning || model.scanState === "running";
    const boardUrl =
      model.board?.url && /^https?:\/\//i.test(model.board.url)
        ? model.board.url.replace(/\/+$/, "")
        : null;
    const boardHref = boardUrl ? `${boardUrl}/index.html` : null;
    const boardTitle = model.board?.name
      ? `Open border router UI (${model.board.name})`
      : "Open border router UI";

    let content = "";
    if (!model.nodes.length) {
      const message = model.error
        ? `Thread mesh sensor error: ${esc(model.error)}`
        : model.scanState === "running"
          ? "Scanning the live OpenThread mesh…"
          : model.network?.partial
            ? "Partial scan — the border router could not query every node. Press “Scan mesh” to retry."
            : "No topology data yet. Press “Scan mesh” to read the Thread mesh.";
      content = `<div class="empty">${message}</div>`;
    } else {
      content = grouped
        .map((floor) => {
          const floorTotal = floor.areas.reduce((sum, area) => sum + area.nodes.length, 0);
          return `
            <section class="floor" data-floor="${esc(floor.id || "unassigned")}">
              <div class="floor-head">
                <span class="floor-title"><ha-icon icon="${floorSortRank(floor.id, floor.name, 0) === 0 ? "mdi:home-floor-1" : floorSortRank(floor.id, floor.name, 0) === 1 ? "mdi:home-floor-2" : "mdi:layers-outline"}"></ha-icon><span>${esc(floor.name)}</span></span>
                <span class="floor-count" data-total="${floorTotal}">${floorTotal} node${floorTotal === 1 ? "" : "s"}</span>
              </div>
              <div class="rooms">
                ${floor.areas
                  .map(
                    (area) => `
                  <section class="area" data-area="${esc(area.id || "unassigned")}">
                    <div class="area-head"><ha-icon icon="${area.id ? "mdi:map-marker-outline" : "mdi:map-marker-question-outline"}"></ha-icon><span>${esc(area.name)}</span></div>
                    <div class="list">${area.nodes.map((node) => this._rowHtml(node)).join("")}</div>
                  </section>`,
                  )
                  .join("")}
              </div>
            </section>`;
        })
        .join("");
      content += `<div class="empty filter-empty" hidden>No Thread nodes match this role filter.</div>`;
    }

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        .wrap {
          --tm-bg: var(--glass-base, var(--ha-card-background, var(--card-background-color, #1c1c1e)));
          --tm-fg: var(--primary-text-color, #e8e8e8);
          --tm-muted: var(--secondary-text-color, #9aa0a6);
          --tm-line: color-mix(in srgb, var(--tm-fg) 9%, transparent);
          --tm-primary: var(--primary-color, #03a9f4);
          --tm-good: var(--success-color, #43a047);
          --tm-warn: var(--amber-color, var(--warning-color, #fb8c00));
          --tm-bad: var(--error-color, #e53935);
          display: flex;
          flex-direction: column;
          overflow: visible;
          background: transparent;
          color: var(--tm-fg);
          border: 0;
          border-radius: 0;
          box-shadow: none;
        }
        .topbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px 12px;
          padding: 12px 18px 10px;
          border-bottom: 1px solid var(--tm-line);
        }
        .heading { display: flex; align-items: center; gap: 9px; min-width: 0; }
        .heading ha-icon {
          box-sizing: border-box;
          flex: none;
          width: 32px;
          height: 32px;
          padding: 7px;
          border-radius: 10px;
          color: var(--tm-primary);
          background: color-mix(in srgb, var(--tm-primary) 13%, transparent);
          --mdc-icon-size: 18px;
        }
        h1 {
          margin: 0;
          font-size: 18px;
          font-weight: 600;
          line-height: 1.2;
          letter-spacing: -0.025em;
          white-space: nowrap;
        }
        .sub {
          font-size: 12px;
          color: var(--tm-muted);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .stats { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: 1 1 auto; }
        .chip {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 8px;
          border-radius: 999px;
          background: color-mix(in srgb, var(--tm-fg) 6%, transparent);
          color: var(--tm-muted);
          font-size: 10.5px;
          font-weight: 500;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .chip strong { color: var(--tm-fg); font-weight: 600; }
        .chip .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--tm-muted); }
        .chip.good .dot, .sw.good { background: var(--tm-good); }
        .chip.warn .dot, .sw.warn { background: var(--tm-warn); }
        .chip.bad .dot, .sw.bad { background: var(--tm-bad); }
        .chip.primary .dot, .sw.primary, .sw.router { background: var(--tm-primary); }
        .sw.leader { background: var(--tm-good); }
        .sw.sleepy { background: var(--tm-warn); }
        .sw.end { background: #00acc1; }
        .sw.offline { background: var(--tm-bad); }
        .sw.border { background: transparent; border: 1.5px dashed var(--tm-primary); }
        .legend {
          display: flex;
          flex: 1 1 100%;
          flex-wrap: wrap;
          align-items: center;
          gap: 5px 10px;
          color: var(--tm-muted);
          font-size: 10.5px;
        }
        .legend .item { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
        .legend .sw { width: 9px; height: 9px; border-radius: 50%; flex: none; background: var(--tm-muted); }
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
          color: var(--tm-fg);
          background: color-mix(in srgb, var(--tm-fg) 7%, transparent);
        }
        .legend button.item[aria-pressed="true"] {
          color: var(--tm-fg);
          background: color-mix(in srgb, var(--tm-primary) 16%, transparent);
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tm-primary) 38%, transparent);
        }
        .legend .legend-reset {
          min-height: 22px;
          padding: 2px 8px;
          border: 0;
          border-radius: 999px;
          background: color-mix(in srgb, var(--tm-fg) 8%, transparent);
          color: var(--tm-fg);
          font: inherit;
          cursor: pointer;
        }
        .legend .legend-reset:hover { background: color-mix(in srgb, var(--tm-fg) 14%, transparent); }
        .legend .legend-reset[hidden] {
          display: inline-flex;
          visibility: hidden;
          pointer-events: none;
        }
        .actions {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-left: auto;
        }
        .scan, .otbr {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          min-height: 26px;
          padding: 4px 9px;
          border: 0;
          border-radius: 999px;
          color: var(--tm-fg);
          font: inherit;
          font-size: 11px;
          font-weight: 550;
          line-height: 1.2;
          text-decoration: none;
          white-space: nowrap;
        }
        .scan {
          background: color-mix(in srgb, var(--tm-fg) 7%, transparent);
          cursor: pointer;
        }
        .scan:hover { background: color-mix(in srgb, var(--tm-fg) 13%, transparent); }
        .scan:disabled { opacity: 0.55; cursor: wait; }
        .otbr {
          color: var(--tm-primary);
          background: color-mix(in srgb, var(--tm-primary) 12%, transparent);
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tm-primary) 30%, transparent);
        }
        .otbr:hover { background: color-mix(in srgb, var(--tm-primary) 19%, transparent); }
        .otbr ha-icon { --mdc-icon-size: 14px; }
        .otbr:focus-visible { outline: 2px solid var(--tm-primary); outline-offset: 2px; }
        .content { padding: 12px 16px 16px; }
        .floor + .floor { margin-top: 12px; }
        .floor-head {
          display: flex;
          align-items: center;
          gap: 7px;
          margin: 0 0 6px;
          padding-bottom: 6px;
          border-bottom: 1px solid var(--tm-line);
          color: var(--tm-fg);
          font-size: 16px;
          font-weight: 650;
          line-height: 1.25;
          letter-spacing: -0.02em;
        }
        .floor-head .floor-title { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
        .floor-head .floor-title ha-icon { --mdc-icon-size: 20px; color: var(--tm-primary); }
        .floor-head .floor-count {
          margin-left: auto;
          color: var(--tm-muted);
          font-size: 11.5px;
          font-weight: 500;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .rooms {
          display: block;
          column-width: 280px;
          column-gap: 8px;
        }
        .area {
          width: 100%;
          min-width: 0;
          break-inside: avoid;
          margin-bottom: 8px;
          padding: 7px;
          border-radius: 13px;
          background: color-mix(in srgb, var(--tm-fg) 3.2%, transparent);
          border: 1px solid color-mix(in srgb, var(--tm-fg) 6%, transparent);
        }
        .area-head {
          display: flex;
          align-items: center;
          gap: 5px;
          margin: 0 0 5px 2px;
          color: var(--tm-muted);
          font-size: 10px;
          font-weight: 650;
          letter-spacing: 0.06em;
          line-height: 1.2;
          text-transform: uppercase;
        }
        .area-head ha-icon { --mdc-icon-size: 14px; color: var(--tm-primary); }
        .list { display: flex; flex-direction: column; gap: 5px; }
        .node-row {
          --row-tone: var(--tm-primary);
          box-sizing: border-box;
          position: relative;
          display: flex;
          align-items: center;
          gap: 7px;
          width: 100%;
          min-height: 0;
          margin: 0;
          padding: 6px 8px;
          border-radius: 11px;
          border: 1px solid color-mix(in srgb, var(--tm-fg) 10%, transparent);
          background:
            linear-gradient(150deg, var(--glass-sheen, rgba(255, 255, 255, 0.09)), transparent 58%),
            color-mix(in srgb, var(--tm-bg) 76%, transparent);
          box-shadow:
            inset 0 1px 0 var(--glass-rim, rgba(255, 255, 255, 0.18)),
            0 8px 20px -16px rgba(0, 0, 0, 0.55);
          color: var(--tm-fg);
          font: inherit;
          text-align: left;
          cursor: pointer;
          appearance: none;
          transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.12s ease;
        }
        .node-row:hover {
          border-color: color-mix(in srgb, var(--tm-fg) 20%, transparent);
          transform: translateY(-1px);
        }
        .node-row:focus-visible { outline: 2px solid var(--tm-primary); outline-offset: 2px; }
        .node-row[data-tone="offline"] {
          border-color: color-mix(in srgb, var(--tm-bad) 35%, transparent);
          background:
            linear-gradient(150deg, var(--glass-sheen, rgba(255, 255, 255, 0.08)), transparent 58%),
            color-mix(in srgb, var(--tm-bad) 9%, color-mix(in srgb, var(--tm-bg) 74%, transparent));
        }
        .node-row[data-tone="offline"] .node-name { color: var(--tm-muted); }
        .node-row[data-clickable="false"] { cursor: default; }
        .node-row[hidden], .area[hidden], .floor[hidden], .filter-empty[hidden] { display: none; }
        .tile-icon {
          flex: none;
          width: 28px;
          height: 28px;
          display: grid;
          place-items: center;
          border-radius: 9px;
          color: color-mix(in srgb, var(--row-tone) 72%, var(--tm-fg));
          background: color-mix(in srgb, var(--row-tone) 16%, transparent);
          border: 1px solid color-mix(in srgb, var(--row-tone) 26%, transparent);
          --mdc-icon-size: 15px;
        }
        .node-row[data-tone="leader"] { --row-tone: var(--tm-good); }
        .node-row[data-tone="router"] { --row-tone: var(--tm-primary); }
        .node-row[data-tone="sleepy"] { --row-tone: var(--tm-warn); }
        .node-row[data-tone="end"] { --row-tone: #00acc1; }
        .node-row[data-tone="offline"] { --row-tone: var(--tm-bad); }
        .node-row[data-tone="other"] { --row-tone: var(--tm-muted); }
        .node-main { flex: 1 1 90px; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
        .node-name {
          min-width: 0;
          overflow: hidden;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          white-space: normal;
          font-size: 12px;
          font-weight: 600;
          line-height: 1.18;
          letter-spacing: -0.01em;
        }
        .node-role {
          flex: none;
          padding: 1px 5px;
          border-radius: 999px;
          color: color-mix(in srgb, var(--row-tone) 78%, var(--tm-fg));
          background: color-mix(in srgb, var(--row-tone) 14%, transparent);
          font-size: 9px;
          font-weight: 600;
          line-height: 1.2;
          white-space: nowrap;
        }
        .metrics { display: flex; align-items: center; justify-content: flex-end; flex-wrap: nowrap; gap: 4px 6px; flex: 0 1 auto; }
        .metric { display: inline-flex; align-items: center; gap: 3px; min-width: 0; }
        .metric-label {
          position: absolute;
          width: 1px;
          height: 1px;
          overflow: hidden;
          clip: rect(0 0 0 0);
          white-space: nowrap;
        }
        .metric-value {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          color: var(--tm-fg);
          font-size: 10px;
          font-weight: 560;
          line-height: 1.15;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .metric-value small { color: var(--tm-muted); font-size: 9px; font-weight: 500; }
        .metric-value[data-tone="good"] { color: color-mix(in srgb, var(--tm-good) 80%, var(--tm-fg)); }
        .metric-value[data-tone="warn"] { color: color-mix(in srgb, var(--tm-warn) 82%, var(--tm-fg)); }
        .metric-value[data-tone="bad"] { color: color-mix(in srgb, var(--tm-bad) 82%, var(--tm-fg)); }
        .metric-value[data-tone="muted"] { color: var(--tm-muted); }
        .metric-value ha-icon { --mdc-icon-size: 12px; }
        .signal-bars { display: inline-flex; align-items: flex-end; gap: 1.5px; height: 9px; }
        .signal-bars i { display: block; width: 2.5px; border-radius: 1px; background: color-mix(in srgb, var(--tm-fg) 18%, transparent); }
        .signal-bars i:nth-child(1) { height: 4px; }
        .signal-bars i:nth-child(2) { height: 6px; }
        .signal-bars i:nth-child(3) { height: 9px; }
        .signal-bars[data-level="1"] i:nth-child(-n + 1),
        .signal-bars[data-level="2"] i:nth-child(-n + 2),
        .signal-bars[data-level="3"] i:nth-child(-n + 3) { background: var(--sig-color, var(--tm-primary)); }
        .signal-bars[data-tone="good"] { --sig-color: var(--tm-good); }
        .signal-bars[data-tone="warn"] { --sig-color: var(--tm-warn); }
        .signal-bars[data-tone="bad"] { --sig-color: var(--tm-bad); }
        .signal-bars[data-tone="muted"] { --sig-color: var(--tm-muted); }
        .empty { color: var(--tm-muted); padding: 8px 0; }
        .filter-empty { padding: 12px 0 0; }
        @media (max-width: 700px) {
          .topbar { padding: 10px 12px 8px; gap: 6px 8px; }
          .heading h1 { font-size: 17px; }
          .sub { display: none; }
          .content { padding: 10px 12px 14px; }
          .floor + .floor { margin-top: 12px; }
          .floor-head { font-size: 16px; margin-bottom: 7px; padding-bottom: 6px; }
          .rooms { column-width: 100%; column-gap: 8px; }
          .area { padding: 7px; border-radius: 13px; }
          .node-row { gap: 7px; padding: 6px 8px; border-radius: 11px; min-height: 44px; }
          .tile-icon { width: 28px; height: 28px; border-radius: 8px; --mdc-icon-size: 15px; }
          .node-name { font-size: 12px; }
          .metrics { gap: 3px 6px; }
          .metric-label { display: none; }
        }
      </style>
      <div class="wrap">
        <div class="topbar">
          <div class="heading">
            <ha-icon icon="${esc(icon)}"></ha-icon>
            <div style="min-width:0">
              <h1>${esc(title)}</h1>
              <div class="sub"></div>
            </div>
          </div>
          <div class="stats"></div>
          <div class="actions">
            ${boardHref ? `<a class="otbr" href="${esc(boardHref)}" target="_blank" rel="noopener noreferrer" title="${esc(boardTitle)}" aria-label="${esc(boardTitle)}"><ha-icon icon="mdi:router-wireless"></ha-icon><span>Border Router</span></a>` : ""}
            <button type="button" class="scan"${scanning ? " disabled" : ""}>${scanning ? "Scanning…" : "Scan mesh"}</button>
          </div>
          <div class="legend"></div>
        </div>
        <div class="content">
          ${content}
        </div>
      </div>
    `;

    this._subEl = this.shadowRoot.querySelector(".sub");
    this._statsEl = this.shadowRoot.querySelector(".stats");
    this._legendEl = this.shadowRoot.querySelector(".legend");
    this.shadowRoot.querySelector(".wrap").addEventListener("click", (event) => this._handleClick(event));
    this._updateHeader();
    this._syncFilterButtons();
    this._applyFilters();
  }

  _rowHtml(node) {
    const roleLabel = this._roleLabel(node);
    const tone = this._roleTone(node);
    const signal = node.signalLqi;
    const signalLabel = signal == null ? "—" : `${signal}/3`;
    const sigTone = signalTone(signal);
    const rating = node.linkRating;
    const ratingLabel = rating == null ? "—" : rating.toFixed(1);
    const ratingT = ratingTone(rating);
    const battery = node.batteryValue;
    const batteryLabel = battery == null ? "—" : `${Math.round(battery)}%`;
    const batteryT = batteryTone(battery);
    const hardware = [node.vendor, node.model].filter(Boolean).join(" ");
    const titleBits = [`${node.name}`, roleLabel];
    if (hardware) titleBits.push(hardware);
    if (node.matterNodeId != null) titleBits.push(`Matter node ${node.matterNodeId}`);
    const linkText =
      rating == null
        ? "No links"
        : `Average LQI across ${node.linkCount} link${node.linkCount === 1 ? "" : "s"}: ${rating.toFixed(2)}`;
    const clickable = !!node.entityId;
    return `
      <button type="button" class="node-row" data-node-id="${esc(node.id)}" data-tone="${esc(tone)}" data-entity="${esc(node.entityId || "")}" data-clickable="${clickable}" title="${esc(titleBits.join(" · "))}">
        <span class="tile-icon"><ha-icon icon="${esc(node.borderRouter ? "mdi:router-network" : node.roleMeta.icon)}"></ha-icon></span>
        <span class="node-main">
          <span class="node-name">${esc(node.name)}</span>
          <span class="node-role">${esc(roleLabel)}</span>
        </span>
        <span class="metrics">
          <span class="metric" title="${esc(signal == null ? "No link quality reported" : `Best link quality LQI ${signal}/3`)}">
            <span class="metric-label">Signal</span>
            <span class="metric-value" data-tone="${sigTone}">
              <span class="signal-bars" data-level="${signal ?? 0}" data-tone="${sigTone}"><i></i><i></i><i></i></span>
              ${esc(signalLabel)}
            </span>
          </span>
          <span class="metric" title="${esc(linkText)}">
            <span class="metric-label">Link</span>
            <span class="metric-value" data-tone="${ratingT}"><ha-icon icon="mdi:link-variant"></ha-icon>${esc(ratingLabel)}</span>
          </span>
          <span class="metric" title="${esc(node.batteryEntity ? `Battery sensor ${node.batteryEntity}` : "No battery entity")}">
            <span class="metric-label">Battery</span>
            <span class="metric-value" data-tone="${batteryT}"><ha-icon icon="${batteryIcon(battery)}"></ha-icon>${esc(batteryLabel)}</span>
          </span>
        </span>
      </button>`;
  }

  _roleCounts() {
    const nodes = this._model?.nodes || [];
    return {
      leader: nodes.filter((node) => this._roleTags(node).has("leader")).length,
      router: nodes.filter((node) => this._roleTags(node).has("router")).length,
      border: nodes.filter((node) => this._roleTags(node).has("border")).length,
      sleepy: nodes.filter((node) => this._roleTags(node).has("sleepy")).length,
      end: nodes.filter((node) => this._roleTags(node).has("end")).length,
      offline: nodes.filter((node) => this._roleTags(node).has("offline")).length,
    };
  }

  _updateHeader() {
    const model = this._model;
    if (!model || !this._subEl || !this._statsEl || !this._legendEl) return;
    const nodes = model.nodes;
    const allTotal = nodes.length;
    const total = nodes.filter((node) => this._matchesFilter(node)).length;
    const online = nodes.filter((node) => !node.offline).length;
    const leaderNode = nodes.find((node) => node.id === model.leader) || nodes.find((node) => node.role === "leader");
    const networkName = model.network?.name || "";
    const channel = model.network?.channel ?? "";
    const age = model.ageS != null && Number.isFinite(Number(model.ageS)) ? `scan ${model.ageS}s ago` : "";
    const scanning = this._scanning || model.scanState === "running";
    const partial = !scanning && (!!model.network?.partial || !!model.network?.scan_partial);
    const subParts = [
      networkName ? `Network ${networkName}` : "Thread network",
      channel !== "" ? `Channel ${channel}` : "",
      leaderNode ? `Leader: ${leaderNode.name}` : "",
      scanning ? "Scanning…" : age,
    ].filter(Boolean);
    this._subEl.textContent = subParts.join(" · ");

    const roleCounts = this._roleCounts();
    const routers = roleCounts.router;
    const borderRouters = roleCounts.border;
    const sleepy = roleCounts.sleepy;
    const end = roleCounts.end;
    const offline = roleCounts.offline;
    const partialLive = partial && !model.network?.scan_partial && offline === 0;
    const partialNotice = partial && (partialLive || !!model.network?.scan_partial);
    const filtered = this._filters.role.size > 0;
    const chip = (tone, dot, label) =>
      `<span class="chip ${tone}">${dot ? `<span class="dot"></span>` : ""}${label}</span>`;
    const chips = [
      partialLive
        ? chip("warn", true, `<strong>${online}</strong> live node${online === 1 ? "" : "s"}`)
        : chip(online === allTotal ? "good" : "bad", true, `<strong>${online}/${allTotal}</strong> online`),
      partialNotice ? chip("warn", true, model.network?.scan_partial ? "Partial scan ignored" : "Partial scan") : "",
      leaderNode ? chip("good", true, `<strong>1</strong> leader`) : "",
      chip("primary", true, `<strong>${routers}</strong> router${routers === 1 ? "" : "s"}`),
      borderRouters ? chip("primary", true, `<strong>${borderRouters}</strong> border router${borderRouters === 1 ? "" : "s"}`) : "",
      sleepy ? chip("warn", true, `<strong>${sleepy}</strong> sleepy`) : "",
      end ? chip("good", true, `<strong>${end}</strong> end device${end === 1 ? "" : "s"}`) : "",
      offline ? chip("bad", true, `<strong>${offline}</strong> offline`) : "",
      filtered ? chip("primary", false, `<strong>${total}</strong> of ${allTotal} nodes`) : "",
    ].filter(Boolean);
    this._statsEl.innerHTML = chips.join("");

    const pressed = (value) => this._filters.role.has(value);
    const roleButton = (value, swClass, label) => {
      const count = roleCounts[value] || 0;
      return `<button type="button" class="item" data-filter-role="${value}" aria-pressed="${pressed(value)}"><span class="sw ${swClass}"></span>${label}<span class="count">${count}</span></button>`;
    };
    this._legendEl.innerHTML = [
      roleButton("leader", "leader", "Leader"),
      roleButton("router", "router", "Router"),
      roleButton("border", "border", "Border router"),
      roleButton("sleepy", "sleepy", "Sleepy end device"),
      roleButton("end", "end", "End device"),
      roleButton("offline", "offline", "Offline"),
      `<button type="button" class="legend-reset"${filtered ? "" : " hidden"}>Show all</button>`,
    ].join("");
  }

  _syncFilterButtons() {
    if (!this._legendEl) return;
    for (const button of this._legendEl.querySelectorAll("[data-filter-role]")) {
      const value = button.getAttribute("data-filter-role");
      button.setAttribute("aria-pressed", String(this._filters.role.has(value)));
    }
    const reset = this._legendEl.querySelector(".legend-reset");
    if (reset) reset.hidden = !this._filters.role.size;
  }

  _applyFilters() {
    if (!this._model) return;
    const visible = new Set(
      this._model.nodes.filter((node) => this._matchesFilter(node)).map((node) => node.id),
    );
    const root = this.shadowRoot;
    let anyVisible = false;
    for (const row of root.querySelectorAll(".node-row")) {
      const show = visible.has(row.getAttribute("data-node-id"));
      row.hidden = !show;
      if (show) anyVisible = true;
    }
    for (const area of root.querySelectorAll(".area")) {
      const rows = [...area.querySelectorAll(".node-row")];
      const areaVisible = rows.some((row) => !row.hidden);
      area.hidden = !areaVisible;
    }
    for (const floor of root.querySelectorAll(".floor")) {
      const rows = [...floor.querySelectorAll(".node-row")];
      const floorVisible = rows.some((row) => !row.hidden);
      floor.hidden = !floorVisible;
      const count = floor.querySelector(".floor-count");
      if (count) {
        const total = Number(count.getAttribute("data-total") || rows.length);
        const shown = rows.filter((row) => !row.hidden).length;
        count.textContent = this._filters.role.size
          ? `${shown} of ${total} node${total === 1 ? "" : "s"}`
          : `${total} node${total === 1 ? "" : "s"}`;
      }
    }
    const empty = root.querySelector(".filter-empty");
    if (empty) empty.hidden = anyVisible || !this._filters.role.size;
  }

  _handleClick(event) {
    const reset = event.target.closest?.(".legend-reset");
    if (reset) {
      this._filters.role.clear();
      this._syncFilterButtons();
      this._updateHeader();
      this._applyFilters();
      return;
    }
    const filter = event.target.closest?.("[data-filter-role]");
    if (filter) {
      const value = filter.getAttribute("data-filter-role");
      if (this._filters.role.has(value)) this._filters.role.delete(value);
      else this._filters.role.add(value);
      this._syncFilterButtons();
      this._updateHeader();
      this._applyFilters();
      return;
    }
    const scan = event.target.closest?.(".scan");
    if (scan) {
      this._runScan();
      return;
    }
    const row = event.target.closest?.(".node-row");
    if (row && row.getAttribute("data-clickable") === "true") {
      const entityId = row.getAttribute("data-entity");
      if (entityId) {
        this.dispatchEvent(
          new CustomEvent("hass-more-info", {
            bubbles: true,
            composed: true,
            detail: { entityId },
          }),
        );
      }
    }
  }

  async _runScan() {
    if (this._scanning || !this._hass?.callService) return;
    this._scanning = true;
    this._updateHeader();
    const scanButton = this.shadowRoot.querySelector(".scan");
    if (scanButton) {
      scanButton.disabled = true;
      scanButton.textContent = "Scanning…";
    }
    try {
      await this._hass.callService("shell_command", "thread_mesh_scan", {});
    } catch (err) {
      // The topology sensor exposes scan errors; keep the list usable.
    } finally {
      clearTimeout(this._scanTimer);
      this._scanTimer = setTimeout(() => {
        this._scanning = false;
        this._scanTimer = null;
        this._refresh(true);
      }, 5000);
    }
  }
}

if (!customElements.get("thread-mesh-card")) {
  customElements.define("thread-mesh-card", ThreadMeshCard);
}
