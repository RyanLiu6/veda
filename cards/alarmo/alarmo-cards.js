/* Alarmo control/configuration and e-paper display cards.
 *
 * alarmo-manager-card:
 *   Responsive Alarmo control and configuration surface for the Alarm
 *   dashboard. Reads/writes Alarmo's websocket + REST APIs directly so it
 *   stays in sync with the integration.
 *
 * alarm-eink-card:
 *   High-contrast, monochrome alarm status panel sized for the Seeed
 *   reTerminal E1001 (7.5" 800x480 e-paper display).
 */
(() => {
  const MANAGER_TAG = "alarmo-manager-card";
  const EINK_TAG = "alarm-eink-card";
  const DEFAULT_ENTITY = "alarm_control_panel.home";

  const ALARM_STATES = {
    disarmed: {
      label: "Disarmed",
      description: "Ready to arm when you are",
      icon: "mdi:shield-off-outline",
      tone: "neutral",
      short: "DISARMED",
    },
    armed_home: {
      label: "Armed Home",
      description: "Home perimeter is active",
      icon: "mdi:shield-home",
      tone: "good",
      short: "ARMED HOME",
    },
    armed_away: {
      label: "Armed Away",
      description: "Away perimeter is active",
      icon: "mdi:shield-lock",
      tone: "orange",
      short: "ARMED AWAY",
    },
    armed_night: {
      label: "Armed Night",
      description: "Night perimeter is active",
      icon: "mdi:shield-moon",
      tone: "indigo",
      short: "ARMED NIGHT",
    },
    armed_vacation: {
      label: "Armed Vacation",
      description: "Vacation perimeter is active",
      icon: "mdi:shield-airplane",
      tone: "cyan",
      short: "ARMED VACATION",
    },
    armed_custom_bypass: {
      label: "Armed Custom",
      description: "Custom perimeter is active",
      icon: "mdi:shield-star",
      tone: "yellow",
      short: "ARMED CUSTOM",
    },
    arming: {
      label: "Arming",
      description: "Exit delay in progress",
      icon: "mdi:shield-sync",
      tone: "warn",
      short: "ARMING",
    },
    pending: {
      label: "Pending",
      description: "Entry delay in progress",
      icon: "mdi:shield-sync",
      tone: "warn",
      short: "PENDING",
    },
    triggered: {
      label: "Triggered",
      description: "Alarm is sounding",
      icon: "mdi:shield-alert",
      tone: "bad",
      short: "TRIGGERED",
    },
    unavailable: {
      label: "Unavailable",
      description: "Alarm panel is offline",
      icon: "mdi:shield-off-outline",
      tone: "bad",
      short: "OFFLINE",
    },
    unknown: {
      label: "Unavailable",
      description: "Alarm panel is offline",
      icon: "mdi:shield-off-outline",
      tone: "bad",
      short: "OFFLINE",
    },
  };

  const MODE_DEFS = {
    armed_night: {
      key: "armed_night",
      serviceMode: "night",
      label: "Night",
      icon: "mdi:shield-moon",
      description: "Bedtime perimeter; usually entry-delay free.",
      defaults: { exit_time: 10, entry_time: 0, trigger_time: 60 },
    },
    armed_vacation: {
      key: "armed_vacation",
      serviceMode: "vacation",
      label: "Vacation",
      icon: "mdi:shield-airplane",
      description: "Long absence with longer exit/entry delays.",
      defaults: { exit_time: 60, entry_time: 30, trigger_time: 1800 },
    },
  };
  const MODE_ORDER = ["armed_night", "armed_vacation"];

  const SENSOR_TYPES = {
    door: { label: "Door", icon: "mdi:door-closed" },
    window: { label: "Window", icon: "mdi:window-closed-variant" },
    motion: { label: "Motion", icon: "mdi:motion-sensor" },
    tamper: { label: "Tamper", icon: "mdi:shield-alert-outline" },
    environmental: { label: "Environmental", icon: "mdi:water-alert" },
    other: { label: "Other", icon: "mdi:toggle-switch-outline" },
  };
  const SENSOR_TYPE_KEYS = Object.keys(SENSOR_TYPES);

  const ESC_MAP = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ESC_MAP[char]);

  const isAvailable = (state) =>
    !!state && state.state !== "unavailable" && state.state !== "unknown";

  const intOrNull = (value) => {
    const raw = String(value ?? "").trim();
    if (raw === "") return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n);
  };

  const formatClock = (date, timeZone) => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: timeZone || undefined,
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
    } catch (_err) {
      return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
  };

  const formatDate = (date, timeZone) => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: timeZone || undefined,
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(date);
    } catch (_err) {
      return date.toLocaleDateString();
    }
  };

  const formatTime = (value, timeZone) => {
    if (!value) return "Unknown";
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return String(value);
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: timeZone || undefined,
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
    } catch (_err) {
      return date.toLocaleString();
    }
  };

  const entityName = (hass, entityId) => {
    const state = hass?.states?.[entityId];
    return (
      state?.attributes?.friendly_name ||
      hass?.entities?.[entityId]?.name ||
      entityId
    );
  };

  const normalizedModes = (area) => {
    const modes = area?.modes || {};
    const entries = [];
    for (const key of MODE_ORDER) {
      const def = MODE_DEFS[key];
      const current = modes[key] || {};
      const merged = {
        enabled: !!current.enabled,
        exit_time:
          current.exit_time === undefined
            ? def.defaults.exit_time
            : current.exit_time,
        entry_time:
          current.entry_time === undefined
            ? def.defaults.entry_time
            : current.entry_time,
        trigger_time:
          current.trigger_time === undefined
            ? def.defaults.trigger_time
            : current.trigger_time,
      };
      entries.push({ ...def, ...merged, key });
    }
    return entries;
  };

  const MODES_STYLES = `
    .panel {
      border: 1px solid var(--a-line);
      border-radius: 18px;
      background: color-mix(in srgb, var(--a-surface) 72%, transparent);
      padding: 16px;
      min-width: 0;
    }
    .panel h2, .panel h3 {
      margin: 0;
      font-size: 14px;
      line-height: 1.2;
      font-weight: 650;
      letter-spacing: -0.01em;
      color: var(--a-text);
    }
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 12px;
    }
    .section-sub {
      color: var(--a-muted);
      font-size: 12px;
      line-height: 1.35;
      margin-top: 4px;
    }
    .link-button {
      appearance: none;
      border: 0;
      background: transparent;
      color: var(--a-blue);
      font: inherit;
      font-size: 12px;
      font-weight: 650;
      padding: 6px 0;
      cursor: pointer;
    }
    .link-button:hover { text-decoration: underline; }
    .action {
      appearance: none;
      border: 1px solid var(--a-line);
      min-height: 44px;
      padding: 0 14px;
      border-radius: 14px;
      background: var(--a-surface);
      color: var(--a-text);
      font: inherit;
      font-size: 13px;
      font-weight: 650;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      cursor: pointer;
      transition: transform 140ms ease, background-color 140ms ease, opacity 140ms ease;
    }
    .action ha-icon { --mdc-icon-size: 18px; }
    .action:hover { background: var(--a-surface-strong); }
    .action:active { transform: scale(0.985); }
    .action:disabled { opacity: 0.45; cursor: default; transform: none; }
    .action.primary { background: var(--a-blue); border-color: transparent; color: #fff; }
    .action.primary:hover { background: color-mix(in srgb, var(--a-blue) 88%, #000); }
    .action.danger {
      background: color-mix(in srgb, var(--a-red) 13%, transparent);
      border-color: color-mix(in srgb, var(--a-red) 22%, transparent);
      color: var(--a-red);
    }
    .action.danger:hover { background: color-mix(in srgb, var(--a-red) 20%, transparent); }
    .action.warn {
      background: color-mix(in srgb, var(--a-amber) 15%, transparent);
      border-color: color-mix(in srgb, var(--a-amber) 24%, transparent);
      color: var(--a-amber);
    }
    .action.small { min-height: 34px; padding: 0 11px; border-radius: 999px; font-size: 12px; }
    .switch {
      position: relative;
      display: inline-flex;
      flex: none;
      width: 42px;
      height: 25px;
      cursor: pointer;
    }
    .switch input {
      position: absolute;
      inset: 0;
      opacity: 0;
      margin: 0;
      cursor: pointer;
      z-index: 2;
    }
    .switch-track {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      background: color-mix(in srgb, var(--a-text) 14%, transparent);
      border: 1px solid var(--a-line);
      transition: background-color 140ms ease;
    }
    .switch-track::after {
      content: "";
      position: absolute;
      top: 2px;
      left: 2px;
      width: 19px;
      height: 19px;
      border-radius: 50%;
      background: var(--a-text);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
      transition: transform 140ms ease;
    }
    .switch input:checked + .switch-track { background: var(--a-blue); border-color: transparent; }
    .switch input:checked + .switch-track::after { transform: translateX(17px); background: #fff; }
    .switch input:focus-visible + .switch-track { outline: 2px solid var(--a-blue); outline-offset: 2px; }
    .input {
      box-sizing: border-box;
      width: 100%;
      min-height: 38px;
      border: 1px solid var(--a-line);
      border-radius: 11px;
      background: color-mix(in srgb, var(--a-bg) 70%, transparent);
      color: var(--a-text);
      padding: 7px 10px;
      font: inherit;
      font-size: 13px;
      outline: none;
    }
    .input:focus { border-color: var(--a-blue); box-shadow: 0 0 0 2px color-mix(in srgb, var(--a-blue) 20%, transparent); }
    select.input {
      cursor: pointer;
      appearance: none;
      -webkit-appearance: none;
      color: var(--a-text);
      padding-right: 28px;
      background-image: linear-gradient(45deg, transparent 50%, var(--a-muted) 50%), linear-gradient(135deg, var(--a-muted) 50%, transparent 50%);
      background-position: calc(100% - 14px) 50%, calc(100% - 9px) 50%;
      background-size: 5px 5px, 5px 5px;
      background-repeat: no-repeat;
    }
    .eyebrow { color: var(--a-muted); font-size: 11px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; }
    .empty { padding: 22px 12px; text-align: center; color: var(--a-muted); font-size: 13px; }
    .note { color: var(--a-muted); font-size: 12px; line-height: 1.45; }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 9px;
      border-radius: 999px;
      background: var(--a-surface);
      border: 1px solid var(--a-line);
      color: var(--a-text);
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
    }
    .pill ha-icon { --mdc-icon-size: 14px; color: var(--a-muted); }
  `;

  const MANAGER_STYLES = `
    :host {
      display: block;
      --a-bg: var(--glass-base, var(--ha-card-background, var(--card-background-color, #17171a)));
      --a-text: var(--primary-text-color, #e8e8e8);
      --a-muted: var(--secondary-text-color, #9aa0a6);
      --a-line: color-mix(in srgb, var(--a-text) 10%, transparent);
      --a-surface: color-mix(in srgb, var(--a-text) 5%, transparent);
      --a-surface-strong: color-mix(in srgb, var(--a-text) 9%, transparent);
      --a-blue: var(--primary-color, #0a84ff);
      --a-green: var(--success-color, #34c759);
      --a-amber: var(--amber-color, var(--warning-color, #ff9f0a));
      --a-red: var(--error-color, #ff453a);
      --a-indigo: var(--indigo-color, #5e5ce6);
      --a-cyan: var(--light-blue-color, #64d2ff);
      --a-yellow: var(--yellow-color, #ffcc00);
      color: var(--a-text);
      font-family: var(--ha-font-family-body, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif);
      -webkit-tap-highlight-color: transparent;
    }
    * { box-sizing: border-box; }
    button { font-family: inherit; }
    button:focus-visible, input:focus-visible, select:focus-visible {
      outline: 2px solid var(--a-blue);
      outline-offset: 2px;
    }
    .wrap {
      overflow: visible;
      border-radius: 0;
      border: 0;
      background: transparent;
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
      box-shadow: none;
    }
    .topbar {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
      padding: 18px 20px 14px;
      border-bottom: 1px solid var(--a-line);
    }
    .brand { display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1 1 260px; }
    .brand-icon {
      width: 42px; height: 42px; flex: none;
      display: grid; place-items: center;
      border-radius: 14px;
      color: var(--a-blue);
      background: color-mix(in srgb, var(--a-blue) 14%, transparent);
      --mdc-icon-size: 24px;
    }
    .head-copy { min-width: 0; }
    .title {
      margin: 0;
      font-size: 23px;
      line-height: 1.1;
      font-weight: 700;
      letter-spacing: -0.03em;
    }
    .subtitle { margin-top: 4px; color: var(--a-muted); font-size: 12px; line-height: 1.35; }
    .stats { display: flex; flex-wrap: wrap; gap: 7px; justify-content: flex-end; }
    .chip {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 5px 9px; border-radius: 999px;
      background: var(--a-surface); border: 1px solid var(--a-line);
      color: var(--a-muted); font-size: 11px; font-weight: 600;
      white-space: nowrap;
    }
    .chip strong { color: var(--a-text); }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--a-muted); }
    .dot.good { background: var(--a-green); }
    .dot.warn { background: var(--a-amber); }
    .dot.bad { background: var(--a-red); }
    .dot.blue { background: var(--a-blue); }
    .tabs {
      display: flex;
      gap: 6px;
      padding: 10px 16px;
      border-bottom: 1px solid var(--a-line);
      overflow-x: auto;
      scrollbar-width: none;
    }
    .tabs::-webkit-scrollbar { display: none; }
    .tab {
      appearance: none;
      border: 1px solid transparent;
      background: transparent;
      color: var(--a-muted);
      font: inherit;
      font-size: 13px;
      font-weight: 650;
      min-height: 36px;
      padding: 0 13px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      white-space: nowrap;
      cursor: pointer;
    }
    .tab ha-icon { --mdc-icon-size: 17px; }
    .tab:hover { color: var(--a-text); background: var(--a-surface); }
    .tab[aria-selected="true"] {
      color: var(--a-blue);
      background: color-mix(in srgb, var(--a-blue) 13%, transparent);
      border-color: color-mix(in srgb, var(--a-blue) 20%, transparent);
    }
    .view { padding: 18px 20px 22px; }
    .toast {
      position: fixed;
      left: 50%;
      bottom: 24px;
      transform: translateX(-50%);
      z-index: 20;
      max-width: min(92vw, 440px);
      padding: 10px 15px;
      border-radius: 999px;
      background: var(--a-text);
      color: var(--a-bg);
      font-size: 13px;
      font-weight: 650;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
    }
    .toast[data-tone="error"] { background: var(--a-red); color: #fff; }
    .modal {
      position: fixed;
      inset: 0;
      z-index: 30;
      display: grid;
      place-items: center;
      padding: 20px;
      background: rgba(0, 0, 0, 0.5);
      -webkit-backdrop-filter: blur(5px);
      backdrop-filter: blur(5px);
    }
    .modal[hidden], .toast[hidden] { display: none; }
    .modal-card {
      width: min(100%, 360px);
      border: 1px solid var(--a-line);
      border-radius: 20px;
      padding: 20px;
      background: color-mix(in srgb, var(--a-bg) 94%, transparent);
      color: var(--a-text);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    }
    .modal-card h2 { margin: 0; font-size: 19px; letter-spacing: -0.02em; }
    .modal-card p { margin: 6px 0 14px; color: var(--a-muted); font-size: 13px; line-height: 1.4; }
    .modal-card label { display: block; margin-bottom: 6px; color: var(--a-muted); font-size: 12px; font-weight: 600; }
    .modal-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px; }
    .error {
      margin-top: 10px;
      padding: 8px 10px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--a-red) 13%, transparent);
      color: var(--a-red);
      font-size: 12px;
      line-height: 1.35;
    }
    .error[hidden] { display: none; }
    ${MODES_STYLES}
    .control-top { margin-bottom: 14px; }
    .hero {
      --tone: var(--a-blue);
      border-color: color-mix(in srgb, var(--tone) 24%, var(--a-line));
      background:
        linear-gradient(145deg, color-mix(in srgb, var(--tone) 12%, transparent), transparent 60%),
        color-mix(in srgb, var(--a-surface) 76%, transparent);
    }
    .hero[data-tone="good"] { --tone: var(--a-green); }
    .hero[data-tone="yellow"] { --tone: var(--a-yellow); }
    .hero[data-tone="orange"] { --tone: var(--a-amber); }
    .hero[data-tone="indigo"] { --tone: var(--a-indigo); }
    .hero[data-tone="cyan"] { --tone: var(--a-cyan); }
    .hero[data-tone="warn"] { --tone: var(--a-amber); }
    .hero[data-tone="bad"] { --tone: var(--a-red); }
    .hero[data-tone="neutral"] { --tone: var(--a-muted); }
    .hero-head { display: flex; align-items: center; gap: 14px; }
    .hero-icon {
      width: 58px; height: 58px; flex: none;
      display: grid; place-items: center;
      border-radius: 18px;
      color: var(--tone);
      background: color-mix(in srgb, var(--tone) 15%, transparent);
      --mdc-icon-size: 31px;
    }
    .hero-copy { flex: 1; min-width: 0; }
    .hero-state { margin-top: 2px; font-size: 27px; line-height: 1.08; font-weight: 700; letter-spacing: -0.035em; }
    .hero-desc { margin-top: 5px; color: var(--a-muted); font-size: 13px; line-height: 1.35; }
    .hero-pill {
      align-self: flex-start; flex: none;
      display: inline-flex; align-items: center; gap: 6px;
      padding: 5px 9px; border-radius: 999px;
      color: var(--tone);
      background: color-mix(in srgb, var(--tone) 13%, transparent);
      font-size: 11px; font-weight: 650; white-space: nowrap;
    }
    .hero-pill i { width: 6px; height: 6px; border-radius: 50%; background: var(--tone); }
    .checks { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 14px; }
    .check {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 6px 10px; border-radius: 999px;
      background: var(--a-surface); color: var(--a-text);
      font-size: 12px; line-height: 1.25;
    }
    .check ha-icon { --mdc-icon-size: 15px; color: var(--tone); flex: none; }
    .check[data-tone="good"] { --tone: var(--a-green); }
    .check[data-tone="warn"] { --tone: var(--a-amber); }
    .check[data-tone="bad"] { --tone: var(--a-red); }
    .check[data-tone="neutral"] { --tone: var(--a-muted); }
    .actions { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 16px; }
    .actions .action { flex: 1 1 128px; }
    .hint { margin-top: 10px; color: var(--a-muted); font-size: 12px; line-height: 1.35; }
    .control-bottom { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); gap: 14px; align-items: start; }
    .mode-list, .auto-list { display: flex; flex-direction: column; gap: 8px; }
    .mode-row, .auto-row {
      display: flex; align-items: center; gap: 10px;
      padding: 10px 11px; border-radius: 13px;
      background: var(--a-surface); border: 1px solid var(--a-line);
      min-width: 0;
    }
    .mode-row ha-icon, .auto-row ha-icon { --mdc-icon-size: 19px; color: var(--a-blue); flex: none; }
    .row-copy { flex: 1; min-width: 0; }
    .row-title { font-size: 13px; font-weight: 650; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .row-sub { margin-top: 3px; color: var(--a-muted); font-size: 11px; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .auto-row { cursor: pointer; width: 100%; text-align: left; justify-content: flex-start; }
    .auto-row:hover { background: var(--a-surface-strong); }
    .auto-row[aria-checked="true"] { border-color: color-mix(in srgb, var(--a-blue) 25%, var(--a-line)); }
    .auto-row[aria-checked="true"] ha-icon { color: var(--a-green); }
    .auto-row[aria-checked="true"] .switch-track { background: var(--a-blue); border-color: transparent; }
    .auto-row[aria-checked="true"] .switch-track::after { transform: translateX(17px); background: #fff; }
    .mode-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .area-block { margin-bottom: 16px; }
    .area-block:last-child { margin-bottom: 0; }
    .area-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
    .area-name { font-size: 16px; font-weight: 700; letter-spacing: -0.02em; }
    .mode-card {
      border: 1px solid var(--a-line);
      border-radius: 16px;
      padding: 14px;
      background: var(--a-surface);
      min-width: 0;
    }
    .mode-card[data-enabled="false"] { opacity: 0.68; }
    .mode-card-head { display: flex; align-items: center; gap: 10px; }
    .mode-card-icon {
      width: 36px; height: 36px; flex: none;
      display: grid; place-items: center;
      border-radius: 11px;
      color: var(--a-blue);
      background: color-mix(in srgb, var(--a-blue) 13%, transparent);
      --mdc-icon-size: 20px;
    }
    .mode-card-copy { flex: 1; min-width: 0; }
    .mode-card-title { font-size: 14px; font-weight: 700; line-height: 1.2; }
    .mode-card-desc { margin-top: 3px; color: var(--a-muted); font-size: 11px; line-height: 1.35; }
    .mode-fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 13px; }
    .field label { display: block; margin-bottom: 4px; color: var(--a-muted); font-size: 10px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; }
    .field .input { min-height: 34px; padding: 5px 8px; font-size: 12px; }
    .area-foot { display: flex; align-items: center; justify-content: flex-end; gap: 10px; margin-top: 12px; }
    .save-state { color: var(--a-muted); font-size: 12px; }
    .area-panel.dirty .save-state { color: var(--a-amber); }
    .sensor-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
    .filter-group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .filter-label { color: var(--a-muted); font-size: 10px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; margin-right: 2px; }
    .filter-chip {
      appearance: none;
      border: 1px solid var(--a-line);
      background: var(--a-surface);
      color: var(--a-muted);
      font: inherit; font-size: 11px; font-weight: 650;
      min-height: 30px; padding: 0 10px; border-radius: 999px;
      display: inline-flex; align-items: center; gap: 6px; cursor: pointer;
    }
    .filter-chip[aria-pressed="true"] { color: var(--a-blue); border-color: color-mix(in srgb, var(--a-blue) 24%, var(--a-line)); background: color-mix(in srgb, var(--a-blue) 12%, transparent); }
    .sensor-list { display: flex; flex-direction: column; gap: 8px; }
    .sensor-row {
      border: 1px solid var(--a-line);
      border-radius: 14px;
      background: var(--a-surface);
      overflow: hidden;
    }
    .sensor-summary { display: flex; align-items: center; gap: 10px; padding: 10px 11px; min-width: 0; }
    .sensor-summary[hidden] { display: none; }
    .sensor-state { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--a-green); }
    .sensor-state.on { background: var(--a-amber); }
    .sensor-state.bad { background: var(--a-red); }
    .sensor-state.muted { background: var(--a-muted); }
    .sensor-main { flex: 1; min-width: 0; }
    .sensor-name { font-size: 13px; font-weight: 650; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sensor-meta { margin-top: 3px; display: flex; flex-wrap: wrap; gap: 5px 8px; align-items: center; color: var(--a-muted); font-size: 11px; line-height: 1.25; }
    .mini-tag { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 999px; background: color-mix(in srgb, var(--a-text) 6%, transparent); color: var(--a-muted); font-size: 10px; font-weight: 650; }
    .mini-tag ha-icon { --mdc-icon-size: 12px; }
    .sensor-tools { display: flex; align-items: center; gap: 7px; flex: none; }
    .icon-button {
      appearance: none; border: 1px solid var(--a-line); background: transparent; color: var(--a-muted);
      width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; cursor: pointer;
    }
    .icon-button:hover { background: var(--a-surface-strong); color: var(--a-text); }
    .icon-button ha-icon { --mdc-icon-size: 18px; transition: transform 140ms ease; }
    .sensor-row[data-expanded="true"] .icon-button ha-icon { transform: rotate(180deg); }
    .sensor-details { border-top: 1px solid var(--a-line); padding: 13px 12px 14px; }
    .sensor-details[hidden] { display: none; }
    .detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .detail-section { min-width: 0; }
    .detail-section h4 { margin: 0 0 7px; color: var(--a-muted); font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
    .chip-group { display: flex; flex-wrap: wrap; gap: 6px; }
    .mode-chip {
      appearance: none; border: 1px solid var(--a-line); background: var(--a-surface); color: var(--a-muted);
      min-height: 29px; padding: 0 9px; border-radius: 999px; font: inherit; font-size: 11px; font-weight: 650; cursor: pointer;
    }
    .mode-chip[aria-pressed="true"] { color: var(--a-blue); border-color: color-mix(in srgb, var(--a-blue) 24%, var(--a-line)); background: color-mix(in srgb, var(--a-blue) 13%, transparent); }
    .flag-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px 12px; }
    .flag { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--a-text); font-size: 12px; line-height: 1.25; }
    .flag input { accent-color: var(--a-blue); width: 16px; height: 16px; flex: none; }
    .detail-foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 13px; }
    .settings-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .settings-card { border: 1px solid var(--a-line); border-radius: 16px; padding: 14px; background: var(--a-surface); }
    .setting-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--a-line); }
    .setting-row:last-child { border-bottom: 0; padding-bottom: 0; }
    .setting-row:first-child { padding-top: 0; }
    .setting-title { font-size: 13px; font-weight: 650; line-height: 1.25; }
    .setting-sub { margin-top: 3px; color: var(--a-muted); font-size: 11px; line-height: 1.35; }
    .settings-actions { display: flex; justify-content: flex-end; margin-top: 14px; }
    .filter-empty[hidden] { display: none; }
    @media (max-width: 760px) {
      .topbar { padding: 15px 15px 12px; align-items: flex-start; }
      .stats { justify-content: flex-start; }
      .tabs { padding: 8px 12px; }
      .view { padding: 14px 14px 18px; }
      .control-bottom { grid-template-columns: minmax(0, 1fr); }
      .mode-grid, .settings-grid, .detail-grid { grid-template-columns: minmax(0, 1fr); }
      .hero-state { font-size: 24px; }
      .hero-pill { display: none; }
    }
    @media (max-width: 430px) {
      .mode-fields { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
      .field .input { padding: 5px 6px; font-size: 11px; }
      .actions .action { flex-basis: 105px; }
      .sensor-tools { gap: 4px; }
    }
    @media (prefers-reduced-motion: reduce) {
      * { transition: none !important; }
    }
  `;

  class AlarmoManagerCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._built = false;
      this._tab = "control";
      this._alarmoConfig = null;
      this._areas = {};
      this._sensors = {};
      this._loaded = false;
      this._loading = false;
      this._loadError = "";
      this._busy = false;
      this._pendingAction = null;
      this._toastTimer = 0;
      this._reloadTimer = 0;
      this._unsub = null;
      this._subscribed = false;
      this._controlSig = "";
      this._sensorFilterStatus = "all";
      this._sensorFilterType = "all";
      this._expandedSensors = new Set();
      this._lastHassStatesKey = "";
    }

    setConfig(config) {
      this._config = {
        entity: DEFAULT_ENTITY,
        status_entity: "sensor.alarmo_configured_sensors",
        title: "Alarmo",
        subtitle: "Alarm control, modes, sensors, and PIN requirements",
        automations: [],
        ...(config || {}),
      };
      this._controlSig = "";
      if (this._built) {
        this._renderShell();
        if (this._hass) this._requestLoad();
      }
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._built) return;
      this._subscribe();
      if (!this._loaded && !this._loading) this._requestLoad();
      this._updateHeader();
      if (this._tab === "control") this._updateControl();
      if (this._tab === "sensors") this._updateSensorStates();
    }

    connectedCallback() {
      if (this._built) return;
      this._built = true;
      this._renderShell();
      if (this._hass) this._requestLoad();
    }

    disconnectedCallback() {
      clearTimeout(this._toastTimer);
      clearTimeout(this._reloadTimer);
      if (this._unsub) {
        try {
          this._unsub();
        } catch (_err) {
          // ignore
        }
        this._unsub = null;
        this._subscribed = false;
      }
    }

    getCardSize() {
      return 14;
    }

    _entityId() {
      return this._config.entity || DEFAULT_ENTITY;
    }

    _tz() {
      return this._hass?.config?.time_zone || undefined;
    }

    _subscribe() {
      if (this._subscribed || !this._hass?.connection?.subscribeMessage) return;
      this._subscribed = true;
      Promise.resolve(
        this._hass.connection.subscribeMessage(
          () => {
            clearTimeout(this._reloadTimer);
            this._reloadTimer = setTimeout(() => this._loadAlarmo(true), 250);
          },
          { type: "alarmo_config_updated" }
        )
      )
        .then((unsub) => {
          this._unsub = typeof unsub === "function" ? unsub : null;
        })
        .catch(() => {
          this._subscribed = false;
        });
    }

    _requestLoad() {
      if (this._loading || !this._hass?.callWS) return;
      this._loadAlarmo(true);
    }

    async _loadAlarmo(force = false) {
      if (this._loading || !this._hass?.callWS) return;
      this._loading = true;
      if (!force && this._loaded) {
        this._loading = false;
        return;
      }
      try {
        const [config, areas, sensors] = await Promise.all([
          this._hass.callWS({ type: "alarmo/config" }),
          this._hass.callWS({ type: "alarmo/areas" }),
          this._hass.callWS({ type: "alarmo/sensors" }),
        ]);
        this._alarmoConfig = config || {};
        this._areas = areas && typeof areas === "object" ? areas : {};
        this._sensors = sensors && typeof sensors === "object" ? sensors : {};
        this._loaded = true;
        this._loadError = "";
      } catch (error) {
        this._loadError = String(error?.message || error || "Could not load Alarmo configuration");
      } finally {
        this._loading = false;
      }
      this._controlSig = "";
      this._updateHeader();
      this._renderView();
    }

    _renderShell() {
      const title = this._config.title || "Alarmo";
      const subtitle =
        this._config.subtitle ||
        "Alarm control, modes, sensors, and PIN requirements";
      this.shadowRoot.innerHTML = `
        <style>${MANAGER_STYLES}</style>
        <div class="wrap">
          <div class="topbar">
            <div class="brand">
              <span class="brand-icon"><ha-icon icon="mdi:shield-home"></ha-icon></span>
              <div class="head-copy">
                <h1 class="title">${esc(title)}</h1>
                <div class="subtitle">${esc(subtitle)}</div>
              </div>
            </div>
            <div class="stats" id="stats"></div>
          </div>
          <div class="tabs" role="tablist">
            <button class="tab" role="tab" data-tab="control" aria-selected="true"><ha-icon icon="mdi:shield-home"></ha-icon>Control</button>
            <button class="tab" role="tab" data-tab="modes" aria-selected="false"><ha-icon icon="mdi:tune-variant"></ha-icon>Modes</button>
            <button class="tab" role="tab" data-tab="sensors" aria-selected="false"><ha-icon icon="mdi:list-status"></ha-icon>Sensors</button>
            <button class="tab" role="tab" data-tab="settings" aria-selected="false"><ha-icon icon="mdi:cog-outline"></ha-icon>Settings</button>
          </div>
          <div class="view" id="view"></div>
          <div class="toast" id="toast" hidden></div>
          <div class="modal" id="modal" hidden>
            <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
              <h2 id="modal-title">Enter PIN</h2>
              <p id="modal-desc"></p>
              <label for="modal-code">PIN</label>
              <input class="input" id="modal-code" type="password" inputmode="numeric" autocomplete="off" spellcheck="false">
              <div class="error" id="modal-error" role="alert" hidden></div>
              <div class="modal-actions">
                <button type="button" class="action" data-action="modal-cancel">Cancel</button>
                <button type="button" class="action primary" data-action="modal-submit" id="modal-submit">Submit</button>
              </div>
            </div>
          </div>
        </div>
      `;
      this._root = this.shadowRoot.querySelector(".wrap");
      this._viewEl = this.shadowRoot.querySelector("#view");
      this._statsEl = this.shadowRoot.querySelector("#stats");
      this._toastEl = this.shadowRoot.querySelector("#toast");
      this._modalEl = this.shadowRoot.querySelector("#modal");
      this._modalCodeEl = this.shadowRoot.querySelector("#modal-code");
      this._modalErrorEl = this.shadowRoot.querySelector("#modal-error");
      this._modalTitleEl = this.shadowRoot.querySelector("#modal-title");
      this._modalDescEl = this.shadowRoot.querySelector("#modal-desc");
      this._modalSubmitEl = this.shadowRoot.querySelector("#modal-submit");

      this._root.addEventListener("click", (event) => this._handleClick(event));
      this._root.addEventListener("change", (event) => this._handleChange(event));
      this._root.addEventListener("input", (event) => this._handleInput(event));
      this._root.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && event.target === this._modalCodeEl) {
          event.preventDefault();
          this._submitModal();
        } else if (event.key === "Escape" && !this._modalEl.hidden) {
          this._closeModal();
        }
      });
      this._updateHeader();
      this._renderView();
    }

    _setTab(tab) {
      if (!["control", "modes", "sensors", "settings"].includes(tab)) return;
      this._tab = tab;
      for (const button of this.shadowRoot.querySelectorAll(".tab[data-tab]")) {
        button.setAttribute("aria-selected", String(button.dataset.tab === tab));
      }
      this._renderView();
    }

    _renderView() {
      if (!this._viewEl) return;
      if (this._loadError) {
        this._viewEl.innerHTML = `<div class="panel"><div class="empty">${esc(this._loadError)}</div><div class="section-head" style="justify-content:center"><button type="button" class="action small" data-action="reload-alarmo">Retry</button></div></div>`;
        return;
      }
      if (!this._loaded) {
        this._viewEl.innerHTML = `<div class="panel"><div class="empty">Loading Alarmo configuration…</div></div>`;
        return;
      }
      if (this._tab === "control") this._renderControl();
      else if (this._tab === "modes") this._renderModes();
      else if (this._tab === "sensors") this._renderSensors();
      else this._renderSettings();
    }

    _enabledModes() {
      const seen = new Map();
      const areas = Object.values(this._areas || {});
      for (const area of areas) {
        for (const entry of normalizedModes(area)) {
          if (entry.enabled) {
            const existing = seen.get(entry.key) || { ...entry, areaNames: [] };
            existing.areaNames.push(area.name || "Home");
            seen.set(entry.key, existing);
          }
        }
      }
      return MODE_ORDER.map((key) => seen.get(key)).filter(Boolean);
    }

    _sensorSummary() {
      const hass = this._hass;
      const source = hass?.states?.[this._config.status_entity];
      let raw = Array.isArray(source?.attributes?.sensors)
        ? source.attributes.sensors
        : [];
      if (!raw.length && this._sensors && Object.keys(this._sensors).length) {
        raw = Object.entries(this._sensors)
          .filter(([, info]) => info?.enabled !== false)
          .map(([entityId, info]) => ({ entity_id: entityId, type: info?.type || "other" }));
      }
      const items = [];
      for (const info of raw) {
        const entityId = info?.entity_id;
        if (!entityId) continue;
        const state = hass?.states?.[entityId];
        const name =
          state?.attributes?.friendly_name ||
          entityName(hass, entityId) ||
          entityId;
        const type = String(info.type || this._sensors?.[entityId]?.type || "other").toLowerCase();
        items.push({ entityId, name, type, state });
      }
      const open = [];
      const motion = [];
      const leaks = [];
      const unavailable = [];
      for (const item of items) {
        if (!item.state || ["unavailable", "unknown"].includes(item.state.state)) {
          unavailable.push(item);
        } else if (item.state.state === "on") {
          if (item.type === "motion") motion.push(item);
          else if (item.type === "environmental") leaks.push(item);
          else open.push(item);
        }
      }
      return { total: items.length, open, motion, leaks, unavailable };
    }

    _sensorChecks() {
      const summary = this._sensorSummary();
      const checks = [
        {
          tone: "neutral",
          icon: "mdi:shield-check-outline",
          text: `${summary.total} sensor${summary.total === 1 ? "" : "s"}`,
        },
      ];
      if (summary.open.length) {
        checks.push({
          tone: "bad",
          icon: "mdi:alert-circle-outline",
          text: `Open: ${this._shortList(summary.open.map((s) => s.name))}`,
        });
      } else {
        checks.push({
          tone: "good",
          icon: "mdi:check-circle-outline",
          text: "Perimeter ready",
        });
      }
      if (summary.motion.length) {
        checks.push({
          tone: "warn",
          icon: "mdi:motion-sensor",
          text: `Motion: ${this._shortList(summary.motion.map((s) => s.name))}`,
        });
      }
      if (summary.leaks.length) {
        checks.push({
          tone: "bad",
          icon: "mdi:water-alert",
          text: `Alert: ${this._shortList(summary.leaks.map((s) => s.name))}`,
        });
      }
      if (summary.unavailable.length) {
        checks.push({
          tone: "neutral",
          icon: "mdi:help-circle-outline",
          text: `Unavailable: ${this._shortList(summary.unavailable.map((s) => s.name))}`,
        });
      }
      return checks;
    }

    _shortList(items, max = 2) {
      if (!items.length) return "";
      const shown = items.slice(0, max).join(", ");
      return items.length > max ? `${shown} +${items.length - max}` : shown;
    }

    _updateHeader() {
      if (!this._statsEl || !this._hass) return;
      const summary = this._sensorSummary();
      const enabledModes = this._loaded ? this._enabledModes() : [];
      const state = this._hass.states[this._entityId()];
      const stateLabel = ALARM_STATES[state?.state]?.label || state?.state || "Unavailable";
      const chips = [
        `<span class="chip"><span class="dot ${state && isAvailable(state) ? (state.state === "triggered" ? "bad" : state.state.startsWith("armed") ? "good" : "blue") : "bad"}"></span><strong>${esc(stateLabel)}</strong></span>`,
        `<span class="chip"><span class="dot warn"></span><strong>${summary.open.length}</strong> open</span>`,
        `<span class="chip"><span class="dot"></span><strong>${summary.total}</strong> sensors</span>`,
      ];
      if (this._loaded) {
        chips.push(
          `<span class="chip"><span class="dot blue"></span><strong>${enabledModes.length}</strong> active mode${enabledModes.length === 1 ? "" : "s"}</span>`
        );
      }
      this._statsEl.innerHTML = chips.join("");
    }

    _controlSignature() {
      const state = this._hass?.states?.[this._entityId()];
      const summary = this._sensorSummary();
      const autos = (this._config.automations || [])
        .map((entityId) => `${entityId}:${this._hass?.states?.[entityId]?.state || ""}`)
        .join(",");
      return JSON.stringify({
        state: state?.state,
        attrs: state?.attributes?.changed_by,
        busy: this._busy,
        open: summary.open.map((s) => s.entityId),
        motion: summary.motion.map((s) => s.entityId),
        leaks: summary.leaks.map((s) => s.entityId),
        unavailable: summary.unavailable.map((s) => s.entityId),
        autos,
        modes: this._enabledModes().map((m) => m.key),
      });
    }

    _updateControl() {
      if (!this._loaded || !this._viewEl) return;
      const sig = this._controlSignature();
      if (sig === this._controlSig && this._viewEl.querySelector(".control-top")) return;
      this._controlSig = sig;
      this._renderControl();
    }

    _renderControl() {
      if (!this._viewEl) return;
      const hass = this._hass;
      const stateObj = hass?.states?.[this._entityId()];
      if (!stateObj) {
        this._viewEl.innerHTML = `<div class="panel"><div class="empty">Alarm entity ${esc(this._entityId())} was not found.</div></div>`;
        return;
      }
      const stateDef = ALARM_STATES[stateObj.state] || {
        label: String(stateObj.state || "Unknown").replace(/_/g, " "),
        description: "Alarm status",
        icon: "mdi:shield-outline",
        tone: "neutral",
      };
      const summary = this._sensorSummary();
      const pending = ["arming", "pending"].includes(stateObj.state);
      const armed = String(stateObj.state || "").startsWith("armed");
      const available = isAvailable(stateObj);
      const busy = this._busy;
      const enabledModes = this._enabledModes();
      const armButtons = enabledModes.length
        ? enabledModes
        : [
            { ...MODE_DEFS.armed_night, enabled: true },
            { ...MODE_DEFS.armed_vacation, enabled: true },
          ];
      const checks = this._sensorChecks();
      const actions = [];
      if (available) {
        if (stateObj.state !== "disarmed") {
          actions.push(
            `<button type="button" class="action ${stateObj.state === "triggered" ? "primary" : "danger"}" data-action="disarm" ${busy ? "disabled" : ""}><ha-icon icon="mdi:shield-off-outline"></ha-icon>${pending ? "Cancel arming" : "Disarm"}</button>`
          );
        }
        for (const mode of armButtons) {
          const selected = stateObj.state === mode.key;
          actions.push(
            `<button type="button" class="action ${mode.key === "armed_night" && !armed ? "primary" : ""}" data-action="arm" data-mode="${esc(mode.key)}" ${busy || pending || selected || stateObj.state === "triggered" ? "disabled" : ""}><ha-icon icon="${esc(mode.icon || "mdi:shield-outline")}"></ha-icon>${selected ? `Armed ${esc(mode.label)}` : `Arm ${esc(mode.label)}`}</button>`
          );
        }
        if (pending) {
          actions.push(
            `<button type="button" class="action warn" data-action="skip-delay" ${busy ? "disabled" : ""}><ha-icon icon="mdi:fast-forward-outline"></ha-icon>Skip delay</button>`
          );
        }
      }

      const modeRows = enabledModes.length
        ? enabledModes
            .map((mode) => {
              const areaName = mode.areaNames?.filter(Boolean).join(", ") || "Home";
              return `<div class="mode-row">
                <ha-icon icon="${esc(mode.icon || "mdi:shield-outline")}"></ha-icon>
                <div class="row-copy">
                  <div class="row-title">${esc(mode.label)}</div>
                  <div class="row-sub">${esc(areaName)} · exit ${mode.exit_time ?? 0}s · entry ${mode.entry_time ?? 0}s · trigger ${mode.trigger_time ?? 0}s</div>
                </div>
                <span class="pill"><span class="dot good"></span>Enabled</span>
              </div>`;
            })
            .join("")
        : `<div class="empty">No Alarmo modes are enabled yet. Open Modes to enable Night or Vacation.</div>`;

      const automations = (this._config.automations || []).map((entityId) => {
        const st = hass?.states?.[entityId];
        const on = st?.state === "on";
        const name = st?.attributes?.friendly_name || entityId;
        const domain = entityId.split(".")[0];
        const icon =
          domain === "input_boolean"
            ? "mdi:airplane"
            : domain === "automation"
              ? "mdi:robot"
              : "mdi:toggle-switch-outline";
        return `<button type="button" class="auto-row" role="switch" aria-checked="${on}" data-action="toggle-entity" data-entity="${esc(entityId)}" ${!st ? "disabled" : ""}>
          <ha-icon icon="${esc(icon)}"></ha-icon>
          <div class="row-copy">
            <div class="row-title">${esc(name)}</div>
            <div class="row-sub">${esc(entityId)}</div>
          </div>
          <span class="switch" aria-hidden="true"><span class="switch-track"></span></span>
        </button>`;
      });
      const automationPanel = automations.length
        ? `<div class="auto-list">${automations.join("")}</div>`
        : `<div class="empty">No alarm automations configured.</div>`;

      const changedBy = stateObj.attributes?.changed_by;
      const changedDate = stateObj.last_changed ? new Date(stateObj.last_changed) : null;
      const meta = changedBy
        ? `Last changed by ${changedBy}${changedDate ? ` · ${formatTime(changedDate, this._tz())}` : ""}`
        : "";

      this._viewEl.innerHTML = `
        <div class="control-top">
          <section class="panel hero" data-tone="${esc(stateDef.tone || "neutral")}">
            <div class="hero-head">
              <span class="hero-icon"><ha-icon icon="${esc(stateDef.icon)}"></ha-icon></span>
              <div class="hero-copy">
                <div class="eyebrow">${esc(stateObj.attributes?.friendly_name || "Home Alarm")}</div>
                <div class="hero-state">${esc(stateDef.label)}</div>
                <div class="hero-desc">${esc(stateDef.description)}${meta ? ` · ${esc(meta)}` : ""}</div>
              </div>
              ${stateObj.state === "triggered" ? `<span class="hero-pill"><i></i>Alert</span>` : stateObj.state.startsWith("armed") ? `<span class="hero-pill"><i></i>Armed</span>` : ""}
            </div>
            <div class="checks">${checks.map((check) => `<span class="check" data-tone="${check.tone}"><ha-icon icon="${check.icon}"></ha-icon>${esc(check.text)}</span>`).join("")}</div>
            ${actions.length ? `<div class="actions">${actions.join("")}</div>` : ""}
            <div class="hint">${summary.open.length ? `Open sensors: ${esc(summary.open.map((s) => s.name).join(", "))}` : "All configured contacts are closed."}${summary.motion.length ? ` · Motion: ${esc(summary.motion.map((s) => s.name).join(", "))}` : ""}</div>
          </section>
        </div>
        <div class="control-bottom">
          <section class="panel">
            <div class="section-head">
              <div><h2>Enabled modes</h2><div class="section-sub">Modes currently exposed on the alarm panel.</div></div>
              <button type="button" class="link-button" data-action="goto" data-tab="modes">Edit modes</button>
            </div>
            <div class="mode-list">${modeRows}</div>
          </section>
          <section class="panel">
            <div class="section-head">
              <div><h2>Home &amp; alarm automations</h2><div class="section-sub">Quick switches previously on the Security dashboard.</div></div>
            </div>
            ${automationPanel}
          </section>
        </div>
      `;
      this._updateHeader();
      this._controlSig = this._controlSignature();
    }

    _renderModes() {
      const areas = Object.values(this._areas || {});
      if (!areas.length) {
        this._viewEl.innerHTML = `<div class="panel"><div class="empty">No Alarmo areas are configured.</div></div>`;
        return;
      }
      const blocks = areas
        .map((area) => {
          const modes = normalizedModes(area);
          const cards = modes
            .map((mode) => {
              const fields = [
                ["exit_time", "Exit (s)"],
                ["entry_time", "Entry (s)"],
                ["trigger_time", "Trigger (s)"],
              ]
                .map(
                  ([field, label]) => `<div class="field"><label>${label}</label><input class="input" type="number" min="0" step="1" inputmode="numeric" data-mode-field="${field}" value="${mode[field] ?? ""}"></div>`
                )
                .join("");
              return `<div class="mode-card" data-mode-card="${esc(mode.key)}" data-enabled="${mode.enabled}">
                <div class="mode-card-head">
                  <span class="mode-card-icon"><ha-icon icon="${esc(mode.icon)}"></ha-icon></span>
                  <div class="mode-card-copy">
                    <div class="mode-card-title">${esc(mode.label)}</div>
                    <div class="mode-card-desc">${esc(mode.description || "Alarm mode")}</div>
                  </div>
                  <label class="switch" title="Enable ${esc(mode.label)} mode">
                    <input type="checkbox" data-mode-enabled ${mode.enabled ? "checked" : ""} aria-label="Enable ${esc(mode.label)} mode">
                    <span class="switch-track"></span>
                  </label>
                </div>
                <div class="mode-fields">${fields}</div>
              </div>`;
            })
            .join("");
          return `<section class="panel area-panel" data-area-panel="${esc(area.area_id || "")}">
            <div class="area-head">
              <div><div class="eyebrow">Alarmo area</div><div class="area-name">${esc(area.name || "Home")}</div></div>
              <span class="pill"><ha-icon icon="mdi:shield-home-outline"></ha-icon>${esc(area.area_id || "")}</span>
            </div>
            <div class="mode-grid">${cards}</div>
            <div class="area-foot">
              <span class="save-state">Saved</span>
              <button type="button" class="action primary small" data-action="save-area" data-area="${esc(area.area_id || "")}"><ha-icon icon="mdi:content-save-outline"></ha-icon>Save changes</button>
            </div>
          </section>`;
        })
        .join("");
      this._viewEl.innerHTML = `
        <div class="section-head">
          <div><h2>Alarm modes &amp; delays</h2><div class="section-sub">Enable or disable Night/Vacation modes and tune exit, entry, and trigger delays in seconds.</div></div>
        </div>
        ${blocks}
        <div class="note">Saving modes updates Alarmo immediately. Changes to delays apply the next time a mode is armed.</div>
      `;
    }

    _sensorStateInfo(sensor, state) {
      const type = sensor?.type || "other";
      const raw = String(state?.state ?? "").toLowerCase();
      if (!state || ["unavailable", "unknown", "none", ""].includes(raw)) {
        return { label: raw === "unknown" ? "Unknown" : "Unavailable", tone: "muted", open: false };
      }
      if (raw === "on") {
        if (type === "motion") return { label: "Motion", tone: "on", open: true };
        if (type === "tamper") return { label: "Tampered", tone: "bad", open: true };
        if (type === "environmental") return { label: "Detected", tone: "bad", open: true };
        if (type === "door") return { label: "Open", tone: "on", open: true };
        if (type === "window") return { label: "Open", tone: "on", open: true };
        return { label: "Active", tone: "on", open: true };
      }
      if (raw === "off") {
        if (type === "door" || type === "window") return { label: "Closed", tone: "good", open: false };
        return { label: "Clear", tone: "good", open: false };
      }
      return { label: raw[0].toUpperCase() + raw.slice(1), tone: "good", open: false };
    }

    _sensorRowHtml(entityId, sensor) {
      const state = this._hass?.states?.[entityId];
      const name = state?.attributes?.friendly_name || entityName(this._hass, entityId) || entityId;
      const type = SENSOR_TYPES[sensor?.type] || SENSOR_TYPES.other;
      const info = this._sensorStateInfo(sensor, state);
      const expanded = this._expandedSensors.has(entityId);
      const modes = Array.isArray(sensor?.modes) ? sensor.modes : [];
      const bypassModes = Array.isArray(sensor?.auto_bypass_modes) ? sensor.auto_bypass_modes : [];
      const sensorModeKeys = [...MODE_ORDER];
      const bypassKeys = [...MODE_ORDER];
      const modeLabel = (key) => MODE_DEFS[key]?.label || key.replace(/^armed_/, "");
      const modeChip = (key, current, attr) => `<button type="button" class="mode-chip" ${attr}="${esc(key)}" aria-pressed="${current.includes(key)}">${esc(modeLabel(key))}</button>`;
      const modeChips = sensorModeKeys
        .map((key) => modeChip(key, modes, "data-sensor-mode"))
        .join("");
      const bypassChips = bypassKeys
        .map((key) => modeChip(key, bypassModes, "data-bypass-mode"))
        .join("");
      const typeOptions = SENSOR_TYPE_KEYS.map(
        (key) => `<option value="${key}"${sensor?.type === key ? " selected" : ""}>${SENSOR_TYPES[key].label}</option>`
      ).join("");
      const flag = (field, label) => `<label class="flag"><span>${label}</span><input type="checkbox" data-sensor-flag="${field}" ${sensor?.[field] ? "checked" : ""}></label>`;
      const flags = [
        ["use_exit_delay", "Use exit delay"],
        ["use_entry_delay", "Use entry delay"],
        ["always_on", "Always on"],
        ["arm_on_close", "Arm on close"],
        ["allow_open", "Allow open when arming"],
        ["trigger_unavailable", "Trigger if unavailable"],
        ["auto_bypass", "Auto bypass"],
      ]
        .map(([field, label]) => flag(field, label))
        .join("");
      const modeSummary = modes.length
        ? modes.map((key) => `<span class="mini-tag">${esc(modeLabel(key))}</span>`).join("")
        : `<span class="mini-tag">No modes</span>`;
      return `<div class="sensor-row" data-entity="${esc(entityId)}" data-sensor-type="${esc(sensor?.type || "other")}" data-sensor-enabled="${sensor?.enabled !== false}" data-sensor-open="${info.open ? "true" : "false"}" data-expanded="${expanded}">
        <div class="sensor-summary">
          <span class="sensor-state ${esc(info.tone)}" data-sensor-state></span>
          <div class="sensor-main">
            <div class="sensor-name">${esc(name)}</div>
            <div class="sensor-meta">
              <span data-sensor-state-label>${esc(info.label)}</span>
              <span class="mini-tag"><ha-icon icon="${esc(type.icon)}"></ha-icon>${esc(type.label)}</span>
              ${modeSummary}
            </div>
          </div>
          <div class="sensor-tools">
            <span class="switch" title="Enable sensor in Alarmo">
              <input type="checkbox" data-sensor-enable ${sensor?.enabled !== false ? "checked" : ""} aria-label="Enable ${esc(name)} in Alarmo">
              <span class="switch-track"></span>
            </span>
            <button type="button" class="icon-button" data-action="sensor-expand" data-entity="${esc(entityId)}" aria-expanded="${expanded}" aria-label="Edit ${esc(name)}"><ha-icon icon="mdi:chevron-down"></ha-icon></button>
          </div>
        </div>
        <div class="sensor-details"${expanded ? "" : " hidden"}>
          <div class="detail-grid">
            <div class="detail-section">
              <h4>Sensor type</h4>
              <select class="input" data-sensor-type-select>${typeOptions}</select>
              <h4 style="margin-top:12px">Alarm modes</h4>
              <div class="chip-group">${modeChips}</div>
            </div>
            <div class="detail-section">
              <h4>Behavior</h4>
              <div class="flag-grid">${flags}</div>
              <div class="detail-grid" style="margin-top:10px;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
                <div class="field"><label>Entry override (s)</label><input class="input" type="number" min="0" step="1" data-sensor-number="entry_delay" value="${sensor?.entry_delay ?? ""}" placeholder="Default"></div>
                <div class="field"><label>Delay on (s)</label><input class="input" type="number" min="0" step="1" data-sensor-number="delay_on" value="${sensor?.delay_on ?? ""}" placeholder="Default"></div>
              </div>
              <div class="detail-section" data-bypass-section${sensor?.auto_bypass ? "" : " hidden"} style="margin-top:10px">
                <h4>Auto-bypass modes</h4>
                <div class="chip-group">${bypassChips}</div>
              </div>
            </div>
          </div>
          <div class="detail-foot">
            <span class="save-state">${sensor?.enabled !== false ? "Enabled" : "Disabled"}</span>
            <button type="button" class="action" data-action="sensor-cancel" data-entity="${esc(entityId)}">Reset</button>
            <button type="button" class="action primary" data-action="sensor-save" data-entity="${esc(entityId)}"><ha-icon icon="mdi:content-save-outline"></ha-icon>Save sensor</button>
          </div>
        </div>
      </div>`;
    }

    _renderSensors() {
      const entries = Object.entries(this._sensors || {}).sort(([idA, a], [idB, b]) => {
        const nameA = this._hass?.states?.[idA]?.attributes?.friendly_name || idA;
        const nameB = this._hass?.states?.[idB]?.attributes?.friendly_name || idB;
        return String(nameA).localeCompare(String(nameB));
      });
      const enabledCount = entries.filter(([, s]) => s?.enabled !== false).length;
      const disabledCount = entries.length - enabledCount;
      const openCount = entries.filter(([id, s]) => this._sensorStateInfo(s, this._hass?.states?.[id]).open).length;
      const typesPresent = new Set(entries.map(([, s]) => s?.type || "other"));
      const typeButtons = [
        ["all", "All types"],
        ...SENSOR_TYPE_KEYS.filter((key) => typesPresent.has(key)).map((key) => [key, SENSOR_TYPES[key].label]),
      ]
        .map(([key, label]) => `<button type="button" class="filter-chip" data-action="sensor-filter-type" data-value="${esc(key)}" aria-pressed="${this._sensorFilterType === key}">${esc(label)}</button>`)
        .join("");
      const statusButtons = [
        ["all", `All ${entries.length}`],
        ["enabled", `Enabled ${enabledCount}`],
        ["disabled", `Disabled ${disabledCount}`],
        ["open", `Open ${openCount}`],
      ]
        .map(([key, label]) => `<button type="button" class="filter-chip" data-action="sensor-filter-status" data-value="${esc(key)}" aria-pressed="${this._sensorFilterStatus === key}">${esc(label)}</button>`)
        .join("");
      const rows = entries.map(([id, sensor]) => this._sensorRowHtml(id, sensor)).join("");
      this._viewEl.innerHTML = `
        <div class="section-head">
          <div><h2>Alarmo sensors</h2><div class="section-sub">${entries.length} configured · ${enabledCount} enabled · ${openCount} open now</div></div>
        </div>
        <div class="sensor-filters">
          <div class="filter-group"><span class="filter-label">Status</span>${statusButtons}</div>
          <div class="filter-group"><span class="filter-label">Type</span>${typeButtons}</div>
        </div>
        <div class="sensor-list">${rows || `<div class="panel"><div class="empty">No sensors are configured in Alarmo.</div></div>`}</div>
        <div class="panel filter-empty" data-filter-empty hidden><div class="empty">No sensors match the selected filters.</div></div>
      `;
      this._applySensorFilters();
    }

    _sensorMatchesFilter(row) {
      const status = this._sensorFilterStatus;
      const enabled = row.dataset.sensorEnabled === "true";
      const open = row.dataset.sensorOpen === "true";
      if (status === "enabled" && !enabled) return false;
      if (status === "disabled" && enabled) return false;
      if (status === "open" && !open) return false;
      if (this._sensorFilterType !== "all" && row.dataset.sensorType !== this._sensorFilterType) return false;
      return true;
    }

    _applySensorFilters() {
      if (!this._viewEl) return;
      let visible = 0;
      for (const row of this._viewEl.querySelectorAll(".sensor-row")) {
        const show = this._sensorMatchesFilter(row);
        row.hidden = !show;
        if (show) visible += 1;
      }
      const empty = this._viewEl.querySelector("[data-filter-empty]");
      if (empty) empty.hidden = visible > 0;
      for (const chip of this._viewEl.querySelectorAll('[data-action="sensor-filter-status"]')) {
        chip.setAttribute("aria-pressed", String(chip.dataset.value === this._sensorFilterStatus));
      }
      for (const chip of this._viewEl.querySelectorAll('[data-action="sensor-filter-type"]')) {
        chip.setAttribute("aria-pressed", String(chip.dataset.value === this._sensorFilterType));
      }
    }

    _updateSensorStates() {
      if (!this._viewEl) return;
      for (const row of this._viewEl.querySelectorAll(".sensor-row[data-entity]")) {
        const entityId = row.dataset.entity;
        const sensor = this._sensors[entityId] || {};
        const info = this._sensorStateInfo(sensor, this._hass?.states?.[entityId]);
        const dot = row.querySelector("[data-sensor-state]");
        if (dot) dot.className = `sensor-state ${info.tone === "good" ? "" : info.tone}`.trim();
        const label = row.querySelector("[data-sensor-state-label]");
        if (label) label.textContent = info.label;
        row.dataset.sensorOpen = info.open ? "true" : "false";
      }
    }

    _settingsRow(field, title, sub) {
      const value = !!this._alarmoConfig?.[field];
      return `<div class="setting-row">
        <div><div class="setting-title">${esc(title)}</div><div class="setting-sub">${esc(sub)}</div></div>
        <label class="switch"><input type="checkbox" data-setting-field="${field}" ${value ? "checked" : ""}><span class="switch-track"></span></label>
      </div>`;
    }

    _renderSettings() {
      const cfg = this._alarmoConfig || {};
      this._viewEl.innerHTML = `
        <div class="section-head">
          <div><h2>Alarmo settings</h2><div class="section-sub">Global PIN and trigger behavior. User PINs remain managed in Alarmo integration settings.</div></div>
        </div>
        <div class="settings-grid">
          <section class="settings-card">
            <h3 style="margin-bottom:10px">PIN requirements</h3>
            ${this._settingsRow("code_arm_required", "PIN required to arm", "Ask for a user code whenever changing from disarmed to an armed mode.")}
            ${this._settingsRow("code_mode_change_required", "PIN required to change mode", "Ask for a user code when switching between armed modes.")}
            ${this._settingsRow("code_disarm_required", "PIN required to disarm", "Require a valid Alarmo user code before disarming.")}
            <div class="setting-row">
              <div><div class="setting-title">Code format</div><div class="setting-sub">Format of the numeric or text PIN prompt.</div></div>
              <select class="input" data-setting-field="code_format" style="width:120px">
                <option value="number"${cfg.code_format !== "text" ? " selected" : ""}>Number</option>
                <option value="text"${cfg.code_format === "text" ? " selected" : ""}>Text</option>
              </select>
            </div>
          </section>
          <section class="settings-card">
            <h3 style="margin-bottom:10px">Trigger behavior</h3>
            ${this._settingsRow("disarm_after_trigger", "Disarm after trigger", "Automatically return to disarmed when the trigger time expires.")}
            ${this._settingsRow("ignore_blocking_sensors_after_trigger", "Ignore blocking sensors after trigger", "Allow arming even if a sensor remains open after an alarm trigger.")}
            <div class="setting-row">
              <div><div class="setting-title">Alarm entity</div><div class="setting-sub">${esc(this._entityId())}</div></div>
              <span class="pill"><ha-icon icon="mdi:shield-check-outline"></ha-icon>${esc(ALARM_STATES[this._hass?.states?.[this._entityId()]?.state]?.label || "Unknown")}</span>
            </div>
          </section>
        </div>
        <div class="settings-actions">
          <button type="button" class="action primary" data-action="save-settings"><ha-icon icon="mdi:content-save-outline"></ha-icon>Save settings</button>
        </div>
        <div class="note" style="margin-top:12px">Mode delays and enabled modes live on the Modes tab; sensor assignments and modes live on the Sensors tab.</div>
      `;
    }

    _alert(message, tone = "info") {
      if (!this._toastEl) return;
      this._toastEl.textContent = message;
      this._toastEl.dataset.tone = tone;
      this._toastEl.hidden = false;
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => {
        if (this._toastEl) this._toastEl.hidden = true;
      }, tone === "error" ? 4800 : 2600);
    }

    _openCodeModal(action, mode) {
      this._pendingAction = { action, mode };
      const disarm = action === "disarm";
      const modeDef = mode ? MODE_DEFS[mode] : null;
      this._modalTitleEl.textContent = disarm ? "Enter PIN to disarm" : `Enter PIN to arm ${modeDef?.label || ""}`.trim();
      this._modalDescEl.textContent = disarm
        ? "Alarmo requires a user code to disarm."
        : "Alarmo requires a user code to change the alarm mode.";
      this._modalSubmitEl.textContent = disarm ? "Disarm" : `Arm ${modeDef?.label || ""}`.trim();
      this._modalCodeEl.value = "";
      this._modalErrorEl.hidden = true;
      this._modalErrorEl.textContent = "";
      this._modalEl.hidden = false;
      setTimeout(() => {
        try {
          this._modalCodeEl.focus();
        } catch (_err) {
          // ignore
        }
      }, 20);
    }

    _closeModal() {
      if (!this._modalEl) return;
      this._modalEl.hidden = true;
      this._pendingAction = null;
      if (this._modalCodeEl) this._modalCodeEl.value = "";
      if (this._modalErrorEl) {
        this._modalErrorEl.hidden = true;
        this._modalErrorEl.textContent = "";
      }
    }

    _modalError(message) {
      if (!this._modalErrorEl) return;
      this._modalErrorEl.textContent = message;
      this._modalErrorEl.hidden = false;
    }

    _requiresCode(action, mode) {
      const cfg = this._alarmoConfig || {};
      const state = this._hass?.states?.[this._entityId()];
      if (action === "disarm") return !!cfg.code_disarm_required;
      const armed = String(state?.state || "").startsWith("armed");
      if (armed) return !!cfg.code_mode_change_required;
      return !!cfg.code_arm_required;
    }

    async _runAction(action, mode, code = "") {
      if (this._busy || !this._hass) return;
      this._busy = true;
      const data = { entity_id: this._entityId() };
      if (action === "disarm") {
        data.code = code;
      } else {
        data.mode = MODE_DEFS[mode]?.serviceMode || mode.replace(/^armed_/, "");
        if (code) data.code = code;
      }
      this._renderControl();
      try {
        await this._hass.callService("alarmo", action === "disarm" ? "disarm" : "arm", data);
        this._closeModal();
        this._alert(action === "disarm" ? "Alarm disarmed" : `Arming ${MODE_DEFS[mode]?.label || "mode"}`);
      } catch (error) {
        const message = String(error?.message || error || "Alarmo rejected the request");
        if (this._modalEl && !this._modalEl.hidden) this._modalError(message);
        else this._alert(message, "error");
      } finally {
        this._busy = false;
        this._controlSig = "";
        this._updateControl();
        this._updateHeader();
      }
    }

    _requestAction(action, mode) {
      if (action === "disarm" || action === "arm") {
        if (this._requiresCode(action, mode)) {
          this._openCodeModal(action, mode);
          return;
        }
      }
      if (action === "skip-delay") {
        this._skipDelay();
        return;
      }
      this._runAction(action, mode);
    }

    async _skipDelay() {
      if (this._busy || !this._hass) return;
      this._busy = true;
      this._controlSig = "";
      this._updateControl();
      try {
        await this._hass.callService("alarmo", "skip_delay", { entity_id: this._entityId() });
        this._alert("Delay skipped");
      } catch (error) {
        this._alert(String(error?.message || error || "Could not skip delay"), "error");
      } finally {
        this._busy = false;
        this._controlSig = "";
        this._updateControl();
      }
    }

    async _toggleEntity(entityId) {
      if (!this._hass || !entityId) return;
      const domain = entityId.split(".")[0];
      try {
        await this._hass.callService(domain, "toggle", { entity_id: entityId });
      } catch (error) {
        this._alert(String(error?.message || error || "Could not toggle entity"), "error");
      }
    }

    async _saveArea(areaId) {
      if (!this._hass || this._busy) return;
      const panel = this._viewEl?.querySelector(`[data-area-panel="${CSS.escape(areaId)}"]`);
      if (!panel) return;
      const existing = { ...(this._areas[areaId]?.modes || {}) };
      for (const card of panel.querySelectorAll(".mode-card")) {
        const key = card.dataset.modeCard;
        const enabled = !!card.querySelector("[data-mode-enabled]")?.checked;
        const next = { ...(existing[key] || {}) };
        next.enabled = enabled;
        for (const input of card.querySelectorAll("[data-mode-field]")) {
          next[input.dataset.modeField] = intOrNull(input.value);
        }
        existing[key] = next;
      }
      this._busy = true;
      try {
        await this._hass.callApi("POST", "alarmo/area", {
          area_id: areaId,
          modes: existing,
        });
        this._alert("Alarm modes saved");
        await this._loadAlarmo(true);
      } catch (error) {
        this._alert(String(error?.message || error || "Could not save Alarmo modes"), "error");
      } finally {
        this._busy = false;
      }
    }

    async _saveSensor(entityId) {
      if (!this._hass || this._busy) return;
      const row = this._viewEl?.querySelector(`.sensor-row[data-entity="${CSS.escape(entityId)}"]`);
      if (!row) return;
      const modes = [...row.querySelectorAll('[data-sensor-mode][aria-pressed="true"]')].map((button) => button.dataset.sensorMode);
      if (!modes.length) {
        this._alert("Choose at least one alarm mode for this sensor", "error");
        return;
      }
      const payload = {
        entity_id: entityId,
        type: row.querySelector("[data-sensor-type-select]")?.value || "other",
        modes,
        auto_bypass_modes: [...row.querySelectorAll('[data-bypass-mode][aria-pressed="true"]')].map((button) => button.dataset.bypassMode),
        entry_delay: intOrNull(row.querySelector('[data-sensor-number="entry_delay"]')?.value),
        delay_on: intOrNull(row.querySelector('[data-sensor-number="delay_on"]')?.value),
      };
      for (const flag of row.querySelectorAll("[data-sensor-flag]")) {
        payload[flag.dataset.sensorFlag] = !!flag.checked;
      }
      this._busy = true;
      try {
        await this._hass.callApi("POST", "alarmo/sensors", payload);
        this._alert("Sensor saved");
        await this._loadAlarmo(true);
      } catch (error) {
        this._alert(String(error?.message || error || "Could not save sensor"), "error");
      } finally {
        this._busy = false;
      }
    }

    async _toggleSensorEnabled(entityId, checked) {
      if (!this._hass) return;
      try {
        await this._hass.callApi("POST", "alarmo/sensors", { entity_id: entityId, enabled: checked });
        this._alert(checked ? "Sensor enabled" : "Sensor disabled");
        await this._loadAlarmo(true);
      } catch (error) {
        this._alert(String(error?.message || error || "Could not update sensor"), "error");
        if (this._tab === "sensors") this._renderSensors();
      }
    }

    async _saveSettings() {
      if (!this._hass || this._busy) return;
      const payload = {};
      for (const input of this._viewEl.querySelectorAll("[data-setting-field]")) {
        const field = input.dataset.settingField;
        if (input.type === "checkbox") payload[field] = !!input.checked;
        else payload[field] = input.value;
      }
      this._busy = true;
      try {
        await this._hass.callApi("POST", "alarmo/config", payload);
        this._alert("Alarmo settings saved");
        await this._loadAlarmo(true);
      } catch (error) {
        this._alert(String(error?.message || error || "Could not save Alarmo settings"), "error");
      } finally {
        this._busy = false;
      }
    }

    _handleClick(event) {
      const target = event.target;
      const tabButton = target.closest?.(".tab[data-tab]");
      if (tabButton) {
        this._setTab(tabButton.dataset.tab);
        return;
      }
      const chip = target.closest?.(".mode-chip");
      if (chip && this._tab === "sensors") {
        const pressed = chip.getAttribute("aria-pressed") === "true";
        chip.setAttribute("aria-pressed", String(!pressed));
        return;
      }
      const button = target.closest?.("[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      if (action === "reload-alarmo") {
        this._loadError = "";
        this._loaded = false;
        this._loadAlarmo(true);
      } else if (action === "arm") {
        this._requestAction("arm", button.dataset.mode);
      } else if (action === "disarm") {
        this._requestAction("disarm");
      } else if (action === "skip-delay") {
        this._requestAction("skip-delay");
      } else if (action === "goto") {
        this._setTab(button.dataset.tab);
      } else if (action === "toggle-entity") {
        this._toggleEntity(button.dataset.entity);
      } else if (action === "modal-cancel") {
        this._closeModal();
      } else if (action === "modal-submit") {
        this._submitModal();
      } else if (action === "save-area") {
        this._saveArea(button.dataset.area);
      } else if (action === "sensor-toggle") {
        // handled by change event
      } else if (action === "sensor-expand") {
        const entityId = button.dataset.entity;
        const row = button.closest(".sensor-row");
        if (!row) return;
        const open = row.dataset.expanded !== "true";
        row.dataset.expanded = String(open);
        button.setAttribute("aria-expanded", String(open));
        const details = row.querySelector(".sensor-details");
        if (details) details.hidden = !open;
        if (open) this._expandedSensors.add(entityId);
        else this._expandedSensors.delete(entityId);
      } else if (action === "sensor-cancel") {
        this._expandedSensors.delete(button.dataset.entity);
        this._renderSensors();
      } else if (action === "sensor-save") {
        this._saveSensor(button.dataset.entity);
      } else if (action === "sensor-filter-status") {
        this._sensorFilterStatus = button.dataset.value || "all";
        this._applySensorFilters();
      } else if (action === "sensor-filter-type") {
        this._sensorFilterType = button.dataset.value || "all";
        this._applySensorFilters();
      } else if (action === "save-settings") {
        this._saveSettings();
      }
    }

    _handleChange(event) {
      const target = event.target;
      if (target.matches?.("[data-sensor-enable]")) {
        const row = target.closest(".sensor-row");
        if (row) this._toggleSensorEnabled(row.dataset.entity, target.checked);
        return;
      }
      if (target.matches?.("[data-sensor-flag]")) {
        const row = target.closest(".sensor-row");
        if (row && target.dataset.sensorFlag === "auto_bypass") {
          const section = row.querySelector("[data-bypass-section]");
          if (section) section.hidden = !target.checked;
        }
        return;
      }
      if (target.matches?.("[data-mode-enabled]")) {
        const card = target.closest(".mode-card");
        if (card) card.dataset.enabled = String(target.checked);
        const panel = target.closest(".area-panel");
        if (panel) {
          panel.classList.add("dirty");
          const state = panel.querySelector(".save-state");
          if (state) state.textContent = "Unsaved changes";
        }
        return;
      }
      if (target.matches?.("[data-mode-field]")) {
        const panel = target.closest(".area-panel");
        if (panel) {
          panel.classList.add("dirty");
          const state = panel.querySelector(".save-state");
          if (state) state.textContent = "Unsaved changes";
        }
      }
    }

    _handleInput(event) {
      const target = event.target;
      if (!target.matches?.("[data-mode-field]")) return;
      const panel = target.closest(".area-panel");
      if (!panel) return;
      panel.classList.add("dirty");
      const state = panel.querySelector(".save-state");
      if (state) state.textContent = "Unsaved changes";
    }

    _submitModal() {
      if (!this._pendingAction) return;
      const { action, mode } = this._pendingAction;
      const code = this._modalCodeEl?.value || "";
      if (!code) {
        this._modalError("Enter your PIN to continue.");
        return;
      }
      this._runAction(action, mode, code);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Seeed reTerminal E1001 e-paper card                                 */
  /* ------------------------------------------------------------------ */

  const EINK_STYLES = `
    :host {
      display: block;
      margin: 0;
      padding: 0;
      color-scheme: light;
    }
    * { box-sizing: border-box; }
    .eink {
      height: calc(100vh - 56px);
      min-height: 360px;
      max-height: 520px;
      padding: 12px 14px 10px;
      display: grid;
      grid-template-rows: auto auto minmax(0, 1fr) auto;
      gap: 10px;
      background: #fff;
      color: #000;
      border: 2px solid #000;
      font-family: "SF Pro Text", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
      overflow: hidden;
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 7px;
      border-bottom: 2px solid #000;
    }
    .brand { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .brand ha-icon { --mdc-icon-size: 25px; flex: none; }
    .brand-title { font-size: 16px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; line-height: 1; }
    .brand-sub { font-size: 9px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; margin-top: 3px; color: #333; }
    .clock { text-align: right; line-height: 1; }
    .clock-time { font-size: 21px; font-weight: 800; letter-spacing: -0.03em; }
    .clock-date { margin-top: 4px; font-size: 10px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; color: #333; }
    .hero {
      display: flex;
      align-items: center;
      gap: 12px;
      border: 2px solid #000;
      padding: 10px 12px;
      min-width: 0;
    }
    .hero[data-armed="true"] { background: #000; color: #fff; }
    .hero[data-tone="bad"] { background: #000; color: #fff; }
    .hero-icon { width: 44px; height: 44px; flex: none; display: grid; place-items: center; border: 2px solid currentColor; border-radius: 50%; }
    .hero-icon ha-icon { --mdc-icon-size: 25px; }
    .hero-copy { flex: 1; min-width: 0; }
    .hero-state { font-size: 30px; line-height: 0.98; font-weight: 900; letter-spacing: -0.04em; text-transform: uppercase; }
    .hero-desc { margin-top: 5px; font-size: 11px; line-height: 1.25; font-weight: 500; opacity: 0.82; }
    .hero-badge { flex: none; border: 2px solid currentColor; padding: 4px 7px; font-size: 9px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
    .lower { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.9fr); gap: 10px; min-height: 0; }
    .box { border: 2px solid #000; padding: 9px 10px; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
    .box-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 5px; margin-bottom: 6px; border-bottom: 1px solid #000; font-size: 10px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
    .box-title small { font-size: 9px; font-weight: 600; letter-spacing: 0; text-transform: none; }
    .summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-bottom: 7px; }
    .summary-item { border: 1px solid #000; padding: 5px 6px; min-width: 0; }
    .summary-value { font-size: 19px; font-weight: 850; line-height: 1; }
    .summary-label { margin-top: 4px; font-size: 8px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: #333; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .open-title { font-size: 9px; font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase; margin-bottom: 4px; }
    .open-list { display: flex; flex-direction: column; gap: 4px; min-height: 0; overflow: hidden; }
    .open-item { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 650; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .open-item i { width: 7px; height: 7px; flex: none; border: 1.5px solid #000; border-radius: 50%; background: #000; }
    .open-item.closed i { background: #fff; }
    .open-empty { font-size: 12px; font-weight: 750; line-height: 1.25; }
    .controls { display: flex; flex-direction: column; gap: 5px; }
    .control {
      display: flex;
      align-items: center;
      gap: 7px;
      border: 1.5px solid #000;
      padding: 6px 7px;
      min-width: 0;
    }
    .control[data-active="true"] { background: #000; color: #fff; }
    .control ha-icon { --mdc-icon-size: 17px; flex: none; }
    .control-copy { min-width: 0; }
    .control-label { font-size: 10px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; line-height: 1; white-space: nowrap; }
    .control-sub { margin-top: 3px; font-size: 8px; font-weight: 600; opacity: 0.72; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .controls-note { margin-top: 4px; font-size: 8px; line-height: 1.25; color: #333; }
    .foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; border-top: 1px solid #000; padding-top: 5px; font-size: 9px; font-weight: 600; color: #222; }
    @media (max-height: 440px) {
      .eink { padding: 8px 10px 7px; gap: 7px; }
      .top { padding-bottom: 5px; }
      .brand ha-icon { --mdc-icon-size: 21px; }
      .brand-title { font-size: 13px; }
      .brand-sub { font-size: 8px; }
      .clock-time { font-size: 17px; }
      .clock-date { font-size: 8px; margin-top: 3px; }
      .hero { padding: 7px 9px; gap: 9px; }
      .hero-icon { width: 35px; height: 35px; }
      .hero-icon ha-icon { --mdc-icon-size: 20px; }
      .hero-state { font-size: 22px; }
      .hero-desc { font-size: 9px; margin-top: 3px; }
      .hero-badge { font-size: 8px; padding: 3px 5px; }
      .lower { gap: 7px; }
      .box { padding: 6px 7px; }
      .box-title { font-size: 8px; margin-bottom: 4px; padding-bottom: 3px; }
      .box-title small { font-size: 8px; }
      .summary { gap: 4px; margin-bottom: 5px; }
      .summary-item { padding: 4px 5px; }
      .summary-value { font-size: 15px; }
      .summary-label { font-size: 7px; margin-top: 2px; }
      .open-title { font-size: 8px; margin-bottom: 2px; }
      .open-item { font-size: 9px; gap: 4px; }
      .open-empty { font-size: 10px; }
      .controls { gap: 4px; }
      .control { padding: 4px 5px; gap: 5px; }
      .control ha-icon { --mdc-icon-size: 14px; }
      .control-label { font-size: 9px; }
      .control-sub { font-size: 7px; margin-top: 2px; }
      .controls-note { font-size: 7px; }
      .foot { font-size: 8px; padding-top: 3px; }
    }
    @media (max-width: 560px) {
      .eink { padding: 7px; gap: 6px; }
      .hero-state { font-size: 20px; }
      .lower { grid-template-columns: 1fr; }
      .controls { flex-direction: row; flex-wrap: wrap; }
      .control { flex: 1 1 90px; }
      .foot { font-size: 8px; }
    }
  `;

  class AlarmEinkCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._built = false;
      this._sig = "";
      this._areasRequested = false;
      this._enabledModes = ["armed_night", "armed_vacation"];
      this._clockTimer = 0;
      this._root = null;
    }

    setConfig(config) {
      this._config = {
        entity: DEFAULT_ENTITY,
        status_entity: "sensor.alarmo_configured_sensors",
        ...(config || {}),
      };
      if (this._built) this._render();
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._built) {
        this._built = true;
        this.shadowRoot.innerHTML = `<style>${EINK_STYLES}</style><div class="eink"></div>`;
        this._root = this.shadowRoot.querySelector(".eink");
        this._startClock();
      }
      this._loadModes();
      const sig = this._signature();
      if (sig !== this._sig) this._render();
      else this._updateClock();
    }

    connectedCallback() {
      if (!this._built && this._hass) {
        this._built = true;
        this.shadowRoot.innerHTML = `<style>${EINK_STYLES}</style><div class="eink"></div>`;
        this._root = this.shadowRoot.querySelector(".eink");
        this._startClock();
      }
    }

    disconnectedCallback() {
      clearInterval(this._clockTimer);
      this._clockTimer = 0;
    }

    getCardSize() {
      return 8;
    }

    _entityId() {
      return this._config.entity || DEFAULT_ENTITY;
    }

    _tz() {
      return this._hass?.config?.time_zone || undefined;
    }

    _startClock() {
      clearInterval(this._clockTimer);
      this._clockTimer = setInterval(() => {
        if (this.isConnected) this._updateClock();
      }, 30000);
      this._updateClock();
    }

    _updateClock() {
      if (!this._root) return;
      const now = new Date();
      const time = this._root.querySelector("[data-clock-time]");
      const date = this._root.querySelector("[data-clock-date]");
      if (time) time.textContent = formatClock(now, this._tz());
      if (date) date.textContent = formatDate(now, this._tz());
      const updated = this._root.querySelector("[data-updated]");
      if (updated) updated.textContent = `Updated ${formatClock(now, this._tz())}`;
    }

    _loadModes() {
      if (this._areasRequested || !this._hass?.callWS) return;
      this._areasRequested = true;
      this._hass
        .callWS({ type: "alarmo/areas" })
        .then((areas) => {
          const enabled = [];
          for (const area of Object.values(areas || {})) {
            for (const entry of normalizedModes(area)) {
              if (entry.enabled && !enabled.includes(entry.key)) enabled.push(entry.key);
            }
          }
          if (enabled.length) {
            this._enabledModes = enabled;
            this._sig = "";
            if (this.isConnected) this._render();
          }
        })
        .catch(() => {
          // Fallback modes remain visible.
        });
    }

    _sensorSummary() {
      const hass = this._hass;
      const source = hass?.states?.[this._config.status_entity];
      const raw = Array.isArray(source?.attributes?.sensors) ? source.attributes.sensors : [];
      const items = [];
      for (const info of raw) {
        const entityId = info?.entity_id;
        if (!entityId) continue;
        const state = hass?.states?.[entityId];
        const name =
          state?.attributes?.friendly_name ||
          entityName(hass, entityId) ||
          entityId;
        const type = String(info?.type || "other").toLowerCase();
        items.push({ entityId, name, type, state });
      }
      const open = [];
      const motion = [];
      const unavailable = [];
      let doors = 0;
      let windows = 0;
      for (const item of items) {
        if (item.type === "door") doors += 1;
        if (item.type === "window") windows += 1;
        if (!item.state || ["unavailable", "unknown"].includes(item.state.state)) {
          unavailable.push(item);
        } else if (item.state.state === "on") {
          if (item.type === "motion") motion.push(item);
          else open.push(item);
        }
      }
      return { total: items.length, open, motion, unavailable, doors, windows };
    }

    _signature() {
      const state = this._hass?.states?.[this._entityId()];
      const summary = this._sensorSummary();
      return JSON.stringify({
        state: state?.state,
        changed: state?.last_changed,
        changedBy: state?.attributes?.changed_by,
        open: summary.open.map((item) => item.entityId),
        motion: summary.motion.map((item) => item.entityId),
        unavailable: summary.unavailable.map((item) => item.entityId),
        total: summary.total,
        doors: summary.doors,
        windows: summary.windows,
        modes: this._enabledModes,
      });
    }

    _render() {
      if (!this._root || !this._hass) return;
      const entityId = this._entityId();
      const stateObj = this._hass.states[entityId];
      if (!stateObj) {
        this._root.innerHTML = `<div class="foot">Alarm entity ${esc(entityId)} was not found.</div>`;
        this._sig = "";
        return;
      }
      const stateDef = ALARM_STATES[stateObj.state] || {
        label: String(stateObj.state || "Unknown").replace(/_/g, " "),
        description: "Alarm status",
        icon: "mdi:shield-outline",
        tone: "neutral",
        short: String(stateObj.state || "UNKNOWN").toUpperCase(),
      };
      const summary = this._sensorSummary();
      const armed = String(stateObj.state || "").startsWith("armed");
      const pending = ["arming", "pending"].includes(stateObj.state);
      const now = new Date();
      const changedBy = stateObj.attributes?.changed_by;
      const changedAt = stateObj.last_changed
        ? formatTime(new Date(stateObj.last_changed), this._tz())
        : "";
      const meta = [changedBy, changedAt].filter(Boolean).join(" · ");
      const shownOpen = summary.open.slice(0, 4);
      const moreOpen = summary.open.length - shownOpen.length;
      const openHtml = summary.open.length
        ? `<div class="open-title">Open now</div><div class="open-list">${shownOpen.map((item) => `<div class="open-item"><i></i><span>${esc(item.name)}</span></div>`).join("")}${moreOpen > 0 ? `<div class="open-item"><i></i><span>+${moreOpen} more</span></div>` : ""}</div>`
        : `<div class="open-title">Open now</div><div class="open-empty">All contacts closed${summary.motion.length ? ` · Motion: ${esc(this._shortList(summary.motion.map((item) => item.name)))}` : ""}</div>`;
      const modes = this._enabledModes
        .slice(0, 3)
        .map((key) => MODE_DEFS[key])
        .filter(Boolean);
      const controlDefs = [
        ...modes.map((mode) => ({
          label: `Arm ${mode.label}`,
          sub: mode.label === "Night" ? "Night perimeter" : mode.label === "Vacation" ? "Long absence" : mode.label,
          icon: mode.icon,
          active: stateObj.state === mode.key,
        })),
        {
          label: "Disarm",
          sub: "PIN required",
          icon: "mdi:shield-off-outline",
          active: stateObj.state === "disarmed" && !pending,
        },
      ];
      this._root.innerHTML = `
        <div class="top">
          <div class="brand">
            <ha-icon icon="mdi:shield-home"></ha-icon>
            <div><div class="brand-title">Home Security</div><div class="brand-sub">Alarm &amp; sensors</div></div>
          </div>
          <div class="clock"><div class="clock-time" data-clock-time></div><div class="clock-date" data-clock-date></div></div>
        </div>
        <section class="hero" data-armed="${armed}" data-tone="${esc(stateDef.tone || "neutral")}">
          <div class="hero-icon"><ha-icon icon="${esc(stateDef.icon)}"></ha-icon></div>
          <div class="hero-copy">
            <div class="hero-state">${esc(stateDef.short || stateDef.label.toUpperCase())}</div>
            <div class="hero-desc">${esc(stateDef.description)}${meta ? ` · ${esc(meta)}` : ""}</div>
          </div>
          <div class="hero-badge">${esc(armed ? "Armed" : stateObj.state === "triggered" ? "Alert" : stateObj.state === "disarmed" ? "Ready" : stateDef.label)}</div>
        </section>
        <div class="lower">
          <section class="box">
            <div class="box-title"><span>Security sensors</span><small>${summary.total} configured</small></div>
            <div class="summary">
              <div class="summary-item"><div class="summary-value">${summary.doors}</div><div class="summary-label">Doors</div></div>
              <div class="summary-item"><div class="summary-value">${summary.windows}</div><div class="summary-label">Windows</div></div>
              <div class="summary-item"><div class="summary-value">${summary.open.length}</div><div class="summary-label">Open now</div></div>
            </div>
            ${openHtml}
          </section>
          <section class="box">
            <div class="box-title"><span>Alarm controls</span><small>${stampSeconds(stateObj)}</small></div>
            <div class="controls">
              ${controlDefs.map((control) => `<div class="control" data-active="${control.active}"><ha-icon icon="${esc(control.icon)}"></ha-icon><div class="control-copy"><div class="control-label">${esc(control.label)}</div><div class="control-sub">${esc(control.sub)}</div></div></div>`).join("")}
            </div>
            <div class="controls-note">Arming requires the configured mode; disarming requires a user PIN.</div>
          </section>
        </div>
        <div class="foot"><span>Home security · 7.5&quot; e-paper</span><span data-updated>Updated ${esc(formatClock(now, this._tz()))}</span></div>
      `;
      this._updateClock();
      this._sig = this._signature();
    }

    _shortList(items, max = 2) {
      if (!items.length) return "";
      const shown = items.slice(0, max).join(", ");
      return items.length > max ? `${shown} +${items.length - max}` : shown;
    }
  }

  function stampSeconds(stateObj) {
    const delay = Number(stateObj?.attributes?.delay || 0);
    return delay > 0 ? `${Math.round(delay)}s` : "Ready";
  }

  if (!customElements.get(MANAGER_TAG)) customElements.define(MANAGER_TAG, AlarmoManagerCard);
  if (!customElements.get(EINK_TAG)) customElements.define(EINK_TAG, AlarmEinkCard);

  window.customCards = window.customCards || [];
  const registerCustomCard = (card) => {
    if (!window.customCards.some((item) => item.type === card.type)) {
      window.customCards.push(card);
    }
  };
  registerCustomCard({
    type: MANAGER_TAG,
    name: "Alarmo Manager",
    description: "Responsive Alarmo control, modes, sensors, and Alarmo settings.",
  });
  registerCustomCard({
    type: EINK_TAG,
    name: "Alarm E-Paper",
    description: "High-contrast alarm status panel sized for the Seeed reTerminal E1001.",
  });
})();
