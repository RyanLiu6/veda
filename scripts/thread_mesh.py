#!/usr/bin/env python3
"""Publish the OpenThread mesh topology with Matter node identities for HA.

Runs inside the Home Assistant container from a command_line sensor. It reads
the board's Live Topology endpoint, maps Thread nodes to Matter nodes using the
Matter Server's operational IPv6 addresses, and emits compact JSON.
"""

from __future__ import annotations

import argparse
import asyncio
import copy
import ipaddress
import json
import re
import sys
import time
from pathlib import Path
from typing import Any

import aiohttp
import websockets

STORAGE_DIR = Path("/config/.storage")
TOPOLOGY_CACHE = STORAGE_DIR / "thread_mesh_last_good.json"
HTTP_TIMEOUT = 8
WS_TIMEOUT = 8

MATTER_NODE_ID_RE = re.compile(
    r"^deviceid_[0-9A-Fa-f]+-([0-9A-Fa-f]{16})-MatterNodeDevice$"
)
THREAD_ROLE_ENTITY_RE = re.compile(r"_thread_routing_role(?:_\d+)?$")


def read_config_entries() -> list[dict[str, Any]]:
    try:
        raw = json.loads((STORAGE_DIR / "core.config_entries").read_text())
    except Exception:
        return []
    return list(raw.get("data", {}).get("entries", []))


def registered_thread_devices() -> list[dict[str, Any]]:
    """Return Matter-node Thread devices known to Home Assistant.

    The OpenThread topology only lists nodes currently attached to the mesh.
    Reading the HA device/entity registries lets us surface registered Thread
    devices that have dropped off as offline nodes in the dashboard.
    """
    try:
        entity_raw = json.loads(
            (STORAGE_DIR / "core.entity_registry").read_text()
        )
        device_raw = json.loads(
            (STORAGE_DIR / "core.device_registry").read_text()
        )
    except Exception:
        return []
    devices = {
        device.get("id"): device
        for device in device_raw.get("data", {}).get("devices", [])
        if device.get("id")
    }
    found: dict[int, dict[str, Any]] = {}
    for entity in entity_raw.get("data", {}).get("entities", []):
        entity_id = str(entity.get("entity_id") or "")
        if not THREAD_ROLE_ENTITY_RE.search(entity_id):
            continue
        device = devices.get(entity.get("device_id"))
        if not device:
            continue
        matter_node_id = None
        for identifier in device.get("identifiers") or []:
            value = (
                identifier[1]
                if isinstance(identifier, (list, tuple))
                else identifier
            )
            match = MATTER_NODE_ID_RE.match(str(value or ""))
            if match:
                matter_node_id = int(match.group(1), 16)
                break
        if matter_node_id is None:
            continue
        name = (
            device.get("name_by_user")
            or device.get("name")
            or f"Matter node {matter_node_id}"
        )
        found.setdefault(
            matter_node_id,
            {
                "matter_node_id": matter_node_id,
                "name": name,
            },
        )
    return list(found.values())


def integration_url(entries: list[dict[str, Any]], domain: str) -> str | None:
    for entry in entries:
        if entry.get("domain") != domain:
            continue
        url = (entry.get("data") or {}).get("url")
        if url:
            return str(url).rstrip("/")
    return None


def load_last_good() -> dict[str, Any] | None:
    try:
        payload = json.loads(TOPOLOGY_CACHE.read_text())
    except Exception:
        return None
    if (
        not isinstance(payload, dict)
        or payload.get("state") != "done"
        or not isinstance(payload.get("nodes"), list)
    ):
        return None
    return payload


def save_last_good(payload: dict[str, Any]) -> None:
    try:
        temp = TOPOLOGY_CACHE.with_suffix(".tmp")
        temp.write_text(json.dumps(payload, separators=(",", ":")))
        temp.replace(TOPOLOGY_CACHE)
    except Exception:
        pass


def reliable_topology(payload: dict[str, Any], registered_count: int) -> bool:
    if payload.get("state") != "done" or not payload.get("nodes"):
        return False
    network = payload.get("network") or {}
    if not network.get("partial"):
        return True
    online = sum(1 for node in payload["nodes"] if not node.get("offline"))
    return registered_count > 0 and online >= max(1, registered_count // 2)


def ip_key(value: str) -> str | None:
    try:
        return ipaddress.ip_address(str(value).split("%", 1)[0]).packed.hex()
    except ValueError:
        return None


async def request_json(
    session: aiohttp.ClientSession, method: str, url: str
) -> tuple[int, Any]:
    async with session.request(
        method, url, timeout=aiohttp.ClientTimeout(total=HTTP_TIMEOUT)
    ) as response:
        text = await response.text()
        try:
            body = json.loads(text) if text else {}
        except json.JSONDecodeError:
            body = {"error": text[:200]}
        if response.status >= 400:
            raise RuntimeError(f"{method} {url} -> HTTP {response.status}: {body}")
        return response.status, body


class MatterClient:
    """Small one-connection Matter Server WebSocket client."""

    def __init__(self, url: str) -> None:
        self.url = url
        self._ws: Any = None
        self._reader: asyncio.Task[None] | None = None
        self._pending: dict[str, asyncio.Future[dict[str, Any]]] = {}
        self._send_lock = asyncio.Lock()
        self._counter = 0

    async def __aenter__(self) -> MatterClient:
        self._ws = await asyncio.wait_for(
            websockets.connect(self.url, max_size=20 * 1024 * 1024),
            WS_TIMEOUT,
        )
        self._reader = asyncio.create_task(self._read())
        return self

    async def __aexit__(self, *_: Any) -> None:
        if self._reader:
            self._reader.cancel()
        if self._ws:
            await self._ws.close()

    async def _read(self) -> None:
        try:
            async for raw in self._ws:
                try:
                    message = json.loads(raw)
                except Exception:
                    continue
                mid = message.get("message_id")
                if mid is not None and mid in self._pending:
                    future = self._pending.pop(mid)
                    if not future.done():
                        future.set_result(message)
        except Exception as exc:
            for future in self._pending.values():
                if not future.done():
                    future.set_exception(exc)
        finally:
            for future in self._pending.values():
                if not future.done():
                    future.set_exception(RuntimeError("Matter Server connection closed"))
            self._pending.clear()

    async def call(self, command: str, args: dict[str, Any] | None = None) -> Any:
        self._counter += 1
        mid = f"thm-{self._counter}"
        future: asyncio.Future[dict[str, Any]] = (
            asyncio.get_running_loop().create_future()
        )
        self._pending[mid] = future
        payload = {"message_id": mid, "command": command, "args": args or {}}
        async with self._send_lock:
            await self._ws.send(json.dumps(payload))
        message = await asyncio.wait_for(future, WS_TIMEOUT)
        if message.get("error"):
            raise RuntimeError(f"Matter Server {command}: {message['error']}")
        return message.get("result")


async def matter_ip_map(ws_url: str) -> dict[str, int]:
    """Return normalized IP -> Matter node_id using the Matter Server cache."""
    result: dict[str, int] = {}
    async with MatterClient(ws_url) as client:
        nodes = await client.call("get_nodes") or []
        node_ids = [
            int(node["node_id"])
            for node in nodes
            if isinstance(node, dict) and node.get("node_id") is not None
        ]

        async def fetch(node_id: int) -> tuple[int, list[str]]:
            try:
                ips = await client.call(
                    "get_node_ip_addresses", {"node_id": node_id}
                )
                return node_id, [str(ip) for ip in (ips or [])]
            except Exception:
                return node_id, []

        results = await asyncio.gather(*(fetch(nid) for nid in node_ids))
    for node_id, ips in results:
        for ip in ips:
            key = ip_key(ip)
            if key:
                result[key] = node_id
    return result


def normalize_name(name: str | None) -> str | None:
    if not name:
        return None
    text = str(name).replace("-", " ").strip()
    return re.sub(r"\s+", " ", text) or None


def build_topology(
    topology_state: dict[str, Any],
    names: dict[str, Any],
    matter_ips: dict[str, int],
    board_url: str,
    registered_thread: list[dict[str, Any]] | None = None,
    previous: dict[str, Any] | None = None,
) -> dict[str, Any]:
    result = topology_state.get("result") or {}
    network = result.get("network") or {}
    routers: list[dict[str, Any]] = [
        router
        for router in (result.get("routers") or [])
        if (router.get("info") or {}).get("state") != "not_asked"
    ]

    board_name = (
        names.get("ha_name_effective")
        or names.get("hostname_live")
        or names.get("hostname")
        or "OpenThread Border Router"
    )

    srp_names: dict[int, str] = {}
    for host in result.get("srp_hosts") or []:
        source = host.get("source")
        name = normalize_name(host.get("name"))
        if isinstance(source, int) and name:
            srp_names.setdefault(source, name)

    nodes: list[dict[str, Any]] = []
    node_index: dict[str, dict[str, Any]] = {}
    router_ids: dict[int, str] = {}
    child_ids: dict[tuple[int, int], str] = {}

    def node_id(prefix: str, *tokens: Any) -> str:
        for token in tokens:
            if token:
                return f"{prefix}:{token}"
        return f"{prefix}:unknown"

    def match_matter(addresses: list[str]) -> int | None:
        for address in addresses:
            key = ip_key(address)
            if key and key in matter_ips:
                return matter_ips[key]
        return None

    def add_node(node: dict[str, Any]) -> None:
        nodes.append(node)
        node_index[node["id"]] = node

    previous_parents: dict[int, str] = {}
    if previous:
        prev_nodes = {
            str(node.get("id")): node
            for node in previous.get("nodes") or []
            if isinstance(node, dict)
        }
        for edge in previous.get("edges") or []:
            child = prev_nodes.get(str(edge.get("b")))
            if not child or child.get("matter_node_id") is None:
                continue
            if child.get("role") not in ("reed", "end_device", "sleepy_end_device"):
                continue
            previous_parents[int(child["matter_node_id"])] = str(edge.get("a"))

    mapped_matter_ids: set[int] = set()
    for router in routers:
        router_id = int(router.get("router_id", 0))
        info = router.get("info") or {}
        eui64 = info.get("eui64")
        ext = router.get("ext_address")
        nid = node_id("router", ext, eui64, f"rloc{router.get('rloc16')}")
        router_ids[router_id] = nid
        addresses = [str(a) for a in (router.get("addresses") or [])]
        is_board = bool(router.get("this_device"))
        is_br = bool(router.get("border_router"))
        if is_board:
            fallback = board_name
        elif is_br and router.get("rloc16") in srp_names:
            fallback = srp_names[int(router["rloc16"])]
        elif is_br:
            vendor = info.get("vendor_name")
            fallback = f"{vendor} border router" if vendor else f"Border router {router_id}"
        else:
            vendor = info.get("vendor_name") or ""
            model = info.get("vendor_model") or ""
            fallback = (
                f"{vendor} {model}".strip()
                or (f"Thread device {eui64[-6:]}" if eui64 else None)
                or f"Thread node {router.get('rloc16')}"
            )
        role = "leader" if router.get("leader") else "router"
        matter_id = match_matter(addresses)
        if matter_id is not None:
            mapped_matter_ids.add(matter_id)
        node_payload: dict[str, Any] = {
            "id": nid,
            "matter_node_id": matter_id,
            "name": fallback,
            "role": role,
        }
        if is_br:
            node_payload["border_router"] = True
        if matter_id is None:
            if info.get("vendor_name"):
                node_payload["vendor"] = info["vendor_name"]
            if info.get("vendor_model"):
                node_payload["model"] = info["vendor_model"]
        add_node(node_payload)

    child_entries: list[tuple[dict[str, Any], dict[str, Any], int, int]] = []
    for router in routers:
        for child in router.get("children") or []:
            info = child.get("info") or {}
            identity = bool(
                info.get("eui64")
                or child.get("ext_address")
                or child.get("addresses")
            )
            child_entries.append(
                (
                    router,
                    child,
                    0 if info.get("state") == "answered" else 1,
                    0 if identity else 1,
                )
            )
    child_entries.sort(
        key=lambda item: (
            item[2],
            item[3],
            int(item[0].get("router_id", 0)),
            int(item[1].get("rloc16") or 0),
        )
    )
    unidentified_children: list[tuple[int, dict[str, Any]]] = []
    for router, child, _, _ in child_entries:
        router_id = int(router.get("router_id", 0))
        info = child.get("info") or {}
        mode = child.get("mode") or {}
        eui64 = info.get("eui64") or child.get("ext_address")
        rloc16 = child.get("rloc16")
        if mode.get("full_thread_device"):
            role = "reed"
        elif mode.get("rx_on_when_idle"):
            role = "end_device"
        else:
            role = "sleepy_end_device"
        addresses = [str(a) for a in (child.get("addresses") or [])]
        matter_id = match_matter(addresses)
        if matter_id is not None:
            if matter_id in mapped_matter_ids:
                # A stale child-table entry can point at the same Matter node
                # as the answered child; keep the identified entry only.
                continue
            mapped_matter_ids.add(matter_id)
        elif not eui64 and not addresses and info.get("state") != "answered":
            unidentified_children.append((router_id, child))
            continue
        cid = node_id("child", eui64, f"rloc{rloc16}")
        child_ids[(router_id, int(rloc16 or 0))] = cid
        vendor = info.get("vendor_name") or ""
        model = info.get("vendor_model") or ""
        fallback = (
            f"{vendor} {model}".strip()
            or (f"Thread device {eui64[-6:]}" if eui64 else None)
            or f"Thread node {rloc16}"
        )
        node_payload: dict[str, Any] = {
            "id": cid,
            "matter_node_id": matter_id,
            "name": fallback,
            "role": role,
        }
        if matter_id is None:
            if info.get("vendor_name"):
                node_payload["vendor"] = info["vendor_name"]
            if info.get("vendor_model"):
                node_payload["model"] = info["vendor_model"]
        add_node(node_payload)

    # Sleepy children that did not answer the info query carry no EUI-64 or
    # addresses. Match a single such child under the same parent as a known
    # registered device from the previous good topology; leave other unknown
    # children out instead of inventing ghost nodes.
    unidentified_by_parent: dict[int, list[dict[str, Any]]] = {}
    for router_id, child in unidentified_children:
        unidentified_by_parent.setdefault(router_id, []).append(child)
    for router_id, children in unidentified_by_parent.items():
        if len(children) != 1:
            continue
        parent_id = router_ids.get(router_id)
        missing = [
            device
            for device in registered_thread or []
            if device.get("matter_node_id") is not None
            and int(device["matter_node_id"]) not in mapped_matter_ids
            and previous_parents.get(int(device["matter_node_id"])) == parent_id
        ]
        if len(missing) != 1:
            continue
        device = missing[0]
        child = children[0]
        mode = child.get("mode") or {}
        rloc16 = child.get("rloc16")
        if mode.get("full_thread_device"):
            role = "reed"
        elif mode.get("rx_on_when_idle"):
            role = "end_device"
        else:
            role = "sleepy_end_device"
        matter_id = int(device["matter_node_id"])
        cid = node_id("child", f"rloc{rloc16}")
        child_ids[(router_id, int(rloc16 or 0))] = cid
        add_node(
            {
                "id": cid,
                "matter_node_id": matter_id,
                "name": device.get("name") or f"Matter node {matter_id}",
                "role": role,
            }
        )
        mapped_matter_ids.add(matter_id)

    # A scan can be marked partial while still covering nearly all devices
    # (sleepy children often miss the info query). Add offline placeholders only
    # once the live scan is substantial; a badly incomplete scan must not turn
    # every registered device into a false offline row.
    known_matter_ids = set(mapped_matter_ids)
    registered_count = len(registered_thread or [])
    live_count = len(nodes)
    substantial = bool(registered_count) and live_count >= max(
        1, registered_count // 2
    )
    if (
        topology_state.get("state") == "done"
        and routers
        and (not result.get("partial") or substantial)
    ):
        for device in registered_thread or []:
            matter_id = device.get("matter_node_id")
            if matter_id is None or matter_id in known_matter_ids:
                continue
            known_matter_ids.add(matter_id)
            add_node(
                {
                    "id": f"offline:{matter_id}",
                    "matter_node_id": matter_id,
                    "name": device.get("name") or f"Matter node {matter_id}",
                    "role": "offline",
                    "offline": True,
                }
            )

    router_pair_lq: dict[tuple[int, int], list[int]] = {}
    router_pair_trel: set[tuple[int, int]] = set()
    for router in routers:
        router_id = int(router.get("router_id", 0))
        for link in router.get("links") or []:
            other = link.get("router_id")
            if other is None or int(other) == router_id:
                continue
            other = int(other)
            if other not in router_ids:
                continue
            pair = (min(router_id, other), max(router_id, other))
            lq = link.get("lq_in")
            if isinstance(lq, (int, float)):
                router_pair_lq.setdefault(pair, []).append(int(lq))
            transport = link.get("transport") or {}
            if transport.get("trel") is not None:
                router_pair_trel.add(pair)

    edges: list[dict[str, Any]] = []
    for pair, qualities in sorted(router_pair_lq.items()):
        edge: dict[str, Any] = {
            "a": router_ids[pair[0]],
            "b": router_ids[pair[1]],
            "lq": min(qualities) if qualities else 0,
        }
        if pair in router_pair_trel:
            edge["trel"] = True
        edges.append(edge)

    for router in routers:
        router_id = int(router.get("router_id", 0))
        parent_id = router_ids[router_id]
        for child in router.get("children") or []:
            rloc16 = int(child.get("rloc16") or 0)
            cid = child_ids.get((router_id, rloc16))
            if not cid:
                continue
            lq = child.get("lq_in")
            edges.append(
                {
                    "a": parent_id,
                    "b": cid,
                    "lq": int(lq) if isinstance(lq, (int, float)) else 0,
                    "kind": "child",
                }
            )

    leader_id = next(
        (router_ids[int(r["router_id"])] for r in routers if r.get("leader")),
        None,
    )
    return {
        "state": topology_state.get("state") or "idle",
        "age_s": topology_state.get("age_s"),
        "progress": topology_state.get("progress"),
        "error": None,
        "board": {"name": board_name, "url": board_url},
        "network": {
            "name": network.get("name"),
            "channel": network.get("channel"),
            "partition_id": network.get("partition_id"),
            "leader_router_id": network.get("leader_router_id"),
            "mesh_local_prefix": network.get("mesh_local_prefix"),
            "omr_prefixes": network.get("omr_prefixes"),
            "partial": bool(result.get("partial")),
            "scan_partial": False,
        },
        "leader": leader_id,
        "nodes": nodes,
        "edges": edges,
        "updated": int(time.time()),
    }


async def collect() -> dict[str, Any]:
    entries = read_config_entries()
    board_url = integration_url(entries, "otbr")
    matter_ws_url = integration_url(entries, "matter")
    if not board_url:
        raise RuntimeError("OpenThread Border Router integration URL not found")
    if not matter_ws_url:
        raise RuntimeError("Matter integration WebSocket URL not found")

    async with aiohttp.ClientSession() as session:
        _, topology_state = await request_json(
            session, "GET", f"{board_url}/device/topology"
        )
        previous = load_last_good()
        if topology_state.get("state") == "running":
            if previous:
                payload = copy.deepcopy(previous)
                payload["state"] = "running"
                payload["progress"] = topology_state.get("progress")
                network = dict(payload.get("network") or {})
                network["scan_partial"] = False
                payload["network"] = network
                return payload
        try:
            _, names = await request_json(
                session, "GET", f"{board_url}/device/names"
            )
        except Exception:
            names = {}
    try:
        matter_ips = await matter_ip_map(matter_ws_url)
    except Exception:
        matter_ips = {}
    registered_thread = registered_thread_devices() if matter_ips else []
    payload = build_topology(
        topology_state,
        names,
        matter_ips,
        board_url,
        registered_thread,
        previous=previous,
    )
    if payload.get("state") != "done":
        return payload
    if reliable_topology(payload, len(registered_thread)):
        save_last_good(payload)
        return payload
    if not previous:
        return payload
    fallback = copy.deepcopy(previous)
    fallback["state"] = "done"
    fallback["progress"] = None
    fallback["error"] = payload.get("error")
    network = dict(fallback.get("network") or {})
    network["scan_partial"] = True
    fallback["network"] = network
    return fallback


async def trigger_scan() -> None:
    entries = read_config_entries()
    board_url = integration_url(entries, "otbr")
    if not board_url:
        raise RuntimeError("OpenThread Border Router integration URL not found")
    async with aiohttp.ClientSession() as session:
        try:
            await request_json(session, "POST", f"{board_url}/device/topology")
        except RuntimeError as exc:
            if "HTTP 409" in str(exc):
                return
            raise


def error_payload(exc: Exception) -> dict[str, Any]:
    return {
        "state": "error",
        "age_s": None,
        "progress": None,
        "error": str(exc),
        "board": {"name": None},
        "network": None,
        "leader": None,
        "nodes": [],
        "edges": [],
        "updated": int(time.time()),
    }


async def async_main(scan: bool) -> int:
    if scan:
        try:
            await trigger_scan()
            return 0
        except Exception as exc:
            print(json.dumps({"error": str(exc)}))
            return 1
    try:
        payload = await collect()
    except Exception as exc:
        payload = error_payload(exc)
    print(json.dumps(payload, separators=(",", ":")))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scan", action="store_true")
    args = parser.parse_args()
    return asyncio.run(async_main(args.scan))


if __name__ == "__main__":
    sys.exit(main())
