"""Art for the TV's art screensaver: paintings the Cleveland Museum of Art has released as CC0 (free to reuse).
Open Access API, no key. The bridge fetches each picture once, shrinks it to TV size and keeps it in data/art/."""
import asyncio
import io
import json
import logging
import os
import random
import time

from aiohttp import ClientSession, ClientTimeout, web

import config

log = logging.getLogger("art")
FOLDER = os.path.join(config.DATA, "art")
LIST = os.path.join(FOLDER, "list.json")
API = "https://openaccess-api.clevelandart.org/api/artworks/"
UA = {"User-Agent": "tv-home/1.0"}
EVERY = 7 * 24 * 3600
KEEP = 40       # pictures saved ahead of time: the museum's full-size files can take half a minute each
_lock = asyncio.Lock()
_fetching = {}  # id -> its download, so one picture is never fetched twice at once
_warm = None


def shape(j):
    """The wide, CC0 pictures out of one API answer."""
    out = []
    for a in j.get("data") or []:
        img = ((a.get("images") or {}).get("print") or {})
        try:
            w, h = int(img.get("width")), int(img.get("height"))
        except (TypeError, ValueError):
            continue
        if a.get("share_license_status") != "CC0" or not img.get("url") or w < h * 1.25 or w < 1600:
            continue
        who = ((a.get("creators") or [{}])[0].get("description") or "").split(" (")[0]
        out.append({"id": int(a["id"]), "title": a.get("title") or "Untitled", "artist": who,
                    "date": a.get("creation_date") or "", "url": img["url"]})
    return out


def _read():
    try:
        with open(LIST, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


async def items():
    async with _lock:
        kept = _read()
        if kept and time.time() - kept.get("at", 0) < EVERY:
            return kept["items"]
        found = []
        try:
            async with ClientSession(timeout=ClientTimeout(total=20), headers=UA) as s:
                for skip in (0, 100, 200):
                    params = {"cc0": "1", "has_image": "1", "type": "Painting", "limit": "100", "skip": str(skip)}
                    async with s.get(API, params=params) as r:
                        found += shape(await r.json(content_type=None))
        except Exception as e:
            log.warning("art list: %s", e)
        if not found:
            return kept["items"] if kept else []
        os.makedirs(FOLDER, exist_ok=True)
        with open(LIST, "w", encoding="utf-8") as f:
            json.dump({"at": time.time(), "items": found}, f)
        return found


def _path(aid):
    return os.path.join(FOLDER, "%d.jpg" % aid)


async def _fetch(item):
    dest = _path(item["id"])
    if os.path.isfile(dest):
        return dest
    if not item["url"].startswith("https://openaccess-cdn.clevelandart.org/"):
        raise ValueError("not a museum address")
    async with ClientSession(timeout=ClientTimeout(total=90), headers=UA) as s:
        async with s.get(item["url"]) as r:
            r.raise_for_status()
            raw = await r.read()
    await asyncio.get_running_loop().run_in_executor(None, _shrink, raw, dest)
    return dest


def fetch(item):
    task = _fetching.get(item["id"])
    if not task:
        task = _fetching[item["id"]] = asyncio.ensure_future(_fetch(item))
        task.add_done_callback(lambda t, i=item["id"]: (_fetching.pop(i, None), t.cancelled() or t.exception()))
    return asyncio.shield(task)


async def _fill(all_items):
    """Save pictures one at a time until KEEP are ready."""
    have = sum(os.path.isfile(_path(a["id"])) for a in all_items)
    for a in random.sample(all_items, len(all_items)):
        if have >= KEEP:
            return
        if os.path.isfile(_path(a["id"])):
            continue
        try:
            await fetch(a)
            have += 1
        except Exception as e:
            log.warning("art %s: %s", a["id"], e)
            await asyncio.sleep(30)


async def h_art(request):
    global _warm
    all_items = await items()
    ready = [a for a in all_items if os.path.isfile(_path(a["id"]))]
    random.shuffle(ready)
    later = [a for a in all_items if a not in ready]
    pick = (ready + random.sample(later, len(later)))[:30]
    if all_items and len(ready) < KEEP and (_warm is None or _warm.done()):
        _warm = asyncio.ensure_future(_fill(all_items))
    return web.json_response({"ok": True, "museum": "Cleveland Museum of Art", "license": "CC0", "ready": len(ready),
                              "items": [{k: v for k, v in a.items() if k != "url"} for a in pick]})


def _shrink(raw, dest):
    from PIL import Image
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    im.thumbnail((1920, 1080))
    os.makedirs(FOLDER, exist_ok=True)
    im.save(dest + ".part", "JPEG", quality=86)
    os.replace(dest + ".part", dest)


async def h_picture(request):
    try:
        aid = int(request.match_info["id"])
    except ValueError:
        raise web.HTTPNotFound()
    dest = _path(aid)
    if not os.path.isfile(dest):
        item = next((a for a in await items() if a["id"] == aid), None)
        if not item:
            raise web.HTTPNotFound()
        try:
            await fetch(item)
        except Exception as e:
            log.warning("art %s: %s", aid, e)
            raise web.HTTPBadGateway()
    return web.FileResponse(dest, headers={"Cache-Control": "max-age=604800"})


def routes(r):
    r.add_get("/api/art", h_art)
    r.add_get("/api/art/{id}.jpg", h_picture)
