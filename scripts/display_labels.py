#!/usr/bin/env python3
"""Generate short display labels for Home Assistant entities and devices.

The script reads the live registries from Home Assistant's ``.storage`` directory,
strips redundant floor/area prefixes from device and entity labels, and writes a
JSON mapping served to the Veda custom cards. The underlying Home Assistant
names are never changed, so this can be re-run safely after adding rooms or
devices.

Run inside the Home Assistant container::

    python3 /config/scripts/display_labels.py

Output::

    /config/www/community/shared/display_labels.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

DEFAULT_CONFIG_DIR = Path(os.environ.get("HA_CONFIG_DIR", "/config"))
OUTPUT_RELATIVE = Path("www/community/shared/display_labels.json")

# Names where shortening would hide what the device actually is.
KEEP_NAMES = {
    "Garage Door Opener",
}

# Functional prefixes for merged areas whose devices keep zone-specific names.
AREA_PREFIX_ALIASES = {
    "Kitchen & Dining": ("Dining Room", "Kitchen"),
}

MYSA_RE = re.compile(r"\s+MYSA(?:\s+BB)?\s+V\d+\s*$", re.IGNORECASE)
AC_RE = re.compile(
    r"\s+(?:[A-Z0-9_-]*\d[A-Z0-9_-]*\s+)?Air Conditioner\s*$",
    re.IGNORECASE,
)


def normalize_name(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def area_short_name(name: Any) -> str:
    return re.sub(r"\s*\[[^\]]+\]\s*$", "", normalize_name(name)).strip()


def compact_model_name(name: str) -> str:
    """Collapse known verbose model suffixes while preserving room prefixes."""
    name = MYSA_RE.sub(" Mysa", name)
    name = AC_RE.sub(" AC", name)
    return normalize_name(name)


def strip_prefix(name: str, prefix: str) -> str | None:
    if not prefix:
        return None
    escaped = re.escape(prefix)
    match = re.match(rf"^{escaped}[\s\-:]+", name, re.IGNORECASE)
    if not match:
        return None
    rest = name[match.end() :].strip()
    return rest or None


def clean_label(name: Any, area_name: Any = "", floor_name: Any = "") -> str:
    """Shorten a name by removing its floor/area prefix for room-grouped cards."""
    original = normalize_name(name)
    if not original:
        return ""
    compacted = compact_model_name(original)
    if compacted in KEEP_NAMES:
        return compacted

    short_area = area_short_name(area_name)
    floor = normalize_name(floor_name)
    if not short_area and not floor:
        return compacted

    candidates: list[str] = []
    if floor and short_area:
        candidates.append(f"{floor} {short_area}")
    if short_area:
        candidates.append(short_area)
        candidates.extend(AREA_PREFIX_ALIASES.get(short_area, ()))
    if floor and short_area:
        candidates.append(f"{floor} Floor {short_area}")

    for prefix in sorted({prefix for prefix in candidates if prefix}, key=len, reverse=True):
        rest = strip_prefix(compacted, prefix)
        if rest:
            return rest

    floor_prefixes = [floor] if floor else []
    if floor.casefold() == "ground":
        floor_prefixes.append("Lower")
    for prefix in floor_prefixes:
        rest = strip_prefix(compacted, prefix)
        if rest:
            return rest

    return compacted


def _load_storage(config_dir: Path, name: str) -> dict[str, Any]:
    path = config_dir / ".storage" / name
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise SystemExit(
            f"Missing Home Assistant registry: {path}. "
            "Run this script inside the Home Assistant container."
        ) from None
    except json.JSONDecodeError as err:
        raise SystemExit(f"Could not parse {path}: {err}") from None
    if not isinstance(data, dict) or not isinstance(data.get("data"), dict):
        raise SystemExit(f"Unexpected registry shape: {path}")
    return data["data"]


def _entity_name(ent: dict[str, Any], dev: dict[str, Any] | None) -> str:
    dev_raw = normalize_name((dev or {}).get("name_by_user") or (dev or {}).get("name") or "")
    ent_name = normalize_name(ent.get("name") or ent.get("original_name") or "")
    if dev_raw:
        if not ent_name:
            return dev_raw
        if ent_name.casefold() == dev_raw.casefold():
            return dev_raw
        if ent_name.casefold().startswith(f"{dev_raw.casefold()} "):
            return ent_name
        if ent_name.casefold() not in dev_raw.casefold():
            return f"{dev_raw} {ent_name}"
        return dev_raw
    return ent_name


def build_labels(config_dir: Path) -> dict[str, Any]:
    entity_data = _load_storage(config_dir, "core.entity_registry")
    device_data = _load_storage(config_dir, "core.device_registry")
    area_data = _load_storage(config_dir, "core.area_registry")
    floor_data = _load_storage(config_dir, "core.floor_registry")

    areas = {a["id"]: a for a in area_data.get("areas", []) if a.get("id")}
    floors = {f["floor_id"]: f for f in floor_data.get("floors", []) if f.get("floor_id")}
    devices = {d["id"]: d for d in device_data.get("devices", []) if d.get("id")}

    def location(area_id: str | None) -> tuple[str, str]:
        area = areas.get(area_id or "")
        if not area:
            return "", ""
        floor = floors.get(area.get("floor_id") or "")
        return area.get("name", ""), (floor or {}).get("name", "")

    device_labels: dict[str, str] = {}
    for device_id, dev in sorted(devices.items()):
        raw = normalize_name(dev.get("name_by_user") or dev.get("name") or "")
        if not raw:
            continue
        area_name, floor_name = location(dev.get("area_id"))
        device_labels[device_id] = clean_label(raw, area_name, floor_name)

    entity_labels: dict[str, str] = {}
    for ent in sorted(entity_data.get("entities", []), key=lambda item: item.get("entity_id", "")):
        entity_id = ent.get("entity_id")
        if not entity_id or ent.get("disabled_by") or ent.get("hidden_by") not in (None, "integration"):
            continue
        dev = devices.get(ent.get("device_id") or "")
        area_id = ent.get("area_id") or (dev or {}).get("area_id")
        area_name, floor_name = location(area_id)
        raw = _entity_name(ent, dev)
        if not raw:
            raw = entity_id
        if dev and dev.get("id") in device_labels:
            dev_label = device_labels[dev["id"]]
            dev_raw = normalize_name(dev.get("name_by_user") or dev.get("name") or "")
            ent_name = normalize_name(ent.get("name") or ent.get("original_name") or "")
            short_area = area_short_name(area_name)
            if short_area and ent_name.casefold().startswith(f"{short_area.casefold()} "):
                label = clean_label(ent_name, area_name, floor_name)
            elif not ent_name or ent_name.casefold() == dev_raw.casefold():
                label = dev_label
            elif ent_name.casefold().startswith(f"{dev_raw.casefold()} "):
                label = clean_label(ent_name, area_name, floor_name)
            elif ent_name.casefold() in dev_raw.casefold():
                label = dev_label
            else:
                label = normalize_name(f"{dev_label} {compact_model_name(ent_name)}")
        else:
            label = clean_label(raw, area_name, floor_name)
        entity_labels[entity_id] = label or raw

    return {
        "version": 1,
        "devices": device_labels,
        "entities": entity_labels,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--config-dir",
        type=Path,
        default=DEFAULT_CONFIG_DIR,
        help="Home Assistant config directory (default: /config)",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Output JSON path (default: <config-dir>/www/community/shared/display_labels.json)",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Exit non-zero if the generated output differs from the existing file",
    )
    args = parser.parse_args()
    output = args.output or (args.config_dir / OUTPUT_RELATIVE)
    data = build_labels(args.config_dir)
    text = json.dumps(data, indent=2, sort_keys=True, ensure_ascii=False) + "\n"

    if args.check:
        existing = output.read_text(encoding="utf-8") if output.exists() else None
        if existing != text:
            print(f"Display labels are out of date: {output}", file=sys.stderr)
            return 1
        print(
            f"Display labels are up to date: {len(data['devices'])} devices, "
            f"{len(data['entities'])} entities"
        )
        return 0

    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(text, encoding="utf-8")
    output.chmod(0o644)
    print(
        f"Wrote {len(data['devices'])} device labels and "
        f"{len(data['entities'])} entity labels to {output}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
