/* Origami EcoFlow — River 3 Plus visual power-station card with pointer callouts. */
(() => {
  const esc = (x) =>
    String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const valid = (x) => x != null && !["unknown", "unavailable", "none", ""].includes(x);
  const num = (x) => (valid(x) && Number.isFinite(Number(x)) ? Number(x) : null);

  const fmtW = (value) => {
    if (value === null) return "—";
    const magnitude = Math.abs(value);
    if (magnitude < 0.05) return "0 W";
    const decimals = magnitude >= 100 ? 0 : 1;
    return `${value.toFixed(decimals)} W`;
  };

  const fmtPct = (value) => (value === null ? "—" : `${Math.round(Math.max(0, Math.min(100, value)))}%`);
  const fmtTemp = (value) => (value === null ? "—" : `${Math.round(value)} °C`);

  const fmtRuntime = (minutes) => {
    if (minutes === null || minutes < 0) return "—";
    const total = Math.round(minutes);
    if (total < 1) return "<1m";
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    if (hours < 1) return `${mins}m`;
    return mins ? `${hours}h ${mins}m` : `${hours}h`;
  };

  const STALE_MS = 5 * 60 * 1000;
  const flowDuration = (watts) => {
    const magnitude = Math.abs(watts ?? 0);
    if (magnitude < 0.05) return 1.15;
    return Math.max(0.35, Math.min(1.8, 1.8 - Math.log10(magnitude + 1) * 0.55));
  };

  const DEFS = (p) => `
    <defs>
      <linearGradient id="${p}-shell" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#666d72"/>
        <stop offset=".18" stop-color="#3c4247"/>
        <stop offset=".75" stop-color="#22262a"/>
        <stop offset="1" stop-color="#15181b"/>
      </linearGradient>
      <linearGradient id="${p}-front" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#202529"/>
        <stop offset=".45" stop-color="#111417"/>
        <stop offset="1" stop-color="#07090b"/>
      </linearGradient>
      <linearGradient id="${p}-band" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#303539"/>
        <stop offset="1" stop-color="#171a1d"/>
      </linearGradient>
      <linearGradient id="${p}-screen" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#071416"/>
        <stop offset="1" stop-color="#0b2422"/>
      </linearGradient>
    </defs>
  `;

  const DEVICE = (p) => `
    <g class="device">
      <ellipse cx="450" cy="373" rx="166" ry="11" fill="#000" opacity=".28"/>
      <rect x="312" y="366" width="22" height="7" rx="3" fill="#111416"/>
      <rect x="566" y="366" width="22" height="7" rx="3" fill="#111416"/>
      <rect x="292" y="126" width="316" height="242" rx="34" fill="url(#${p}-shell)" stroke="#7a8287" stroke-width="1.5"/>
      <path d="M326 132 H574" stroke="#c3cace" stroke-width="1" opacity=".18"/>
      <rect x="364" y="130" width="172" height="9" rx="4.5" fill="#171a1d" stroke="#555d62" stroke-width=".8" opacity=".9"/>
      <text x="450" y="155" text-anchor="middle" class="brand">ECOFLOW</text>

      <rect x="310" y="164" width="280" height="184" rx="22" fill="url(#${p}-front)" stroke="#5d666b" stroke-width="1.2"/>
      <rect x="310" y="300" width="280" height="48" rx="22" fill="url(#${p}-band)" stroke="#4e565b" stroke-width="1"/>
      <path d="M334 300 H566" stroke="#97a0a5" stroke-width=".8" opacity=".22"/>

      <g class="vent" stroke="#a8b0b4" stroke-width=".8" opacity=".28">
        <path d="M594 190 H603 M594 198 H603 M594 206 H603 M594 214 H603 M594 222 H603 M594 230 H603 M594 238 H603 M594 246 H603"/>
      </g>

      <g class="dc-port">
        <circle cx="356" cy="218" r="22" fill="#24292d" stroke="#7d8589" stroke-width="1.3"/>
        <circle cx="356" cy="218" r="15" fill="#171b1e" stroke="#454c51" stroke-width="1"/>
        <rect x="349" y="239" width="14" height="5" rx="2.5" fill="#3c4348" stroke="#60686d" stroke-width=".7"/>
      </g>

      <rect x="386" y="184" width="130" height="70" rx="10" fill="url(#${p}-screen)" stroke="#4a575b" stroke-width="1.1"/>
      <path class="screen-arc" d="M431 203 A25 25 0 0 0 431 237"/>
      <path class="screen-arc" d="M469 203 A25 25 0 0 1 469 237"/>
      <text x="396" y="198" class="screen-label">INPUT</text>
      <text x="396" y="214" class="screen-readout" data-field="display_input">—</text>
      <text x="450" y="198" text-anchor="middle" class="screen-mode" data-field="display_mode">--</text>
      <text x="450" y="227" text-anchor="middle" class="screen-value" data-field="display_charge">—</text>
      <text x="450" y="244" text-anchor="middle" class="screen-sub" data-field="display_sub">—</text>
      <text x="504" y="198" text-anchor="end" class="screen-label">OUTPUT</text>
      <text x="504" y="214" text-anchor="end" class="screen-readout" data-field="display_output">—</text>
      <circle cx="450" cy="291" r="1.6" fill="var(--state-color, var(--accent))" class="pulse-dot"/>

      <g class="usb-ports">
        <rect x="392" y="264" width="22" height="8" rx="2" fill="#171b1e" stroke="#7e878b" stroke-width=".9"/>
        <rect x="397" y="267" width="12" height="2" rx="1" fill="#566064"/>
        <rect x="441" y="265" width="18" height="7" rx="3.5" fill="#171b1e" stroke="#7e878b" stroke-width=".9"/>
        <rect x="445" y="268" width="10" height="1.5" rx=".75" fill="#566064"/>
        <rect x="486" y="264" width="22" height="8" rx="2" fill="#171b1e" stroke="#7e878b" stroke-width=".9"/>
        <rect x="491" y="267" width="12" height="2" rx="1" fill="#566064"/>
      </g>
      <text x="403" y="281" text-anchor="middle" class="device-label">USB-A</text>
      <text x="450" y="281" text-anchor="middle" class="device-label">USB-C 100W</text>
      <text x="497" y="281" text-anchor="middle" class="device-label">USB-A</text>

      <g class="ac-outlet">
        <rect x="534" y="186" width="44" height="60" rx="6" fill="#0d1012" stroke="#5c6569" stroke-width="1.1"/>
        <rect x="548" y="205" width="4" height="18" rx="1.6" fill="#030405" stroke="#2f3539" stroke-width=".6"/>
        <rect x="560" y="205" width="4" height="18" rx="1.6" fill="#030405" stroke="#2f3539" stroke-width=".6"/>
        <circle cx="556" cy="232" r="3.2" fill="#030405" stroke="#2f3539" stroke-width=".6"/>
      </g>

      <g class="buttons">
        <rect x="334" y="266" width="44" height="10" rx="5" fill="#262b2f" stroke="#798287" stroke-width=".9"/>
        <rect x="350" y="270" width="12" height="2" rx="1" fill="#5c9fe8" opacity=".75"/>
        <text x="356" y="287" text-anchor="middle" class="device-label">DC ON/OFF</text>

        <rect x="532" y="262" width="44" height="10" rx="5" fill="#262b2f" stroke="#798287" stroke-width=".9"/>
        <rect x="548" y="266" width="12" height="2" rx="1" fill="#5c9fe8" opacity=".75"/>
        <text x="554" y="285" text-anchor="middle" class="device-label">AC ON/OFF</text>

        <rect x="334" y="314" width="44" height="11" rx="5.5" fill="#252a2e" stroke="#6d767b" stroke-width=".9"/>
        <text x="356" y="338" text-anchor="middle" class="device-label">LIGHT</text>
      </g>

      <circle cx="450" cy="324" r="14" fill="#282d31" stroke="#7b8488" stroke-width="1.1"/>
      <path d="M450 317 V324" stroke="#bcc5c9" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M445 320 A7.5 7.5 0 1 0 455 320" fill="none" stroke="#bcc5c9" stroke-width="1.4" stroke-linecap="round"/>

      <rect x="334" y="342" width="232" height="6" rx="3" fill="#e0dccb" opacity=".32"/>
    </g>
  `;

  const LEADER = (flow, d, x, y, animated = false) => `
    <g class="leader" data-flow="${flow}">
      <path class="leader-line" d="${d}"/>
      ${animated ? `<path class="leader-flow" d="${d}"/>` : ""}
      <circle class="leader-dot" cx="${x}" cy="${y}" r="3.4"/>
    </g>
  `;

  const WIDE_SCENE = () => `
    <svg class="scene wide-svg" viewBox="0 0 900 460" role="group" aria-label="EcoFlow River 3 Plus power flow diagram">
      ${DEFS("w")}
      ${DEVICE("w")}
      <g class="leaders">
        ${LEADER("battery", "M268 102 L314 102 L386 200", 386, 200)}
        ${LEADER("input", "M268 308 L302 308", 302, 308, true)}
        ${LEADER("output", "M556 214 L602 102 L632 102", 556, 214, true)}
        ${LEADER("usb", "M497 268 L598 307 L632 307", 497, 268, true)}
        ${LEADER("thermal", "M450 384 L450 370", 450, 370)}
      </g>
      <g class="callouts">
        <g class="callout" data-callout="battery" transform="translate(22 44)">
          <rect class="callout-bg" width="246" height="116" rx="16"/>
          <text x="18" y="25" class="callout-eyebrow">BATTERY</text>
          <text x="18" y="59" class="callout-value" data-field="charge">—</text>
          <text x="18" y="84" class="callout-row" data-field="charge_status">Waiting</text>
          <text x="18" y="103" class="callout-row" data-field="discharge_time">Runtime —</text>
        </g>
        <g class="callout" data-callout="input" transform="translate(22 250)">
          <rect class="callout-bg" width="246" height="116" rx="16"/>
          <text x="18" y="25" class="callout-eyebrow">INPUT</text>
          <text x="18" y="59" class="callout-value" data-field="input_total">—</text>
          <text x="18" y="84" class="callout-row" data-field="input_ac">AC —</text>
          <text x="18" y="103" class="callout-row" data-field="input_solar">Solar / DC —</text>
        </g>
        <g class="callout" data-callout="output" transform="translate(632 44)">
          <rect class="callout-bg" width="246" height="116" rx="16"/>
          <text x="18" y="25" class="callout-eyebrow">OUTPUT</text>
          <text x="18" y="59" class="callout-value" data-field="output_total">—</text>
          <text x="18" y="84" class="callout-row" data-field="output_ac">AC —</text>
          <text x="18" y="103" class="callout-row" data-field="output_dc">DC —</text>
        </g>
        <g class="callout" data-callout="usb" transform="translate(632 250)">
          <rect class="callout-bg" width="246" height="116" rx="16"/>
          <text x="18" y="25" class="callout-eyebrow">USB OUTPUT</text>
          <text x="18" y="59" class="callout-value" data-field="usb_total">—</text>
          <text x="18" y="84" class="callout-row" data-field="usb_a">USB-A —</text>
          <text x="18" y="103" class="callout-row" data-field="usb_c">USB-C —</text>
        </g>
        <g class="callout" data-callout="thermal" transform="translate(290 384)">
          <rect class="callout-bg" width="320" height="56" rx="16"/>
          <text x="18" y="22" class="callout-eyebrow">THERMAL</text>
          <text x="18" y="43" class="callout-row" data-field="battery_temp">Battery —</text>
          <text x="168" y="43" class="callout-row" data-field="system_temp">System —</text>
        </g>
      </g>
    </svg>
  `;

  const COMPACT_CARD = (eyebrow, valueField, rowFields, callout) => `
    <article class="mcard" data-callout="${callout}">
      <div class="mcard-eyebrow">${esc(eyebrow)}</div>
      <div class="mcard-value" data-field="${valueField}">—</div>
      ${rowFields.map((field) => `<div class="mcard-row" data-field="${field}">—</div>`).join("")}
    </article>
  `;

  const COMPACT_SCENE = () => `
    <div class="compact-scene">
      <svg class="compact-device" viewBox="286 118 328 274" role="img" aria-label="EcoFlow River 3 Plus illustration">
        ${DEFS("c")}
        ${DEVICE("c")}
      </svg>
      <div class="mcard-grid">
        ${COMPACT_CARD("Battery", "charge", ["charge_status", "discharge_time"], "battery")}
        ${COMPACT_CARD("Input", "input_total", ["input_ac", "input_solar"], "input")}
        ${COMPACT_CARD("Output", "output_total", ["output_ac", "output_dc"], "output")}
        ${COMPACT_CARD("USB output", "usb_total", ["usb_a", "usb_c"], "usb")}
        <article class="mcard mcard-wide" data-callout="thermal">
          <div class="mcard-eyebrow">Thermal</div>
          <div class="mcard-thermal">
            <span data-field="battery_temp">Battery —</span>
            <span data-field="system_temp">System —</span>
          </div>
        </article>
      </div>
    </div>
  `;

  const CSS = `
    :host {
      display: block;
      min-width: 0;
      container-type: inline-size;
      color-scheme: var(--paper-color-scheme, light dark);
      color: var(--paper-ink, var(--primary-text-color));
      font-family: inherit;
      --ink: var(--paper-ink, var(--primary-text-color));
      --muted: var(--paper-muted, var(--secondary-text-color));
      --accent: var(--paper-accent, var(--primary-color));
      --surface: var(--paper-surface, var(--card-background-color));
      --line: var(--paper-line, var(--divider-color));
      --callout-bg: color-mix(in srgb, var(--ink) 4%, var(--surface));
      --ok: light-dark(#286b45, #b1d0a1);
      --warm: light-dark(#865419, #edba76);
      --danger: light-dark(#a7312f, #f2a49b);
      --flow-input: light-dark(#0a84ff, #64d2ff);
      --flow-output: light-dark(#d97706, #ff9f0a);
      --flow-usb: light-dark(#0f766e, #5eead4);
      --flow-battery: light-dark(#248a3d, #34c759);
    }
    ha-card {
      display: grid;
      gap: 10px;
      padding: 0;
      border: 0;
      background: transparent;
      box-shadow: none;
      color: var(--ink);
      font: inherit;
    }
    .panel {
      display: grid;
      gap: 10px;
      min-width: 0;
      padding: 14px 16px 12px;
      overflow: hidden;
      border: 1px solid var(--line);
      border-radius: 20px;
      background: var(--surface);
      box-sizing: border-box;
      transition: border-color .2s ease;
    }
    .panel[data-tone="ok"] { --state-color: var(--ok); }
    .panel[data-tone="warm"] { --state-color: var(--warm); }
    .panel[data-tone="bad"] { --state-color: var(--danger); border-color: color-mix(in srgb, var(--danger) 35%, var(--line)); }
    .panel[data-tone="muted"] { --state-color: var(--muted); }
    .panel[data-state="stale"] { border-color: color-mix(in srgb, var(--muted) 35%, var(--line)); }
    .panel[data-state="stale"] .wide-scene,
    .panel[data-state="stale"] .compact-scene { opacity: .72; }
    .hero-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px 12px;
      min-width: 0;
    }
    .hero-copy { min-width: 0; }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: 0 0 auto;
      padding: 4px 9px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--callout-bg);
      color: var(--muted);
      font-size: 10px;
      font-weight: 750;
      letter-spacing: .06em;
      line-height: 1.2;
      white-space: nowrap;
    }
    .status-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
      box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 16%, transparent);
    }
    .status-pill[data-tone="ok"] { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 36%, var(--line)); }
    .status-pill[data-tone="warm"] { color: var(--warm); border-color: color-mix(in srgb, var(--warm) 36%, var(--line)); }
    .status-pill[data-tone="bad"] { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 36%, var(--line)); }
    .hero-copy small {
      display: block;
      color: var(--muted);
      font-size: 11px;
      font-weight: 650;
      letter-spacing: .04em;
      line-height: 1.2;
      text-transform: uppercase;
    }
    .headline {
      margin: 3px 0 0;
      font-size: clamp(20px, 2.6vw, 25px);
      font-weight: 750;
      letter-spacing: -.03em;
      line-height: 1.12;
      color: var(--ink);
      overflow-wrap: anywhere;
    }
    .headline[data-tone="ok"] { color: var(--ok); }
    .headline[data-tone="warm"] { color: var(--warm); }
    .headline[data-tone="bad"] { color: var(--danger); }
    .headline[data-tone="muted"] { color: var(--muted); }
    .desc {
      margin-top: 4px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.35;
      overflow-wrap: anywhere;
    }
    .wide-scene { display: block; min-width: 0; }
    .compact-scene { display: none; }
    svg {
      display: block;
      width: 100%;
      height: auto;
      font-family: inherit;
      overflow: visible;
    }
    .scene { color: var(--ink); }
    .scene text, .compact-device text { pointer-events: none; }
    .brand {
      fill: #b0b8bc;
      font-size: 6px;
      font-weight: 700;
      letter-spacing: 2.2px;
    }
    .screen-label {
      fill: #6fa8a3;
      font-size: 4.8px;
      font-weight: 700;
      letter-spacing: .4px;
    }
    .screen-readout {
      fill: #b7e3dd;
      font-size: 8.5px;
      font-weight: 750;
      font-variant-numeric: tabular-nums;
    }
    .screen-mode {
      fill: var(--state-color, #8fd7cd);
      font-size: 5.2px;
      font-weight: 750;
      letter-spacing: .6px;
    }
    .screen-value {
      fill: #c9f1e6;
      font-size: 21px;
      font-weight: 750;
      letter-spacing: -.03em;
    }
    .screen-arc {
      fill: none;
      stroke: var(--flow-battery);
      stroke-width: 1.2;
      opacity: .55;
    }
    .screen-sub {
      fill: #8fcbc4;
      font-size: 6.5px;
      font-weight: 650;
      letter-spacing: .1px;
    }
    .device-label {
      fill: #7f8b8f;
      font-size: 3.8px;
      font-weight: 650;
      letter-spacing: .15px;
    }
    .pulse-dot {
      fill: var(--state-color, var(--accent));
      animation: dotPulse 2.6s ease-in-out infinite;
      transform-box: fill-box;
      transform-origin: center;
    }
    .leader-line {
      fill: none;
      stroke: var(--line);
      stroke-width: 1.4;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .leader-flow {
      fill: none;
      stroke: var(--accent);
      stroke-width: 2;
      stroke-linecap: round;
      stroke-dasharray: 2 8;
      opacity: 0;
    }
    .leader-dot {
      fill: var(--surface);
      stroke: var(--line);
      stroke-width: 1.4;
    }
    .leader.active .leader-dot { fill: var(--accent); stroke: var(--accent); }
    .leader.active .leader-flow {
      opacity: 1;
      animation: leaderFlow var(--flow-duration, 1.15s) linear infinite;
    }
    .leader[data-flow="battery"].active .leader-dot { fill: var(--flow-battery); stroke: var(--flow-battery); }
    .leader[data-flow="input"].active .leader-dot { fill: var(--flow-input); stroke: var(--flow-input); }
    .leader[data-flow="output"].active .leader-dot { fill: var(--flow-output); stroke: var(--flow-output); }
    .leader[data-flow="usb"].active .leader-dot { fill: var(--flow-usb); stroke: var(--flow-usb); }
    .leader[data-flow="input"].active .leader-flow { stroke: var(--flow-input); }
    .leader[data-flow="output"].active .leader-flow { stroke: var(--flow-output); }
    .leader[data-flow="usb"].active .leader-flow { stroke: var(--flow-usb); }
    .clickable { cursor: pointer; outline: none; }
    .callout-bg {
      fill: var(--callout-bg);
      stroke: var(--line);
      stroke-width: 1;
      transition: stroke .15s ease, fill .15s ease;
    }
    .clickable:hover .callout-bg,
    .clickable:focus-visible .callout-bg {
      stroke: var(--accent);
      stroke-width: 1.4;
    }
    .callout-eyebrow {
      fill: var(--muted);
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 1.4px;
    }
    .callout-value {
      fill: var(--ink);
      font-size: 26px;
      font-weight: 750;
      letter-spacing: -.03em;
      font-variant-numeric: tabular-nums;
    }
    .callout-row {
      fill: var(--muted);
      font-size: 11.5px;
      font-weight: 550;
      font-variant-numeric: tabular-nums;
    }
    .mcard-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .mcard {
      display: grid;
      gap: 4px;
      min-width: 0;
      padding: 10px 11px;
      border: 1px solid var(--line);
      border-radius: 15px;
      background: var(--callout-bg);
      box-sizing: border-box;
      transition: border-color .15s ease, background .15s ease;
    }
    .mcard.clickable:hover,
    .mcard.clickable:focus-visible {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 6%, var(--callout-bg));
    }
    .mcard-wide { grid-column: 1 / -1; }
    .mcard-eyebrow {
      color: var(--muted);
      font-size: 9px;
      font-weight: 700;
      letter-spacing: .12em;
      text-transform: uppercase;
    }
    .mcard-value {
      color: var(--ink);
      font-size: 23px;
      font-weight: 750;
      letter-spacing: -.03em;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
    }
    .mcard-row {
      color: var(--muted);
      font-size: 12px;
      font-weight: 550;
      line-height: 1.25;
      font-variant-numeric: tabular-nums;
    }
    .mcard-thermal {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 16px;
      color: var(--muted);
      font-size: 12px;
      font-weight: 550;
    }
    .compact-device {
      width: min(100%, 280px);
      margin: 0 auto;
    }
    @container (max-width: 760px) {
      .wide-scene { display: none; }
      .compact-scene { display: grid; gap: 10px; }
    }
    @container (max-width: 340px) {
      .panel { padding: 12px; }
      .mcard-value { font-size: 20px; }
    }
    @keyframes leaderFlow { to { stroke-dashoffset: -10; } }
    @keyframes dotPulse {
      0%, 100% { opacity: .35; transform: scale(.85); }
      50% { opacity: 1; transform: scale(1.15); }
    }
    @media (prefers-reduced-motion: reduce) {
      .pulse-dot, .leader-flow { animation: none !important; }
    }
    .panel[data-state="stale"] .pulse-dot { animation: none; opacity: .4; }
  `;

  const FIELD_KEYS = [
    "charge",
    "charge_time",
    "discharge_time",
    "output_power",
    "input_power",
    "ac_input_power",
    "solar_input_power",
    "ac_output_power",
    "dc_output_power",
    "usb_a_output_power",
    "usb_c_output_power",
    "battery_temperature",
    "system_temperature",
  ];

  class OrigamiEcoFlowCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._sig = "";
      this._built = false;
      this._staleTimer = null;
    }

    connectedCallback() {
      if (this._staleTimer) clearInterval(this._staleTimer);
      this._staleTimer = setInterval(() => this._sync(), 30000);
    }

    disconnectedCallback() {
      if (this._staleTimer) {
        clearInterval(this._staleTimer);
        this._staleTimer = null;
      }
    }

    setConfig(config) {
      if (!config || typeof config !== "object") throw new Error("Invalid configuration");
      const prefix = config.prefix || "ecoflow_river_3_plus";
      const custom = config.entities || {};
      const make = (key, domain, suffix) => custom[key] || `${domain}.${prefix}_${suffix}`;
      this._config = {
        title: config.title || "EcoFlow River 3 Plus",
        entities: {
          charge: make("charge", "sensor", "charge_level"),
          charge_time: make("charge_time", "sensor", "charge_time_remaining"),
          discharge_time: make("discharge_time", "sensor", "discharge_time_remaining"),
          output_power: make("output_power", "sensor", "output_power"),
          input_power: make("input_power", "sensor", "input_power"),
          ac_input_power: make("ac_input_power", "sensor", "ac_input_power"),
          solar_input_power: make("solar_input_power", "sensor", "solar_dc_input_power"),
          ac_output_power: make("ac_output_power", "sensor", "ac_output_power"),
          dc_output_power: make("dc_output_power", "sensor", "dc_output_power"),
          usb_a_output_power: make("usb_a_output_power", "sensor", "usb_a_output_power"),
          usb_c_output_power: make("usb_c_output_power", "sensor", "usb_c_output_power"),
          battery_temperature: make("battery_temperature", "sensor", "battery_temperature"),
          system_temperature: make("system_temperature", "sensor", "system_temperature"),
          ac_input_active: make("ac_input_active", "binary_sensor", "ac_input_active"),
        },
      };
      this._sig = "";
      this._renderShell();
    }

    set hass(hass) {
      this._hass = hass;
      if (this._config) this._sync();
    }

    getCardSize() {
      return 9;
    }

    _renderShell() {
      const style = document.createElement("style");
      style.textContent = CSS;
      const card = document.createElement("ha-card");
      card.innerHTML = `
        <section class="panel" data-state="empty" data-tone="muted" aria-label="${esc(this._config.title)}">
          <div class="hero-head">
            <div class="hero-copy">
              <small>EcoFlow · River 3 Plus</small>
              <h2 class="headline" data-field="headline" data-tone="muted">Waiting for telemetry</h2>
              <div class="desc" data-field="subtitle">River 3 Plus</div>
            </div>
            <div class="status-pill" data-field="status_pill" data-tone="muted">
              <span class="status-dot"></span>
              <span data-field="status_label">WAITING</span>
            </div>
          </div>
          <div class="wide-scene">${WIDE_SCENE()}</div>
          ${COMPACT_SCENE()}
        </section>
      `;
      this.shadowRoot.replaceChildren(style, card);
      this._built = true;
      this._card = card;
      this._bindInteractions();
      if (this._hass) this._sync();
    }

    _bindInteractions() {
      const entities = {
        battery: this._config.entities.charge,
        input: this._config.entities.input_power,
        output: this._config.entities.output_power,
        usb: this._config.entities.usb_c_output_power,
        thermal: this._config.entities.battery_temperature,
      };
      const labels = {
        battery: "Battery details",
        input: "Input power details",
        output: "Output power details",
        usb: "USB output details",
        thermal: "Temperature details",
      };
      for (const node of this.shadowRoot.querySelectorAll("[data-callout]")) {
        const key = node.dataset.callout;
        node.classList.add("clickable");
        node.setAttribute("role", "button");
        node.setAttribute("tabindex", "0");
        node.setAttribute("aria-label", labels[key] || "Details");
        if (entities[key]) node.dataset.entity = entities[key];
      }
      this._card.addEventListener("click", (event) => {
        const target = event.target?.closest?.("[data-callout]");
        if (target?.dataset.entity) this._moreInfo(target.dataset.entity);
      });
      this._card.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const target = event.target?.closest?.("[data-callout]");
        if (!target?.dataset.entity) return;
        event.preventDefault();
        this._moreInfo(target.dataset.entity);
      });
    }

    _moreInfo(entityId) {
      if (!entityId) return;
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          detail: { entityId },
          bubbles: true,
          composed: true,
        }),
      );
    }

    _entityStates() {
      const entities = this._config.entities;
      const out = {};
      for (const key of [...FIELD_KEYS, "ac_input_active"]) {
        const state = this._hass?.states?.[entities[key]];
        out[key] = state
          ? {
              state: state.state,
              attributes: state.attributes || {},
              last_updated: state.last_updated || null,
              last_reported: state.last_reported || null,
            }
          : null;
      }
      return out;
    }

    _lastReportMs(states) {
      let latest = 0;
      for (const state of Object.values(states)) {
        if (!state) continue;
        const timestamp = state.last_reported || state.last_updated;
        if (!timestamp) continue;
        const ms = new Date(timestamp).getTime();
        if (Number.isFinite(ms) && ms > latest) latest = ms;
      }
      return latest || null;
    }

    _freshness(states) {
      const latest = this._lastReportMs(states);
      if (latest === null) return "";
      const minutes = Math.max(0, Math.round((Date.now() - latest) / 60000));
      if (minutes < 1) return "just now";
      if (minutes < 60) return `${minutes}m ago`;
      const hours = Math.floor(minutes / 60);
      const rem = minutes % 60;
      return rem ? `${hours}h ${rem}m ago` : `${hours}h ago`;
    }

    _isStale(states) {
      const latest = this._lastReportMs(states);
      return latest !== null && Date.now() - latest > STALE_MS;
    }

    _sync() {
      if (!this._hass || !this._built) return;
      const states = this._entityStates();
      const stale = this._isStale(states);
      const freshness = this._freshness(states);
      const sig = `${[...FIELD_KEYS, "ac_input_active"]
        .map((key) => states[key]?.state ?? "")
        .join("|")}|${stale ? `stale:${freshness}` : "fresh"}`;
      if (sig === this._sig) return;
      this._sig = sig;
      this._update(states, freshness, stale);
    }

    _setField(field, text) {
      for (const node of this.shadowRoot.querySelectorAll(`[data-field="${field}"]`)) {
        node.textContent = text;
      }
    }

    _update(states, freshness = "", stale = false) {
      const value = (key) => {
        const state = states[key]?.state;
        if (state === "on") return 1;
        if (state === "off") return 0;
        return num(state);
      };

      const charge = value("charge");
      const chargeTime = value("charge_time");
      const discharge = value("discharge_time");
      const output = value("output_power");
      const input = value("input_power");
      const acInput = value("ac_input_power");
      const solarInput = value("solar_input_power");
      const acOutput = value("ac_output_power");
      const dcOutput = value("dc_output_power");
      const usbA = value("usb_a_output_power");
      const usbC = value("usb_c_output_power");
      const batteryTemp = value("battery_temperature");
      const systemTemp = value("system_temperature");
      const acActive = states.ac_input_active?.state === "on";
      const hasData = charge !== null || input !== null || output !== null;
      const live = hasData && !stale;
      const charging = acActive && chargeTime !== null && (charge === null || charge < 100);
      const lowBattery = charge !== null && charge < 20 && !acActive;
      const usbTotal = usbA !== null || usbC !== null ? (usbA ?? 0) + (usbC ?? 0) : null;

      const headline = !live
        ? stale
          ? "Telemetry Stale"
          : "Waiting for telemetry"
        : charging
          ? "Charging"
          : lowBattery
            ? "Low Battery"
            : acActive
              ? "On AC Power"
              : "On Battery";
      const tone = !live ? "muted" : charging ? "ok" : lowBattery ? "bad" : acActive ? "ok" : "warm";
      const statusLabel = !live ? (stale ? "STALE" : "WAITING") : charging ? "CHARGING" : lowBattery ? "LOW" : acActive ? "AC" : "BATTERY";
      const statusTone = !live ? "muted" : charging ? "ok" : lowBattery ? "bad" : acActive ? "ok" : "warm";
      const runtime = fmtRuntime(discharge);
      const chargeRuntime = chargeTime !== null ? fmtRuntime(chargeTime) : null;
      const activeTimeText = acActive && chargeRuntime ? `Full in ${chargeRuntime}` : `Runtime ${runtime}`;
      const batterySubtitle = acActive && chargeRuntime
        ? `Battery ${fmtPct(charge)} · Full in ${chargeRuntime}`
        : `Battery ${fmtPct(charge)} · Runtime ${runtime}`;
      const subtitle = stale
        ? `Telemetry stale · Last report ${freshness || "unknown"}`
        : charge !== null
          ? batterySubtitle
          : "Telemetry unavailable";
      const statusRow = stale
        ? "Telemetry stale"
        : !hasData
          ? "Waiting for telemetry"
          : charging
            ? "Charging"
            : lowBattery
              ? "Low Battery"
              : acActive
                ? "On AC Power"
                : "On Battery";

      this._setField("headline", headline);
      for (const node of this.shadowRoot.querySelectorAll('[data-field="headline"]')) {
        node.dataset.tone = tone;
      }
      this._setField("status_label", statusLabel);
      for (const node of this.shadowRoot.querySelectorAll('[data-field="status_pill"]')) {
        node.dataset.tone = statusTone;
        node.setAttribute("title", stale ? `Last report ${freshness || "unknown"}` : `Updated ${freshness || "just now"}`);
      }
      const panel = this.shadowRoot.querySelector(".panel");
      if (panel) {
        panel.dataset.state = stale ? "stale" : live ? "live" : "empty";
        panel.dataset.tone = tone;
      }
      this._setField("subtitle", subtitle);
      this._setField("charge", fmtPct(charge));
      this._setField("charge_status", statusRow);
      this._setField("discharge_time", activeTimeText);
      this._setField("input_total", fmtW(input));
      this._setField("input_ac", `AC ${fmtW(acInput)}`);
      this._setField("input_solar", `Solar / DC ${fmtW(solarInput)}`);
      this._setField("output_total", fmtW(output));
      this._setField("output_ac", `AC ${fmtW(acOutput)}`);
      this._setField("output_dc", `DC ${fmtW(dcOutput)}`);
      this._setField("usb_total", fmtW(usbTotal));
      this._setField("usb_a", `USB-A ${fmtW(usbA)}`);
      this._setField("usb_c", `USB-C ${fmtW(usbC)}`);
      this._setField("battery_temp", `Battery ${fmtTemp(batteryTemp)}`);
      this._setField("system_temp", `System ${fmtTemp(systemTemp)}`);
      this._setField("display_input", fmtW(input));
      this._setField("display_output", fmtW(output));
      this._setField("display_charge", fmtPct(charge));
      this._setField("display_mode", stale ? "--" : hasData ? (charging ? "CHG" : acActive ? "AC" : "BAT") : "--");
      this._setField("display_sub", stale ? "STALE" : activeTimeText);

      const active = {
        battery: live && charge !== null,
        input: live && ((input ?? 0) > 0.05 || acActive),
        output: live && (output ?? 0) > 0.05,
        usb: live && (usbTotal ?? 0) > 0.05,
        thermal: live && (batteryTemp !== null || systemTemp !== null),
      };
      const activeWatts = {
        input: input ?? acInput,
        output,
        usb: usbTotal,
      };
      for (const leader of this.shadowRoot.querySelectorAll(".leader")) {
        const flow = leader.dataset.flow;
        const on = !!active[flow];
        leader.classList.toggle("active", on);
        const watts = activeWatts[flow];
        if (on && watts !== null && watts !== undefined) {
          leader.style.setProperty("--flow-duration", `${flowDuration(watts).toFixed(2)}s`);
        } else {
          leader.style.removeProperty("--flow-duration");
        }
      }

      const calloutLabels = {
        battery: `Battery details, ${fmtPct(charge)} charge${statusRow ? `, ${statusRow}` : ""}`,
        input: `Input power details, ${fmtW(input)}`,
        output: `Output power details, ${fmtW(output)}`,
        usb: `USB output details, ${fmtW(usbTotal)}`,
        thermal: `Temperature details, battery ${fmtTemp(batteryTemp)}, system ${fmtTemp(systemTemp)}`,
      };
      for (const node of this.shadowRoot.querySelectorAll("[data-callout]")) {
        node.setAttribute("aria-label", calloutLabels[node.dataset.callout] || "Details");
      }

      if (this._card) {
        this._card.setAttribute(
          "aria-label",
          `EcoFlow River 3 Plus: ${headline}, ${fmtPct(charge)} charge, ${fmtW(input)} input, ${fmtW(output)} output`,
        );
      }
    }
  }

  if (!customElements.get("origami-ecoflow-card")) {
    customElements.define("origami-ecoflow-card", OrigamiEcoFlowCard);
  }
  window.customCards = window.customCards || [];
  if (!window.customCards.some((card) => card.type === "origami-ecoflow-card")) {
    window.customCards.push({
      type: "origami-ecoflow-card",
      name: "Origami EcoFlow",
      description: "EcoFlow River 3 Plus illustration with pointer callouts for battery, inputs and outputs",
    });
  }
})();
