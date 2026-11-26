"""Cleaning a Wallpaper Engine scene before it is recorded, and making the recording loop without a jump.

A recording freezes whatever the scene draws, so a built-in clock would show the recording's time for ever (and sit
under the TV's own clock). Scenes keep their layers in scene.json (loose, or packed in scene.pkg). We make a COPY
of the wallpaper with text, clocks, players and visualisers hidden and record that; the downloaded files are never changed.
"""
import json
import os
import re
import shutil
import struct
import subprocess

# a script that reads the PC's clock
LIVE = re.compile(r"new Date\b|Date\.now|getHours|getMinutes|getSeconds|getDay\(|getDate\(|getMonth|getFullYear|"
                  r"toLocale(Time|Date)?String")
# layers that are not text but are clearly a clock (analog hands, flip digits). Anything else that merely reads the
# time (a day/night background) is left alone, or the picture itself would disappear.
HAND = re.compile(r"clock|hour|minute|second[ _-]?hand|\bdate\b", re.I)
# "now playing" scripts (Wallpaper Engine's media events and album art)
MEDIA = re.compile(r"media(Properties|Thumbnail|Playback|Status|Timeline)Changed|\$media")
# what widget layers are usually called
WIDGET = re.compile(r"visuali[sz]er|spectrum|equali[sz]er|audio[ _-]?bars?|media[ _-]?(info|player|centered)|music[ _-]?player|"
                    r"^player|now[ _-]?playing|(album|song)[ _-]?(cover|art\b|shadow|border)|progress[ _-]?bar", re.I)
BAR = re.compile(r"\bbars?\b|bar\.json|visuali", re.I)
BARS_EFFECT = re.compile(r"audio[ _]?bars?|oscilloscope|audioline|visuali[sz]er|spectrum", re.I)
NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)

_cache = {}


def _read_pkg(path):
    """(magic, [(name, bytes)]) of a scene.pkg: u32-length strings, an index of (name, offset, size), then the data."""
    with open(path, "rb") as f:
        d = f.read()
    pos = 0

    def u32():
        nonlocal pos
        v = struct.unpack_from("<I", d, pos)[0]
        pos += 4
        return v

    def text():
        nonlocal pos
        n = u32()
        v = d[pos:pos + n]
        pos += n
        return v

    magic = text()
    if not magic.startswith(b"PKGV"):
        raise ValueError("not a scene package")
    entries = [(text(), u32(), u32()) for _ in range(u32())]
    base = pos
    return magic, [(name, d[base + off:base + off + size]) for name, off, size in entries]


def _write_pkg(path, magic, files):
    def text(b):
        return struct.pack("<I", len(b)) + b

    head = [text(magic), struct.pack("<I", len(files))]
    off = 0
    for name, data in files:
        head.append(text(name) + struct.pack("<II", off, len(data)))
        off += len(data)
    with open(path, "wb") as f:
        f.write(b"".join(head))
        for _name, data in files:
            f.write(data)


def _switch(ob):
    """The user property that shows or hides this layer, when it is a plain on/off one."""
    v = ob.get("visible")
    u = v.get("user") if isinstance(v, dict) else None
    return u if isinstance(u, str) else None


def _num(v):
    if isinstance(v, dict):
        v = v.get("value")
    try:
        return [float(x) for x in str(v).split()]
    except ValueError:
        return []


def _is_picture(ob, width):
    """A layer big enough to be the artwork itself: never removed, whatever it is called or scripted to do."""
    img = str(ob.get("image") or "")
    if not img or "util/" in img or "solid" in img.lower() or not width:
        return False
    size, scale = _num(ob.get("size")), _num(ob.get("scale")) or [1.0, 1.0]
    return bool(size) and abs(size[0] * scale[0]) >= 0.8 * width


def _small(ob, width):
    size, scale = _num(ob.get("size")), _num(ob.get("scale")) or [1.0, 1.0]
    return bool(width and size) and abs(size[0] * scale[0]) < 0.3 * width


def _strip(scene):
    """Hide everything drawn on top of the picture that shows something live or looks like a widget: all text
    (clocks, dates, greetings, song names, system readouts), "now playing" players and album art, progress bars,
    and audio visualisers. Returns how many things were switched off."""
    objects = [o for o in scene.get("objects") or [] if isinstance(o, dict)]
    ortho = (scene.get("general") or {}).get("orthogonalprojection") or {}
    width = float(ortho.get("width") or 0) if isinstance(ortho, dict) else 0.0
    n = 0
    gone = []
    switches = set()
    for ob in objects:
        blob = json.dumps(ob)
        name = str(ob.get("name") or "")
        img = str(ob.get("image") or "")
        if "sound" in ob or _is_picture(ob, width):
            widget = False
        elif "text" in ob:
            widget = True
        else:
            widget = bool(WIDGET.search(name)
                          or (MEDIA.search(blob) and (not img or "util/" in img or "solid" in img.lower() or "album" in blob.lower()
                                                        or _small(ob, width)))
                          or (LIVE.search(blob) and HAND.search(name))
                          or ("registerAudioBuffers" in blob and (BAR.search(name) or BAR.search(img))))
        # audio bars painted by an effect: a plain colour block goes with it, a picture keeps itself and loses the effect
        bars = [e for e in ob.get("effects") or [] if isinstance(e, dict) and BARS_EFFECT.search(str(e.get("file") or ""))]
        if bars and not widget:
            if "solid" in img.lower():
                widget = True
            else:
                for e in bars:
                    e["visible"] = False
                    n += 1
        if widget:
            if "text" not in ob or LIVE.search(blob) or MEDIA.search(blob):
                switches.add(_switch(ob))
            if "text" in ob:
                ob["text"] = {"value": " "}     # no script, so nothing can fill it in again
            gone.append(ob)
    switches.discard(None)
    for ob in objects:
        if ob not in gone and _switch(ob) in switches and not _is_picture(ob, width):
            gone.append(ob)   # the same on/off switch: the clock's frame, the player's background and so on
    for ob in gone:
        ob["visible"] = False   # a plain value, so no script or setting turns it back on
        ob["alpha"] = 0.0
        n += 1
    return n


def _hide_clutter(raw):
    """(new scene.json bytes, how many things were switched off)"""
    scene = json.loads(raw.decode("utf-8-sig", "replace"))
    n = _strip(scene)
    return json.dumps(scene).encode("utf-8"), n


def clutter(folder):
    """How many clock, widget and visualiser things this scene has (0 = nothing to clean, or it can't be read)."""
    pkg = os.path.join(folder, "scene.pkg")
    src = pkg if os.path.isfile(pkg) else os.path.join(folder, "scene.json")
    try:
        key = (src, os.path.getmtime(src))
    except OSError:
        return 0
    if key not in _cache:
        try:
            if src == pkg:
                raw = dict(_read_pkg(pkg)[1]).get(b"scene.json", b"{}")
            else:
                with open(src, "rb") as f:
                    raw = f.read()
            _cache[key] = _hide_clutter(raw)[1]
        except (OSError, ValueError, struct.error, UnicodeError):
            _cache[key] = 0
    return _cache[key]


def clean_copy(folder, dest):
    """Copy the wallpaper to dest with its clocks hidden. Returns the project.json to open."""
    shutil.rmtree(dest, ignore_errors=True)
    shutil.copytree(folder, dest)
    pkg = os.path.join(dest, "scene.pkg")
    if os.path.isfile(pkg):
        magic, files = _read_pkg(pkg)
        files = [(n, _hide_clutter(d)[0] if n == b"scene.json" else d) for n, d in files]
        _write_pkg(pkg, magic, files)
    else:
        sj = os.path.join(dest, "scene.json")
        with open(sj, "rb") as f:
            new = _hide_clutter(f.read())[0]
        with open(sj, "wb") as f:
            f.write(new)
    return os.path.join(dest, "project.json")


def seamless_loop(ff, enc, src, out, seconds, fade=2.0):
    """Turn a clip of at least `seconds + fade` into a `seconds` long loop with no jump: it starts `fade` into the
    clip, and its last `fade` seconds dissolve into the clip's opening, so the final frame leads into the first."""
    graph = ("[0:v]fps=30,settb=AVTB,split[a][b];"
             "[a]trim=start=%.3f:end=%.3f,setpts=PTS-STARTPTS,fps=30[main];"
             "[b]trim=start=0:end=%.3f,setpts=PTS-STARTPTS,fps=30[head];"
             "[main][head]xfade=transition=fade:duration=%.3f:offset=%.3f,format=%s[v]"
             % (fade, seconds + fade, fade, fade, seconds - fade, "nv12" if enc == "h264_mf" else "yuv420p"))
    cmd = [ff, "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-filter_complex", graph, "-map", "[v]", "-an",
           "-c:v", enc, "-b:v", "7000k", "-maxrate", "9000k", "-bufsize", "14000k", "-g", "60",
           "-movflags", "+faststart"]
    if enc == "libx264":
        cmd += ["-preset", "medium", "-profile:v", "high", "-level", "4.1"]
    r = subprocess.run(cmd + [out], capture_output=True, text=True, timeout=600, encoding="utf-8", errors="replace",
                       creationflags=NOWIN | getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0))
    if r.returncode != 0 or not os.path.isfile(out) or os.path.getsize(out) < 50000:
        raise RuntimeError(((r.stderr or "").strip().splitlines() or ["making the loop failed"])[-1][:200])
