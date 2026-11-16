"""Keeps ADB on a fixed port for TVs that only have Wireless debugging (Asher's TV, a Google TV Streamer).

Wireless debugging picks a new random port after every restart. Every minute this loop checks the TV:
if <ip>:5555 answers, nothing to do; otherwise it finds the TV's current wireless-debugging port over mDNS,
connects, and runs `adb tcpip 5555`, which moves adbd to the fixed port 5555 until the TV restarts again.
On the TV, the launcher's AdbKeeper turns Wireless debugging back on after a restart (opt-in extra adb_wifi).

Which TVs: the ones with "adb_keep": true in config.json, or (default) the ones with a "home_switch" block,
which are the Wireless-debugging TVs. Uses the adb binary ("adb_path"), never the bridge's own ADB key, so
the TV never sees a new "Allow USB debugging?" prompt. Read-only apart from `adb tcpip`; no keys are pressed.
"""
import asyncio
import logging
import re
import subprocess

import config
import homebutton

log = logging.getLogger("adbkeep")
PORT = 5555
EVERY = 60
state = {}   # tv id -> {"ok": bool, "endpoint": str, "note": str}


def _wanted():
    return [t for t in config.TVS if t.get("ip") and t.get("adb_keep", isinstance(t.get("home_switch"), dict))]


def _ok(adb, ep):
    try:
        return homebutton._run([adb, "-s", ep, "get-state"], 8).strip() == "device"
    except (OSError, subprocess.SubprocessError):
        return False


def _tls_port(adb, ip):
    try:
        out = homebutton._run([adb, "mdns", "services"], 15)
    except (OSError, subprocess.SubprocessError):
        return None
    m = re.search(r"_adb-tls-connect\._tcp\s+(%s:\d+)" % re.escape(ip), out)
    return m.group(1) if m else None


def check(t):
    """One pass for one TV (blocking: run it in a thread). Returns the state dict."""
    adb = homebutton._adb()
    ip = t["ip"]
    fixed = "%s:%d" % (ip, PORT)
    if not adb:
        return {"ok": False, "endpoint": None, "note": "no adb binary"}
    if _ok(adb, fixed):
        return {"ok": True, "endpoint": fixed, "note": "fixed port"}
    try:
        homebutton._run([adb, "connect", fixed], 10)
    except (OSError, subprocess.SubprocessError):
        pass
    if _ok(adb, fixed):
        return {"ok": True, "endpoint": fixed, "note": "reconnected"}
    ep = _tls_port(adb, ip)
    if not ep:
        return {"ok": False, "endpoint": None, "note": "TV not announcing Wireless debugging (off, asleep or not on Wi-Fi)"}
    try:
        homebutton._run([adb, "connect", ep], 10)
        if not _ok(adb, ep):
            return {"ok": False, "endpoint": ep, "note": "found the TV but it did not accept this PC (pair again)"}
        homebutton._run([adb, "-s", ep, "tcpip", str(PORT)], 15)
    except (OSError, subprocess.SubprocessError) as e:
        return {"ok": False, "endpoint": ep, "note": "tcpip failed: %s" % e}
    import time
    for _ in range(6):
        time.sleep(1.5)
        try:
            homebutton._run([adb, "connect", fixed], 10)
        except (OSError, subprocess.SubprocessError):
            pass
        if _ok(adb, fixed):
            log.info("adbkeep: %s moved to fixed port %d", t["id"], PORT)
            return {"ok": True, "endpoint": fixed, "note": "moved to fixed port"}
    return {"ok": True, "endpoint": ep, "note": "connected on the wireless port; fixed port not up yet"}


async def loop():
    while True:
        for t in _wanted():
            try:
                state[t["id"]] = await asyncio.to_thread(check, t)
            except Exception as e:   # never let one bad pass end the loop
                state[t["id"]] = {"ok": False, "endpoint": None, "note": "error: %s" % e}
        await asyncio.sleep(EVERY)


def endpoint(tv_id):
    """The endpoint that last worked for this TV, or None."""
    s = state.get(tv_id) or {}
    return s.get("endpoint") if s.get("ok") else None
