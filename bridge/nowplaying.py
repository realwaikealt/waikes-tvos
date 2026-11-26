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
        head, _, album = md.group(1).strip().rpartition(", ")
        if not head:
            head, album = album, ""
        bits = head.split(", ")
        # "title, artists, album": titles rarely have commas, several artists always do, so try the first comma first
        splits = [(", ".join(bits[:i]), ", ".join(bits[i:])) for i in range(1, len(bits))] or [(head, "")]
        title, artist = splits[0]
        album = "" if album == "null" else album
        artist = "" if artist == "null" else artist
        if not title or title == "null":
            continue
        playing = int(st.group(1)) == 3
        pos = max(0, int(st.group(2)))
        if playing and uptime_ms:
            pos += max(0, int((uptime_ms - int(st.group(4))) * float(st.group(3))))
        hit = {"package": pkg.group(1), "app": MUSIC[pkg.group(1)], "title": title, "artist": artist,
               "album": album, "playing": playing, "position": pos // 1000, "splits": splits[:3]}
        if playing:
            return hit
        best = best or hit
    return best


async def _search(s, title, artist):
    global _mb_at
    wait = 1.1 - (time.time() - _mb_at)
    _mb_at = time.time() + max(0, wait)
    if wait > 0:
        await asyncio.sleep(wait)
    clean = lambda v: re.sub(r'["\\]', " ", v)
    query = 'recording:"%s" AND artist:"%s"' % (clean(title), clean(artist.split(", ")[0]))
    async with s.get("https://musicbrainz.org/ws/2/recording", params={"query": query, "limit": "25", "fmt": "json"}) as r:
        r.raise_for_status()
        return [x for x in (await r.json()).get("recordings") or [] if int(x.get("score") or 0) >= 90]


def groups(recordings):
    """Album ids to try for a cover: real albums and singles before compilations."""
    ranked = []
    for rec in recordings:
        for rel in rec.get("releases") or []:
            g = rel.get("release-group") or {}
            if not g.get("id"):
                continue
            rank = (bool(g.get("secondary-types")), rel.get("status") != "Official",
                    {"Album": 0, "Single": 1, "EP": 1}.get(g.get("primary-type"), 2), rel.get("date") or "9999")
            ranked.append((rank, g["id"]))
    out = []
    for _, gid in sorted(ranked):
        if gid not in out:
            out.append(gid)
    return out


async def _cover(s, gid):
    """True once this album's cover is saved here."""
    if not re.fullmatch(r"[0-9a-f-]{36}", gid):
        return False
    path = os.path.join(COVERS, gid + ".jpg")
    if os.path.isfile(path):
        return True
    async with s.get("https://coverartarchive.org/release-group/%s/front-500" % gid) as r:
        if r.status != 200:
            return False
        raw = await r.read()
    if len(raw) > 5 * 1024 * 1024:
        return False
    os.makedirs(COVERS, exist_ok=True)
    with open(path, "wb") as f:
        f.write(raw)
    return True


async def _lookup(splits):
    """The right title and artists, the song's length and a saved cover, once per song."""
    key = tuple(splits[0])
    if key in _info:
        return _info[key]
    out = {"title": key[0], "artist": key[1], "duration": None, "cover": None}
    try:
        async with ClientSession(timeout=ClientTimeout(total=15), headers=UA) as s:
            for title, artist in splits:
                found = await _search(s, title, artist)
                if not found:
                    continue
                out.update(title=title, artist=artist)
                out["duration"] = next((x["length"] // 1000 for x in found if x.get("length")), None)
                for gid in groups(found)[:5]:
                    if await _cover(s, gid):
                        out["cover"] = gid
                        break
                break
    except Exception as e:
        log.warning("song lookup: %s", e)
        return out   # not kept, so it is asked again later
    if len(_info) > 300:
        _info.clear()
    _info[key] = out
    return out


def _blur(path, out):
    """A cover turned into the soft colour wash behind the music screen."""
    from PIL import Image, ImageEnhance, ImageFilter
    im = Image.open(path).convert("RGB").resize((96, 96)).filter(ImageFilter.GaussianBlur(12))
    ImageEnhance.Brightness(ImageEnhance.Color(im).enhance(1.4)).enhance(0.62).resize((480, 480)).save(out + ".part", "JPEG", quality=88)
    os.replace(out + ".part", out)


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
        info = dict(await _lookup(now["splits"]))
        cover = info.pop("cover")
        song = {k: v for k, v in now.items() if k != "splits"}
        song.update(info, cover=cover)
        return web.json_response({"ok": True, "now": dict(song, lyrics=lyrics_for(song["title"], song["artist"]))})

    async def h_cover(request):
        rid = request.match_info["id"]
        if not re.fullmatch(r"[0-9a-f-]{36}", rid):
            raise web.HTTPNotFound()
        path = os.path.join(COVERS, rid + ".jpg")
        if not os.path.isfile(path):
            raise web.HTTPNotFound()
        return web.FileResponse(path, headers={"Content-Type": "image/jpeg", "Cache-Control": "max-age=604800"})

    async def h_cover_blur(request):
        rid = request.match_info["id"]
        path = os.path.join(COVERS, rid + ".jpg")
        if not re.fullmatch(r"[0-9a-f-]{36}", rid) or not os.path.isfile(path):
            raise web.HTTPNotFound()
        out = os.path.join(COVERS, rid + "-blur.jpg")
        if not os.path.isfile(out):
            await asyncio.get_running_loop().run_in_executor(None, _blur, path, out)
        return web.FileResponse(out, headers={"Content-Type": "image/jpeg", "Cache-Control": "max-age=604800"})

    r.add_get("/api/cover-blur/{id}.jpg", h_cover_blur)
    r.add_get("/api/nowplaying", h_now)
    r.add_get("/api/cover/{id}.jpg", h_cover)
