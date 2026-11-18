"""Govee lights: the lights centre for Asher's tvOS (switched on per TV in Features, off by default).

Uses Govee's LAN API (UDP, nothing goes to the cloud, no account key): the light must have "LAN Control"
switched on in the Govee Home app (device > settings). Lights are found by a multicast scan and remembered
per TV in bridge/data/govee.<tv>.json.

  GET  /api/govee                    lights + their live state + the sync settings
  POST /api/govee/scan               look for lights on the network and add the new ones
  POST /api/govee/set     {id|"all", on?, brightness? 1-100, color? [r,g,b], kelvin? 2000-9000}
  POST /api/govee/rename  {id, name}      POST /api/govee/forget {id}
  POST /api/govee/sync    {on?, brightness? 1-100, follow_power?}   lights follow the wallpaper's colours

Sync: the PC works out the wallpaper's main colours (the picture of a still/scene, or frames of the video
wallpaper through ffmpeg) and every second sends the colour that matches the moment in the loop. It runs only
while the TV is on and the "govee" feature is on for that TV. Everything is read from this PC; the TV is only
used to know the wallpaper and whether it is on. Nothing here touches ADB.
"""
import asyncio
import colorsys
import contextvars  # noqa: F401  (config.CURRENT_TV is one)
import json
import logging
import os
import socket
import struct
import subprocess
import tempfile
import threading
import time

from aiohttp import web

import config
import features

log = logging.getLogger("govee")

MC, SCAN_PORT, REPLY_PORT, CTRL_PORT = "239.255.255.250", 4001, 4002, 4003
NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
_net = threading.Lock()   # one conversation on the reply port at a time
_state = {}               # tv id -> {"sync_on_at":..., "last_color":..., "powered":...}


def _safe(tv):
    return bool(tv) and all(c.isalnum() or c == "-" for c in tv)


def _file(tv):
    return os.path.join(config.DATA, "govee.%s.json" % tv)


def load(tv):
    try:
        with open(_file(tv), encoding="utf-8") as f:
            d = json.load(f)
        if not isinstance(d, dict):
            d = {}
    except (OSError, ValueError):
        d = {}
    d.setdefault("devices", [])
    s = d.setdefault("sync", {})
    s.setdefault("on", False)
    s.setdefault("brightness", 80)
    s.setdefault("follow_power", True)
    return d


def save(tv, d):
    os.makedirs(config.DATA, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=config.DATA, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(d, f, indent=1)
    os.replace(tmp, _file(tv))


# ------------------------------------------------------------------ the LAN protocol (blocking: run in a thread)

def _sock():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    return s


def _local_ips():
    """This PC's IPv4 addresses (one per network card), so the scan goes out and comes back on the right one."""
    out = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith(("127.", "169.254.")):
                out.add(ip)
    except OSError:
        pass
    return sorted(out)


def scan_lan(seconds=3.0):
    """Multicast scan. Returns {ip: {device, sku}}."""
    found = {}
    with _net:
        s = _sock()
        try:
            s.bind(("", REPLY_PORT))
            ips = _local_ips()
            for ip in ips or ["0.0.0.0"]:
                try:
                    s.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP,
                                 struct.pack("4s4s", socket.inet_aton(MC), socket.inet_aton(ip)))
                except OSError:
                    pass
            s.settimeout(0.5)
            msg = json.dumps({"msg": {"cmd": "scan", "data": {"account_topic": "reserve"}}}).encode()
            end = time.time() + seconds
            sent = 0.0
            while time.time() < end:
                if time.time() - sent > 1.2:
                    for ip in ips or ["0.0.0.0"]:
                        try:
                            s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_IF, socket.inet_aton(ip))
                            s.sendto(msg, (MC, SCAN_PORT))
                        except OSError:
                            pass
                    sent = time.time()
                try:
                    data, addr = s.recvfrom(4096)
                    d = json.loads(data)["msg"]["data"]
                    found[addr[0]] = {"device": d.get("device", addr[0]), "sku": d.get("sku", "?")}
                except socket.timeout:
                    pass
                except (ValueError, KeyError, TypeError):
                    pass
        except OSError as e:
            log.warning("govee scan failed: %s", e)
        finally:
            s.close()
    return found


def send(ip, cmd, data):
    """Fire and forget (the lights do not answer commands)."""
    msg = json.dumps({"msg": {"cmd": cmd, "data": data}}).encode()
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.sendto(msg, (ip, CTRL_PORT))
    finally:
        s.close()


def status(ip):
    """{on, brightness, color:[r,g,b], kelvin} or None when it does not answer."""
    with _net:
        s = _sock()
        try:
            s.bind(("", REPLY_PORT))
            s.settimeout(1.2)
            s.sendto(json.dumps({"msg": {"cmd": "devStatus", "data": {}}}).encode(), (ip, CTRL_PORT))
            end = time.time() + 1.5
            while time.time() < end:
                try:
                    data, addr = s.recvfrom(4096)
                except socket.timeout:
                    return None
                if addr[0] != ip:
                    continue
                d = json.loads(data)["msg"]["data"]
                c = d.get("color") or {}
                return {"on": bool(d.get("onOff")), "brightness": int(d.get("brightness", 0)),
                        "color": [c.get("r", 0), c.get("g", 0), c.get("b", 0)], "kelvin": int(d.get("colorTemInKelvin", 0))}
        except (OSError, ValueError, KeyError, TypeError):
            return None
        finally:
            s.close()
    return None


def apply(ip, on=None, brightness=None, color=None, kelvin=None):
    if color is not None:
        send(ip, "colorwc", {"color": {"r": int(color[0]), "g": int(color[1]), "b": int(color[2])}, "colorTemInKelvin": 0})
    elif kelvin is not None:
        send(ip, "colorwc", {"color": {"r": 0, "g": 0, "b": 0}, "colorTemInKelvin": int(kelvin)})
    if brightness is not None:
        send(ip, "brightness", {"value": int(brightness)})
    if on is not None:
        send(ip, "turn", {"value": 1 if on else 0})


# ------------------------------------------------------------------ wallpaper colours

_palettes = {}   # wallpaper id + mtime -> {"colors": [(r,g,b)...], "period": seconds}


def _dominant(img):
    """The main vivid colour of a PIL image: most common after dropping near-black and weighting colourful pixels."""
    img = img.convert("RGB").resize((48, 27))
    best, best_score = None, -1.0
    q = img.quantize(6)
    pal = q.getpalette()[:18]
    counts = sorted(q.getcolors() or [], reverse=True)
    for n, idx in counts:
        r, g, b = pal[idx * 3: idx * 3 + 3]
        h, sat, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        if v < 0.16:
            continue
        score = n * (0.25 + sat) * (0.4 + v)
        if score > best_score:
            best, best_score = (r, g, b), score
    if best is None:
        px = list(img.getdata())
        n = max(1, len(px))
        best = tuple(sum(p[i] for p in px) // n for i in range(3))
    return _boost(best)


def _boost(rgb):
    """Strips look washed out with dull colours: lift saturation and value a little."""
    h, s, v = colorsys.rgb_to_hsv(*(c / 255 for c in rgb))
    s = min(1.0, s * 1.25 + 0.05)
    v = max(v, 0.55)
    return tuple(int(round(c * 255)) for c in colorsys.hsv_to_rgb(h, s, v))


def _palette_for(wid):
    """Colours that go with a wallpaper, over time. None for the built-in scenes (they have no picture)."""
    import wallpapers
    from PIL import Image
    if wid == "scenes":
        return None
    items, _ = wallpapers.scan()
    it = items.get(wid)
    if not it:
        return None
    state, vpath = wallpapers.video_state(it)
    src = vpath if state == "ready" and vpath else None
    key = "%s|%s" % (wid, int(os.path.getmtime(src)) if src and os.path.isfile(src) else 0)
    if key in _palettes:
        return _palettes[key]
    out = None
    ff = wallpapers.find_ffmpeg() if src else None
    if src and ff:
        info = wallpapers.probe(src) or {}
        dur = max(2.0, float(info.get("seconds") or 20.0))
        n = 12
        with tempfile.TemporaryDirectory() as td:
            try:
                subprocess.run([ff, "-hide_banner", "-loglevel", "error", "-i", src, "-vf", "fps=%f,scale=96:54" % (n / dur),
                                "-frames:v", str(n), os.path.join(td, "f%02d.jpg")], timeout=60, creationflags=NOWIN)
            except (OSError, subprocess.SubprocessError):
                pass
            cols = []
            for fn in sorted(os.listdir(td)):
                try:
                    cols.append(_dominant(Image.open(os.path.join(td, fn))))
                except (OSError, ValueError):
                    pass
        if cols:
            out = {"colors": cols, "period": dur}
    if out is None:
        still = wallpapers._make_image(it, "still") or it.get("preview_path")
        if still and os.path.isfile(still):
            try:
                out = {"colors": [_dominant(Image.open(still))], "period": 20.0}
            except (OSError, ValueError):
                out = None
    _palettes[key] = out
    return out


def _color_at(pal, t):
    cols = pal["colors"]
    if len(cols) == 1:
        return cols[0]
    pos = (t % pal["period"]) / pal["period"] * len(cols)
    i = int(pos) % len(cols)
    f = pos - int(pos)
    a, b = cols[i], cols[(i + 1) % len(cols)]
    return tuple(int(a[k] + (b[k] - a[k]) * f) for k in range(3))


# ------------------------------------------------------------------ routes

def _public(d, live=None):
    out = []
    for dev in d["devices"]:
        item = {"id": dev["id"], "name": dev.get("name") or dev.get("sku", "Light"), "sku": dev.get("sku"), "ip": dev.get("ip")}
        if live is not None:
            item["state"] = live.get(dev["id"])
        out.append(item)
    return out


def routes(r, S):
    """S is the server module (ok, body, ApiError, TVS)."""

    def need_feature():
        if not features.is_on("govee"):
            raise S.ApiError(409, "Govee lights are switched off for this TV (Settings > Features).")

    def tv_id():
        tv = config.CURRENT_TV.get() or config.DEFAULT_TV
        if not _safe(tv):
            raise S.ApiError(400, "bad tv id")
        return tv

    def pick(d, which):
        if which in (None, "all"):
            return d["devices"]
        return [x for x in d["devices"] if x["id"] == which]

    async def h_state(request):
        tv = tv_id()
        if not features.is_on("govee"):
            return S.ok(enabled=False, devices=[], sync={})
        d = load(tv)
        live = {}
        results = await asyncio.gather(*[asyncio.to_thread(status, x["ip"]) for x in d["devices"]]) if d["devices"] else []
        for dev, st in zip(d["devices"], results):
            live[dev["id"]] = st
        return S.ok(enabled=True, devices=_public(d, live), sync=d["sync"],
                    sync_info={"running": bool(_state.get(tv, {}).get("running")), "note": _state.get(tv, {}).get("note", "")})

    async def h_scan(request):
        need_feature()
        tv = tv_id()
        found = await asyncio.to_thread(scan_lan, 3.5)
        d = load(tv)
        known = {x["id"]: x for x in d["devices"]}
        added = 0
        for ip, info in found.items():
            did = info["device"]
            if did in known:
                known[did]["ip"] = ip   # the router may have given it a new address
            else:
                d["devices"].append({"id": did, "ip": ip, "sku": info["sku"], "name": "Govee %s" % info["sku"]})
                added += 1
        save(tv, d)
        return S.ok(found=len(found), added=added, devices=_public(d))

    async def h_set(request):
        need_feature()
        tv = tv_id()
        data = await S.body(request)
        d = load(tv)
        devs = pick(d, data.get("id"))
        if not devs:
            raise S.ApiError(404, "no such light (run a scan first)")
        on = data.get("on")
        br = data.get("brightness")
        col = data.get("color")
        kel = data.get("kelvin")
        if br is not None:
            br = max(1, min(100, int(br)))
        if col is not None:
            if not (isinstance(col, list) and len(col) == 3 and all(isinstance(c, (int, float)) for c in col)):
                raise S.ApiError(400, "color must be [r,g,b]")
            col = [max(0, min(255, int(c))) for c in col]
        if kel is not None:
            kel = max(2000, min(9000, int(kel)))
        if on is not None:
            on = bool(on)
        if d["sync"]["on"] and (col is not None or kel is not None):
            d["sync"]["on"] = False   # picking a colour by hand ends the sync
            save(tv, d)
        for dev in devs:
            await asyncio.to_thread(apply, dev["ip"], on, br, col, kel)
        return S.ok(count=len(devs), sync_on=d["sync"]["on"])

    async def h_rename(request):
        need_feature()
        tv = tv_id()
        data = await S.body(request)
        d = load(tv)
        for x in d["devices"]:
            if x["id"] == data.get("id"):
                x["name"] = str(data.get("name") or "").strip()[:40] or x.get("name")
        save(tv, d)
        return S.ok(devices=_public(d))

    async def h_forget(request):
        need_feature()
        tv = tv_id()
        data = await S.body(request)
        d = load(tv)
        d["devices"] = [x for x in d["devices"] if x["id"] != data.get("id")]
        save(tv, d)
        return S.ok(devices=_public(d))

    async def h_sync(request):
        need_feature()
        tv = tv_id()
        data = await S.body(request)
        d = load(tv)
        s = d["sync"]
        if "on" in data:
            s["on"] = bool(data["on"])
        if "brightness" in data:
            s["brightness"] = max(1, min(100, int(data["brightness"])))
        if "follow_power" in data:
            s["follow_power"] = bool(data["follow_power"])
        save(tv, d)
        _state.pop(tv, None)   # restart the loop's idea of where it is
        return S.ok(sync=s)

    r.add_get("/api/govee", h_state)
    r.add_post("/api/govee/scan", h_scan)
    r.add_post("/api/govee/set", h_set)
    r.add_post("/api/govee/rename", h_rename)
    r.add_post("/api/govee/forget", h_forget)
    r.add_post("/api/govee/sync", h_sync)


# ------------------------------------------------------------------ the sync loop

def _one_tick(S, tv):
    """Blocking work for one TV (runs in a thread). Returns nothing; leaves a note in _state."""
    st = _state.setdefault(tv, {})
    d = load(tv)
    s = d["sync"]
    if not d["devices"]:
        st.update(running=False, note="no lights yet")
        return
    t = S.TVS.get(tv)
    tv_on = bool(t and t.connected and t.is_on)
    if not s["on"]:
        st.update(running=False, note="")
        st.pop("lit", None)
        return
    if not tv_on:
        if s.get("follow_power", True) and st.get("lit"):
            for dev in d["devices"]:
                apply(dev["ip"], on=False)
            st["lit"] = False
        st.update(running=False, note="TV is off")
        return
    import wallpapers
    choice = None
    prev = config.CURRENT_TV.set(tv)
    try:
        choice = wallpapers.read_choice()
    finally:
        config.CURRENT_TV.reset(prev)
    pal = _palette_for(choice["id"])
    if not pal:
        st.update(running=False, note="this wallpaper has no colours (pick a picture or video wallpaper)")
        return
    col = _color_at(pal, time.time())
    if st.get("lit") is not True:
        for dev in d["devices"]:
            apply(dev["ip"], on=True, brightness=s["brightness"])
        st["lit"] = True
    for dev in d["devices"]:
        apply(dev["ip"], color=col)
    st.update(running=True, note="following the wallpaper", color=list(col))


async def loop(S):
    while True:
        try:
            for t in list(config.TVS):
                tv = t["id"]
                if not _safe(tv) or not os.path.isfile(_file(tv)):
                    continue
                tok = config.CURRENT_TV.set(tv)
                try:
                    if not features.is_on("govee"):
                        _state.pop(tv, None)
                        continue
                finally:
                    config.CURRENT_TV.reset(tok)
                await asyncio.to_thread(_one_tick, S, tv)
        except Exception:   # never end the loop
            log.exception("govee loop")
        await asyncio.sleep(1.5)
