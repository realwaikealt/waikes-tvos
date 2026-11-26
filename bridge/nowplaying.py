"""What music the TV is playing, for the Now Playing pop-up and screen.

Android's own media session list (read over adb) gives the app, title, artist, album, play state and position.
MusicBrainz (free, open) is asked once per song for its length and an album, and the Cover Art Archive for the
cover: only the song title and artist are sent. Lyrics are never fetched from anywhere: put your own .lrc files
in bridge/data/lyrics/ named "Artist - Title.lrc" (or "Title.lrc") and the screen shows them."""
import asyncio
import logging
import os
import re
import time

from aiohttp import ClientSession, ClientTimeout, web

import config

log = logging.getLogger("nowplaying")
MUSIC = {"com.spotify.tv.android": "Spotify", "com.google.android.youtube.tvmusic": "YouTube Music",
         "com.apple.android.music": "Apple Music", "com.pandora.android.atv": "Pandora",
         "com.amazon.music.tv": "Amazon Music", "com.aspiro.tidal": "TIDAL", "deezer.android.tv": "Deezer"}
UA = {"User-Agent": "tv-home/1.0 (personal TV home screen)"}
LYRICS = os.path.join(config.DATA, "lyrics")
COVERS = os.path.join(config.DATA, "covers")
_seen = {}      # tv id -> (when, answer)
_info = {}      # (title, artist) -> {"duration", "release"}
_mb_at = 0.0


def parse(text, uptime_ms=None):
    """The music session that is playing (or else paused) out of `dumpsys media_session`."""
    best = None
    for block in re.split(r"\n(?=\s*package=)", text):
        pkg = re.search(r"^\s*package=(\S+)", block)
        if not pkg or pkg.group(1) not in MUSIC:
            continue
        st = re.search(r"state=PlaybackState \{state=(?:[A-Z_]+\()?(\d+)\)?, position=(-?\d+).*?speed=([\d.]+), updated=(\d+)", block)
        md = re.search(r"metadata:\s*size=\d+, description=(.*)", block)
        if not st or not md or int(st.group(1)) not in (2, 3):
            continue
        parts = md.group(1).strip().rsplit(", ", 2)
        parts += [""] * (3 - len(parts))
        title, artist, album = ["" if p == "null" else p for p in parts]
        if not title:
            continue
        playing = int(st.group(1)) == 3
        pos = max(0, int(st.group(2)))
        if playing and uptime_ms:
            pos += max(0, int((uptime_ms - int(st.group(4))) * float(st.group(3))))
        hit = {"package": pkg.group(1), "app": MUSIC[pkg.group(1)], "title": title, "artist": artist,
               "album": album, "playing": playing, "position": pos // 1000}
        if playing:
            return hit
        best = best or hit
    return best


async def _lookup(title, artist):
    """Length and an album release id from MusicBrainz, once per song, at most one request a second."""
    global _mb_at
    key = (title, artist)
    if key in _info:
        return _info[key]
    wait = 1.1 - (time.time() - _mb_at)
    if wait > 0:
        await asyncio.sleep(wait)
    _mb_at = time.time()
    clean = lambda v: re.sub(r'["\\]', " ", v)
    query = 'recording:"%s" AND artist:"%s"' % (clean(title), clean(artist))
    out = {"duration": None, "release": None}
    try:
        async with ClientSession(timeout=ClientTimeout(total=8), headers=UA) as s:
            async with s.get("https://musicbrainz.org/ws/2/recording", params={"query": query, "limit": "5", "fmt": "json"}) as r:
                found = (await r.json()).get("recordings") or []
        for rec in found:
            if int(rec.get("score") or 0) < 90:
                continue
            out["duration"] = out["duration"] or (rec["length"] // 1000 if rec.get("length") else None)
            out["release"] = out["release"] or next((x["id"] for x in rec.get("releases") or []), None)
    except Exception as e:
        log.warning("musicbrainz: %s", e)
        return out   # not kept, so it is asked again later
    if len(_info) > 300:
        _info.clear()
    _info[key] = out
    return out


def parse_lrc(text):
    lines = []
    for raw in text.splitlines():
        stamps = re.findall(r"\[(\d+):(\d+(?:\.\d+)?)\]", raw)
        words = re.sub(r"\[[^\]]*\]", "", raw).strip()
        for m, s in stamps:
            lines.append({"t": int(m) * 60 + float(s), "text": words})
    return sorted(lines, key=lambda x: x["t"])


def lyrics_for(title, artist):
    safe = lambda v: re.sub(r'[<>:"/\\|?*]', "", v).strip()
    for name in ("%s - %s.lrc" % (safe(artist), safe(title)), "%s.lrc" % safe(title)):
        path = os.path.join(LYRICS, name)
        if os.path.isfile(path) and os.path.dirname(os.path.abspath(path)) == os.path.abspath(LYRICS):
            try:
                with open(path, encoding="utf-8-sig", errors="replace") as f:
                    return parse_lrc(f.read(200000))
            except OSError:
                pass
    return []


async def current(tv, tv_id):
    hit = _seen.get(tv_id)
    if hit and time.time() - hit[0] < 2:
        return hit[1]
    try:
        out = await tv.adb("shell", "dumpsys media_session; echo @@UP; cat /proc/uptime", timeout=8)
    except Exception as e:
        log.debug("media session: %s", e)
        return None
    body, _, up = out.partition("@@UP")
    try:
        uptime_ms = float(up.split()[0]) * 1000
    except (ValueError, IndexError):
        uptime_ms = None
    now = parse(body, uptime_ms)
    _seen[tv_id] = (time.time(), now)
    return now


def routes(r, get_tv, tv_id_of):
    async def h_now(request):
        os.makedirs(LYRICS, exist_ok=True)
        now = await current(get_tv(), tv_id_of())
        if not now:
            return web.json_response({"ok": True, "now": None})
        info = await _lookup(now["title"], now["artist"])
        return web.json_response({"ok": True, "now": dict(now, duration=info["duration"], cover=info["release"],
                                                          lyrics=lyrics_for(now["title"], now["artist"]))})

    async def h_cover(request):
        rid = request.match_info["id"]
        if not re.fullmatch(r"[0-9a-f-]{36}", rid):
            raise web.HTTPNotFound()
        path = os.path.join(COVERS, rid + ".jpg")
        if not os.path.isfile(path):
            try:
                async with ClientSession(timeout=ClientTimeout(total=20), headers=UA) as s:
                    async with s.get("https://coverartarchive.org/release/%s/front-500" % rid) as resp:
                        if resp.status != 200:
                            raise web.HTTPNotFound()
                        raw = await resp.read()
            except web.HTTPException:
                raise
            except Exception as e:
                log.warning("cover: %s", e)
                raise web.HTTPNotFound()
            os.makedirs(COVERS, exist_ok=True)
            with open(path, "wb") as f:
                f.write(raw[:5 * 1024 * 1024])
        return web.FileResponse(path, headers={"Content-Type": "image/jpeg", "Cache-Control": "max-age=604800"})

    r.add_get("/api/nowplaying", h_now)
    r.add_get("/api/cover/{id}.jpg", h_cover)
