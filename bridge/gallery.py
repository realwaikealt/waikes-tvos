"""The artwork screen saver: sections for every country, filled from four free-to-use sources.

Sources (and no others): Wikimedia Commons (only pictures its reviewers rated "featured" or "quality"), the Met, the
Art Institute of Chicago and the Cleveland Museum of Art (only works they released to the public domain / CC0).
Only large, wide pictures are used, and each keeps its title, maker, source and licence for the on-screen caption.

Work happens in two steps. A SURVEY asks the sources which pictures exist for a country (titles and credits only) and
saves a small cover per section. The pictures themselves are DOWNLOADED only for sections someone picked, shrunk to
TV size and kept in data/gallery/ under a size limit; the ones used longest ago go first when it is reached.
Sections with too few good pictures are not shown.
"""
import asyncio
import html
import io
import json
import logging
import os
import random
import re
import shutil
import struct
import time
import unicodedata
from urllib.parse import urlsplit

from aiohttp import ClientSession, ClientTimeout, web

import config
from gallery_places import ALL, FEATURED, REGIONS

log = logging.getLogger("gallery")
FOLDER = os.path.join(config.DATA, "gallery")
PICTURES = os.path.join(FOLDER, "img")
COVERS = os.path.join(FOLDER, "cover")
SURVEY = os.path.join(FOLDER, "survey.json")
UA = {"User-Agent": "asherOS-art/1.0", "AIC-User-Agent": "asherOS-art/1.0"}   # no personal details, ever
CAP = 10 * 1024 ** 3          # the owner's limit for saved pictures
KEEP_FREE = 5 * 1024 ** 3     # and the drive always keeps this much room
THIN = 8                      # fewer good pictures than this and a section is not shown
FRESH = 30 * 24 * 3600
VERSION = 2                   # raise it to make every survey run again
PER_SECTION = {"all": 48, "world": 60, "": 40}   # how many full pictures a picked section downloads
IMAGE_HOSTS = ("upload.wikimedia.org", "thumb.wikimedia.org", "images.metmuseum.org", "www.artic.edu", "openaccess-cdn.clevelandart.org")
API_HOSTS = ("commons.wikimedia.org", "collectionapi.metmuseum.org", "api.artic.edu", "openaccess-api.clevelandart.org")
GAP = {"commons.wikimedia.org": 2.4, "upload.wikimedia.org": 1.0, "thumb.wikimedia.org": 1.0, "api.artic.edu": .7, "www.artic.edu": 1.0,
       "collectionapi.metmuseum.org": .25, "images.metmuseum.org": .4, "openaccess-api.clevelandart.org": .5, "openaccess-cdn.clevelandart.org": .5}
GOOD = "haswbstatement:P6731=Q63348049|P6731=Q63348069 filemime:image/jpeg filew:>2400"   # featured or quality
BAD_TITLE = re.compile(r"\b(maps?|flags?|coat of arms|diagrams?|logos?|stamps?|banknotes?|coins?|locator|charts?|posters?|portraits?|nude|plan of|panneau|signs?)\b", re.I)

TYPES = [("all", "Everything"), ("ancient", "Ancient"), ("paintings", "Paintings & Prints"), ("early", "Early Modern"),
         ("places", "Famous Places"), ("nature", "Nature & Cities"), ("today", "Today")]
TYPE_IDS = [t for t, _ in TYPES][1:]
WORLD = [("world:all", "Everything"), ("world:places", "Famous Places"), ("world:nature", "Nature & Cities"),
         ("world:ancient", "Ancient"), ("world:paintings", "Paintings & Prints"), ("world:today", "Today"), ("random:country", "Random Country")]

_data = None            # the survey, kept in memory
_queue = []             # countries waiting to be surveyed, next first
_surveying = None
_survey_task = None
_fetch_task = None
_fetching = {}          # picture key -> its download, so one picture is never fetched twice at once
_last = {}              # host -> when it was last asked
_hold = {}              # host -> not before this time (the source asked us to slow down)
_locks = {}
_progress = {"have": 0, "want": 0}


# ---------------- small files ----------------
def _load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def _save(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".part", "w", encoding="utf-8") as f:
        json.dump(value, f)
    os.replace(path + ".part", path)


def survey_data():
    global _data
    if _data is None:
        kept = _load(SURVEY, {})
        _data = kept.get("places", {}) if kept.get("v") == VERSION else {}
    return _data


def _mine(what, tv):
    return os.path.join(FOLDER, "%s.%s.json" % (what, re.sub(r"[^a-z0-9-]", "", tv)))


def picks_of(tv):
    return [p for p in _load(_mine("picks", tv), []) if known(p)]


def hidden_of(tv):
    return set(_load(_mine("hidden", tv), []))


def known(section):
    if section in dict(WORLD):
        return True
    place, _, kind = str(section).partition(":")
    return place in ALL and kind in dict(TYPES)


# ---------------- asking the sources, politely ----------------
class Slow(Exception):
    pass


async def _get(session, url, hosts, params=None, headers=None, limit=40 * 1024 * 1024):
    """One GET from an allowed address only, no redirects, spaced out per site, and never more than `limit` bytes."""
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.hostname not in hosts or parts.port not in (None, 443) or parts.username:
        raise ValueError("not one of the picture sources: %s" % parts.hostname)
    host = parts.hostname
    lock = _locks.setdefault(host, asyncio.Lock())
    async with lock:
        wait = max(_last.get(host, 0) + GAP.get(host, 1) - time.time(), _hold.get(host, 0) - time.time())
        if wait > 0:
            await asyncio.sleep(wait)
        _last[host] = time.time()
        async with session.get(url, params=params, headers=headers, allow_redirects=False) as r:
            if r.status in (429, 503):
                try:
                    pause = int(r.headers.get("Retry-After", "60"))
                except ValueError:
                    pause = 60
                _hold[host] = time.time() + min(max(pause, 20), 900)
                raise Slow("%s asked to slow down" % host)
            if r.status not in (200, 206):
                raise ValueError("%s answered %d" % (host, r.status))
            got, size = [], 0
            async for chunk in r.content.iter_chunked(65536):
                got.append(chunk)
                size += len(chunk)
                if size > limit:
                    if headers and "Range" in headers:
                        break
                    raise ValueError("file too large")
            return b"".join(got)


async def _json(session, url, params=None):
    for attempt in range(4):
        try:
            return json.loads((await _get(session, url, API_HOSTS, params=params, limit=8 * 1024 * 1024)).decode("utf-8"))
        except Slow as e:
            log.info("%s", e)
            if attempt == 3:
                raise
    return {}


# ---------------- reading what the sources say ----------------
def _text(value, most=120):
    """Plain words out of a source's text (it can hold HTML)."""
    s = html.unescape(re.sub(r"<[^>]*>", " ", str(value or "")))
    s = " ".join(s.split())
    return s if len(s) <= most else s[:most - 1].rsplit(" ", 1)[0] + "…"


def _title(s):
    """A caption-worthy title: without a camera's file numbering at either end."""
    t = re.sub(r"^((19|20)\d{6}|\d{1,2})[ _.\-]+(?=\D)", "", s.strip())
    t = re.sub(r"([ _\-]+(\(?\d{1,5}\)?|[A-Z]{1,4}[_\-]?\d{3,}))+$", "", t).strip(" -_,")
    t = t if len(t) > 2 else s.strip()
    return t[:1].upper() + t[1:]


def _fold(s):
    return "".join(c for c in unicodedata.normalize("NFKD", str(s).lower()) if not unicodedata.combining(c))


def _wide(w, h, least=1600):
    try:
        w, h = int(w), int(h)
    except (TypeError, ValueError):
        return False
    return w >= least and h > 0 and 1.25 <= w / h <= 2.4


def _item(key, source, title, maker, date, license_, full, small, w, h, star=False, note=""):
    return {"k": key, "src": source, "title": _text(title, 90) or "Untitled", "maker": _text(maker, 60), "date": _text(date, 40),
            "lic": license_, "full": full, "small": small, "w": int(w), "h": int(h), "star": bool(star), "note": note}


def shape_commons(answer, must, since=0):
    """Wide, freely licensed, reviewer-rated photos that really are about `must`."""
    out = []
    pages = sorted((answer.get("query") or {}).get("pages", {}).values(), key=lambda p: p.get("index", 0))
    words = [w for w in re.split(r"[^a-z0-9]+", _fold(must)) if len(w) > 2]
    for p in pages:
        info = (p.get("imageinfo") or [{}])[0]
        meta = {k: v.get("value", "") for k, v in (info.get("extmetadata") or {}).items()}
        lic = _text(meta.get("LicenseShortName"), 30)
        if not re.match(r"^(CC0|Public domain|CC BY( |-SA ))", lic) or re.search(r"NC|ND", lic) or _text(meta.get("Restrictions")):
            continue
        if not _wide(info.get("width"), info.get("height")) or not info.get("thumburl"):
            continue
        name = str(p.get("title", "")).split(":", 1)[-1].rsplit(".", 1)[0].replace("_", " ")
        if BAD_TITLE.search(name):
            continue
        about = _fold(" ".join([name, _text(meta.get("ImageDescription"), 900), str(meta.get("Categories", "")), _text(meta.get("ObjectName"))]))
        if words and not all(w in about for w in words):
            continue
        taken = re.search(r"(18|19|20)\d\d", _text(meta.get("DateTimeOriginal")))
        if since and taken and int(taken.group(0)) < since:
            continue
        title = _text(meta.get("ObjectName"), 90)
        if not title or re.match(r"^(dsc|img|p\d|_?mg|\d)[ _\-\d]*", title, re.I):
            title = _text(name, 90)
        title = _title(title)
        maker = _text(meta.get("Artist"), 60)
        small = re.sub(r"/\d+px-", "/500px-", info["thumburl"])
        out.append(_item("w%d" % int(p["pageid"]), "Wikimedia Commons", title, maker, "", lic, info["thumburl"], small,
                         info.get("thumbwidth") or 1920, info.get("thumbheight") or 1080, "featured" in str(meta.get("Assessments", ""))))
    return out


def shape_aic(answer, names):
    out = []
    for a in answer.get("data") or []:
        thumb = a.get("thumbnail") or {}
        image = str(a.get("image_id") or "")
        place = str(a.get("place_of_origin") or "")
        if not re.match(r"^[0-9a-f-]{36}$", image) or not _wide(thumb.get("width"), thumb.get("height"), 1686):
            continue
        if not any(_fold(n) in _fold(place) for n in names):
            continue
        base = "https://www.artic.edu/iiif/2/%s/full/" % image
        w, h = int(thumb["width"]), int(thumb["height"])
        out.append(_item("a%d" % int(a["id"]), "Art Institute of Chicago", a.get("title"), a.get("artist_title"), a.get("date_display"),
                         "Public domain", base + "1686,/0/default.jpg", base + "600,/0/default.jpg", 1686, 1686 * h // w, a.get("is_boosted")))
    return out


def shape_cma(answer, names, anywhere=False):
    out = []
    for a in answer.get("data") or []:
        pics = a.get("images") or {}
        big, web_ = pics.get("print") or {}, pics.get("web") or {}
        culture = _fold(" ".join(a.get("culture") or []))
        if a.get("share_license_status") != "CC0" or not big.get("url") or not _wide(big.get("width"), big.get("height")):
            continue
        if not any((_fold(n) in culture) if anywhere else culture.startswith(_fold(n)) for n in names):
            continue
        who = ((a.get("creators") or [{}])[0].get("description") or "").split(" (")[0]
        out.append(_item("c%d" % int(a["id"]), "Cleveland Museum of Art", a.get("title"), who, a.get("creation_date"), "CC0",
                         big["url"], web_.get("url") or big["url"], big["width"], big["height"], a.get("is_highlight")))
    return out


def jpeg_size(head):
    """Width and height from the first part of a JPEG file."""
    i = 2
    if head[:2] != b"\xff\xd8":
        return None
    while i + 9 < len(head):
        if head[i] != 0xFF:
            i += 1
            continue
        mark = head[i + 1]
        if mark in (0xD8, 0x01, 0xFF) or 0xD0 <= mark <= 0xD7:
            i += 2 if mark != 0xFF else 1
            continue
        size = struct.unpack(">H", head[i + 2:i + 4])[0]
        if 0xC0 <= mark <= 0xCF and mark not in (0xC4, 0xC8, 0xCC):
            h, w = struct.unpack(">HH", head[i + 5:i + 9])
            return w, h
        i += 2 + size
    return None


async def _commons(session, search, must, since=0, many=20):
    answer = await _json(session, "https://commons.wikimedia.org/w/api.php", {
        "action": "query", "format": "json", "generator": "search", "gsrnamespace": "6", "gsrlimit": str(many),
        "gsrsearch": search + " " + GOOD, "prop": "imageinfo", "iiprop": "url|size|extmetadata", "iiurlwidth": "1920",
        "iiextmetadatafilter": "LicenseShortName|Artist|ObjectName|ImageDescription|Assessments|Restrictions|Categories|DateTimeOriginal"})
    return shape_commons(answer, must, since)


def _spread(lists):
    """Take turns between the lists, so no one landmark or source fills a section. A burst of near-identical
    shots from one photographer is held to two."""
    out, seen, alike = [], set(), {}
    for turn in range(max([len(x) for x in lists] or [0])):
        for one in lists:
            if turn < len(one):
                it = one[turn]
                series = (it["maker"], re.sub(r"[\d\W_]+", "", _fold(it["title"]))[:24])
                if it["k"] in seen or alike.get(series, 0) >= 2:
                    continue
                seen.add(it["k"])
                alike[series] = alike.get(series, 0) + 1
                out.append(it)
    out.sort(key=lambda x: not x["star"])   # the ones the source rates highest come first (stable)
    return out


async def _photos(session, queries, most=60):
    got = []
    for search, must, since in queries:
        try:
            found = await _commons(session, search, must, since)
        except Exception as e:
            log.warning("commons %s: %s", search, e)
            continue
        found.sort(key=lambda x: not x["star"])
        got.append(found[:12])
    return _spread(got)[:most]


async def _aic(session, names, since, until, kinds):
    must = [{"term": {"is_public_domain": True}}, {"exists": {"field": "image_id"}},
            {"bool": {"should": [{"match_phrase": {"place_of_origin": n}} for n in names], "minimum_should_match": 1}}]
    when = {}
    if since is not None:
        when["gte"] = since
    if until is not None:
        when["lte"] = until
    must.append({"range": {"date_end": when}})
    if kinds:
        must.append({"bool": {"should": [{"match_phrase": {"artwork_type_title": k}} for k in kinds], "minimum_should_match": 1}})
    q = {"query": {"bool": {"must": must}}, "limit": 100,
         "fields": ["id", "title", "artist_title", "date_display", "place_of_origin", "image_id", "thumbnail", "is_boosted"]}
    return shape_aic(await _json(session, "https://api.artic.edu/api/v1/artworks/search", {"params": json.dumps(q)}), names)


async def _cma(session, name, since, until, kind, anywhere):
    p = {"cc0": "1", "has_image": "1", "culture": name, "limit": "100"}
    if since is not None:
        p["created_after"] = str(since)
    if until is not None:
        p["created_before"] = str(until)
    if kind:
        p["type"] = kind
    return shape_cma(await _json(session, "https://openaccess-api.clevelandart.org/api/artworks/", p), [name], anywhere)


FLAT = re.compile(r"paint|print|drawing|watercolou?r|woodblock|woodcut|etching|engraving|lithograph|scroll|album leaf|folding screen|photograph", re.I)


def is_flat_art(o):
    """Whether a Met object is a picture (a painting, print, drawing or photograph) rather than a thing."""
    return bool(FLAT.search(" ".join(str(o.get(k) or "") for k in ("classification", "objectName"))))


async def _met(session, name, since, until, want, flat=False):
    """The Met says nothing about picture sizes, so the start of each file is read to find out. Used to fill gaps."""
    ids = (await _json(session, "https://collectionapi.metmuseum.org/public/collection/v1.1/search",
                       {"q": "*", "geoLocation": name, "hasImages": "true", "dateBegin": str(since if since is not None else -8000),
                        "dateEnd": str(until if until is not None else 2000), "limit": "60"})).get("objectIDs") or []
    out = []
    for oid in ids[:36]:
        if len(out) >= want:
            break
        try:
            o = await _json(session, "https://collectionapi.metmuseum.org/public/collection/v1/objects/%d" % int(oid))
            full = str(o.get("primaryImage") or "")
            if not o.get("isPublicDomain") or not full or (flat and not is_flat_art(o)):
                continue
            size = jpeg_size(await _get(session, full, IMAGE_HOSTS, headers={"Range": "bytes=0-262143"}, limit=262144))
            if not size or not _wide(*size):
                continue
            out.append(_item("m%d" % int(oid), "The Met", o.get("title"), o.get("artistDisplayName"), o.get("objectDate"), "Public domain",
                             full, str(o.get("primaryImageSmall") or full), size[0], size[1], o.get("isHighlight")))
        except Exception as e:
            log.debug("met %s: %s", oid, e)
    return out


async def _museums(session, place, since, until, aic_kinds, cma_kinds):
    names = place["museum"]
    wider = place.get("wider")

    async def ask(label, coro):
        try:
            return await coro
        except Exception as e:
            log.warning("%s: %s", label, e)
            return []

    got = [await ask("aic", _aic(session, names, since, until, aic_kinds))]
    for kind in cma_kinds or [None]:
        got.append(await ask("cleveland", _cma(session, names[-1] if names[0] == "United States" else names[0], since, until, kind, False)))
    if sum(len(x) for x in got) < 16:
        got.append(await ask("met", _met(session, names[0], since, until, 14, bool(aic_kinds))))
    if wider:
        more = [await ask("aic", _aic(session, [wider], since, until, aic_kinds))]
        for kind in cma_kinds or [None]:
            more.append(await ask("cleveland", _cma(session, wider, since, until, kind, True)))
        for x in more:
            for it in x:
                it["note"] = wider + " (wider region)"
        got += more
    return _spread(got)[:60]


def _queries(place):
    name = place.get("search") or place["name"]
    if place.get("generic"):
        cap = place["capital"]
        return {"places": [('%s "%s"' % (w, name), name, 0) for w in ("castle", "temple", "church", "mosque", "ruins", "monument", "palace")],
                "nature": [('%s "%s"' % (w, name), name, 0) for w in ("landscape", "mountain", "lake", "coast", "waterfall")] + [('"%s" skyline' % cap, cap, 0)],
                "today": [('"%s" street' % cap, cap, 2005), ('"%s" city' % cap, cap, 2005)] + [('%s "%s"' % (w, name), name, 2005) for w in ("market", "festival", "food", "architecture modern")]}
    cities = place["cities"]
    return {"places": [('"%s"' % x, x, 0) for x in place["places"]],
            # many named spots have no reviewed photo, so broader searches follow them
            "nature": [('"%s"' % x, x, 0) for x in place["nature"]] + [('"%s" skyline' % c, c, 0) for c in cities[:3]]
                      + [('%s "%s"' % (w, name), name, 0) for w in ("landscape", "mountain", "waterfall", "coast")],
            "today": [('"%s" street' % c, c, 2005) for c in cities] + [("%s %s" % (name, w), name, 2005) for w in ("festival", "market", "food")]
                     + [('"%s" modern architecture' % cities[0], cities[0], 2005)]}


async def survey(session, pid):
    place = ALL[pid]
    old = place.get("old", 600)
    sections = {
        "ancient": await _museums(session, place, None, old, None, None),
        "paintings": await _museums(session, place, old + 1, 1849, ["Painting", "Print", "Drawing and Watercolor"], ["Painting", "Print"]),
        "early": await _museums(session, place, 1850, 1945, ["Painting", "Print", "Drawing and Watercolor", "Photograph"], ["Painting", "Print", "Photograph"]),
    }
    taken = set()
    for kind, queries in _queries(place).items():
        found = [x for x in await _photos(session, queries) if x["k"] not in taken]
        taken.update(x["k"] for x in found)
        sections[kind] = found
    sections = {k: v for k, v in sections.items() if len(v) >= THIN}
    result = {"at": time.time(), "sections": sections}
    # a small cover for each section that will be shown, a different picture for each
    used = set()
    for kind in ["all"] + [k for k in TYPE_IDS if k in sections]:
        pool = _pool(result, kind)
        for it in [x for x in pool if x["k"] not in used][:4]:
            try:
                await _cover(session, it)
            except Exception as e:
                log.warning("cover %s: %s", it["k"], e)
                continue
            used.add(it["k"])
            result.setdefault("covers", {})[kind] = it["k"]
            break
    return result


def _pool(result, kind):
    """The pictures of one section of one country. "all" takes turns between the sections."""
    sections = result.get("sections", {})
    if kind == "all":
        order = [k for k in ("places", "nature", "paintings", "ancient", "today", "early") if k in sections]
        return _spread([sections[k] for k in order])
    return sections.get(kind, [])


# ---------------- what a section holds ----------------
def pictures_for(section, hidden=(), data=None, day=None):
    """Every picture in a section (best first, none hidden), each with its country's name."""
    data = survey_data() if data is None else data
    place, _, kind = section.partition(":")
    if place == "random":
        place, kind = random_country(data, day), "all"
    if place == "world":
        lists = [[dict(x, place=ALL[pid]["name"]) for x in _pool(data[pid], kind)] for pid in sorted(data) if pid in ALL]
        rng = random.Random(section + str(day if day is not None else int(time.time() // 86400)))
        rng.shuffle(lists)
        found = _spread(lists)
    elif place in data and place in ALL:
        found = [dict(x, place=ALL[place]["name"]) for x in _pool(data[place], kind)]
    else:
        found = []
    return [x for x in found if x["k"] not in hidden]


def random_country(data, day=None):
    """Another country each day, from the ones that have enough to show."""
    ready = sorted(p for p in data if p in ALL and len(_pool(data[p], "all")) >= THIN)
    if not ready:
        return ""
    return random.Random("country-%d" % (day if day is not None else int(time.time() // 86400))).choice(ready)


def wanted(tv_picks, hidden=(), data=None):
    """The full pictures to have on disk, taking turns between the picked sections."""
    lists = []
    for s in tv_picks:
        most = PER_SECTION["world"] if s.startswith("world:") else PER_SECTION.get(s.partition(":")[2], PER_SECTION[""])
        if s == "random:country":
            most = PER_SECTION["all"]
        lists.append(pictures_for(s, hidden, data)[:most])
    out, seen = [], set()
    for turn in range(max([len(x) for x in lists] or [0])):
        for one in lists:
            if turn < len(one) and one[turn]["k"] not in seen:
                seen.add(one[turn]["k"])
                out.append(one[turn])
    return out


# ---------------- pictures on disk ----------------
def path_of(key, folder=None):
    if not re.match(r"^[wacm]\d{1,12}$", key):
        raise ValueError("bad picture name")
    return os.path.join(folder or PICTURES, key + ".jpg")


def _shrink(raw, dest, size=(1920, 1080), crop=False):
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = 150_000_000
    im = Image.open(io.BytesIO(raw), formats=["JPEG"])
    im.draft("RGB", (size[0], size[1]))
    im = im.convert("RGB")
    if crop:
        im = ImageOps.fit(im, size, Image.LANCZOS)
    else:
        im.thumbnail(size, Image.LANCZOS)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    im.save(dest + ".part", "JPEG", quality=80 if crop else 86, optimize=True, progressive=False)
    os.replace(dest + ".part", dest)


async def _cover(session, item):
    dest = path_of(item["k"], COVERS)
    if os.path.isfile(dest):
        return
    raw = await _get(session, item["small"], IMAGE_HOSTS)
    await asyncio.get_running_loop().run_in_executor(None, _shrink, raw, dest, (480, 270), True)


async def _download(session, item):
    dest = path_of(item["k"])
    if os.path.isfile(dest):
        return dest
    raw = await _get(session, item["full"], IMAGE_HOSTS)
    await asyncio.get_running_loop().run_in_executor(None, _shrink, raw, dest)
    return dest


def used_bytes():
    total = 0
    for folder in (PICTURES, COVERS):
        try:
            total += sum(e.stat().st_size for e in os.scandir(folder) if e.is_file())
        except OSError:
            pass
    return total


def evict(keep, cap=None, folder=None):
    """Remove the pictures used longest ago until under the limit. Never one in `keep`."""
    cap = CAP if cap is None else cap
    folder = folder or PICTURES
    try:
        files = [(e.stat().st_mtime, e.stat().st_size, e.path, e.name[:-4]) for e in os.scandir(folder) if e.name.endswith(".jpg")]
    except OSError:
        return 0
    total, gone = sum(f[1] for f in files), 0
    for _, size, path, key in sorted(files):
        if total <= cap:
            break
        if key in keep:
            continue
        try:
            os.remove(path)
        except OSError:
            continue
        total -= size
        gone += 1
    return gone


# ---------------- the two background jobs ----------------
def _session():
    return ClientSession(timeout=ClientTimeout(total=120, sock_read=40), headers=UA)


def _stale(pid):
    kept = survey_data().get(pid)
    return not kept or time.time() - kept.get("at", 0) > FRESH


def ask_survey(places, first=False):
    global _survey_task
    for pid in (reversed(places) if first else places):
        if pid not in ALL or not _stale(pid) or pid == _surveying:
            continue
        if pid in _queue:
            if not first:
                continue
            _queue.remove(pid)
        if first:
            _queue.insert(0, pid)
        else:
            _queue.append(pid)
    if _queue and (_survey_task is None or _survey_task.done()):
        _survey_task = asyncio.ensure_future(_survey_all())


async def _survey_all():
    global _surveying
    async with _session() as session:
        while _queue:
            _surveying = _queue.pop(0)
            try:
                result = await survey(session, _surveying)
                # nothing at all usually means the internet or a source was down: try again another day
                if result["sections"] or ALL[_surveying].get("generic"):
                    survey_data()[_surveying] = result
                    _save(SURVEY, {"v": VERSION, "places": survey_data()})
                    log.info("surveyed %s: %s", _surveying, ", ".join("%s %d" % (k, len(v)) for k, v in result["sections"].items()) or "nothing good enough")
                    start_fetching()
            except Exception:
                log.exception("survey %s", _surveying)
            _surveying = None


def start_fetching():
    global _fetch_task
    if _fetch_task is None or _fetch_task.done():
        _fetch_task = asyncio.ensure_future(_fetch_picked())


def downloading_for(tv):
    """What gets downloaded for a TV: its picks. With none, "everything around the world", but only once its artwork
    screen saver has really been used."""
    return picks_of(tv) or (["world:all"] if _load(_mine("default", tv), False) else [])


def _all_wanted():
    out, seen = [], set()
    for tv in [t["id"] for t in config.TVS]:
        for it in wanted(downloading_for(tv), hidden_of(tv)):
            if it["k"] not in seen:
                seen.add(it["k"])
                out.append(it)
    return out


async def _fetch_picked():
    failed = set()
    async with _session() as session:
        while True:
            want = _all_wanted()
            missing = [x for x in want if x["k"] not in failed and not os.path.isfile(path_of(x["k"]))]
            _progress.update(want=len(want), have=sum(os.path.isfile(path_of(x["k"])) for x in want))
            if not missing:
                return
            if shutil.disk_usage(config.DATA).free < KEEP_FREE:
                log.warning("not enough free space for more pictures")
                return
            it = missing[0]
            try:
                await one_picture(session, it)
            except Slow as e:
                log.info("%s", e)
                continue
            except Exception as e:
                log.warning("picture %s: %s", it["k"], e)
                failed.add(it["k"])
                continue
            keep = {x["k"] for x in want}
            evict(keep, CAP - 64 * 1024 * 1024)
            if used_bytes() > CAP:
                log.warning("the picture limit is full")
                return


async def one_picture(session, item):
    task = _fetching.get(item["k"])
    if not task:
        task = _fetching[item["k"]] = asyncio.ensure_future(_download(session, item))
        task.add_done_callback(lambda t, k=item["k"]: (_fetching.pop(k, None), t.cancelled() or t.exception()))
    return await asyncio.shield(task)


# ---------------- what the TV asks ----------------
def _tv():
    return config.CURRENT_TV.get()


def _card(pid, kind, title, result):
    key = (result.get("covers") or {}).get(kind)
    note = ""
    wider = ALL[pid].get("wider")
    if wider and kind in ("ancient", "paintings", "early") and any(x.get("note") for x in result["sections"].get(kind, [])):
        note = "Includes wider %s art" % wider
    return {"id": "%s:%s" % (pid, kind), "title": title, "count": len(_pool(result, kind)), "cover": key or "", "note": note}


def country_cards(pid, data):
    result = data.get(pid)
    if not result or len(_pool(result, "all")) < THIN:
        return []
    return [_card(pid, kind, title, result) for kind, title in TYPES if kind == "all" or kind in result["sections"]]


def _world_cards(data):
    out, used = [], set()
    for sid, title in WORLD:
        found = pictures_for(sid, data=data)
        if len(found) < THIN:
            continue
        covered = [x["k"] for x in found if os.path.isfile(path_of(x["k"], COVERS))]
        cover = next((k for k in covered if k not in used), covered[0] if covered else "")   # no two alike in the row
        used.add(cover)
        card = {"id": sid, "title": title, "count": len(found), "cover": cover, "note": ""}
        if sid == "random:country":
            card["note"] = "A new country each day: today %s" % ALL[random_country(data)]["name"]
        out.append(card)
    return out


async def h_menu(request):
    tv, data = _tv(), survey_data()
    mine = picks_of(tv)
    featured = [pid for _, ids in REGIONS for pid in ids]
    ask_survey(featured + [p.partition(":")[0] for p in mine])
    rows = [{"id": "world", "title": "Around the World", "cards": _world_cards(data)}]
    # countries picked or opened from All Countries come right after the world row
    opened = [p.partition(":")[0] for p in mine] + _load(_mine("opened", tv), [])
    extra = []
    for pid in opened:
        if pid in ALL and pid not in featured and pid not in extra:
            extra.append(pid)
    for pid in extra:
        rows.append({"id": pid, "title": ALL[pid]["name"], "group": "Your Countries", "cards": country_cards(pid, data),
                     "state": "ready" if pid in data else "looking"})
    for region, ids in REGIONS:
        for pid in ids:
            cards = country_cards(pid, data)
            rows.append({"id": pid, "title": ALL[pid]["name"], "group": region, "cards": cards, "state": "ready" if pid in data else "looking"})
    countries = sorted(({"id": p, "name": v["name"], "state": ("none" if not country_cards(p, data) else "ready") if p in data else ""}
                        for p, v in ALL.items()), key=lambda x: x["name"])
    want = wanted(downloading_for(tv), hidden_of(tv), data)
    have = sum(os.path.isfile(path_of(x["k"])) for x in want)
    if have < len(want):
        start_fetching()
    return web.json_response({"ok": True, "rows": rows, "countries": countries, "picks": mine, "hidden": len(hidden_of(tv)),
                              "looking": ALL[_surveying]["name"] if _surveying else "", "waiting": len(_queue),
                              "pictures": {"have": have, "want": len(want)}, "space": {"used": used_bytes(), "limit": CAP}})


async def _body(request):
    try:
        data = await request.json()
    except ValueError:
        raise web.HTTPBadRequest(text="not JSON")
    return data if isinstance(data, dict) else {}


async def h_picks(request):
    body = await _body(request)
    new = []
    for s in body.get("picks") or []:
        if isinstance(s, str) and known(s) and s not in new:
            new.append(s)
    new = new[:60]
    _save(_mine("picks", _tv()), new)
    ask_survey([p.partition(":")[0] for p in new], first=True)
    start_fetching()
    return web.json_response({"ok": True, "picks": new})


async def h_open(request):
    """A country chosen from All Countries: look for its pictures now and give it a row."""
    pid = str((await _body(request)).get("id") or "")
    if pid not in ALL:
        raise web.HTTPNotFound()
    opened = [p for p in _load(_mine("opened", _tv()), []) if p != pid]
    _save(_mine("opened", _tv()), ([pid] + opened)[:12])
    ask_survey([pid], first=True)
    return web.json_response({"ok": True})


async def h_play(request):
    """The screen saver's pictures: the picked sections (or Everything around the world), shuffled, ready ones only."""
    tv, data = _tv(), survey_data()
    mine = picks_of(tv) or ["world:all"]
    hidden = hidden_of(tv)
    peek = "peek" in request.query   # the small preview in Settings: shows what is there, downloads nothing
    if not peek:
        if not picks_of(tv) and not _load(_mine("default", tv), False):
            _save(_mine("default", tv), True)
        ask_survey([p.partition(":")[0] for p in mine] + [pid for _, ids in REGIONS for pid in ids])
    want = wanted(mine, hidden, data)
    ready = [x for x in want if os.path.isfile(path_of(x["k"]))]
    if len(ready) < len(want) and not peek:
        start_fetching()
    random.shuffle(ready)
    items = [{"id": x["k"], "title": x["title"], "place": x["place"], "note": x.get("note", ""), "maker": x["maker"], "date": x["date"],
              "source": x["src"], "license": x["lic"], "w": x["w"], "h": x["h"]} for x in ready[:150]]
    return web.json_response({"ok": True, "items": items, "ready": len(ready), "want": len(want)})


async def h_hide(request):
    key = str((await _body(request)).get("id") or "")
    if not re.match(r"^[wacm]\d{1,12}$", key):
        raise web.HTTPBadRequest(text="bad picture")
    hidden = [k for k in _load(_mine("hidden", _tv()), []) if k != key] + [key]
    _save(_mine("hidden", _tv()), hidden[-2000:])
    start_fetching()   # another picture takes its place
    return web.json_response({"ok": True, "hidden": len(hidden)})


async def h_unhide(request):
    _save(_mine("hidden", _tv()), [])
    start_fetching()
    return web.json_response({"ok": True, "hidden": 0})


def _file(request, folder, touch):
    try:
        dest = path_of(request.match_info["key"], folder)
    except ValueError:
        raise web.HTTPNotFound()
    if not os.path.isfile(dest):
        raise web.HTTPNotFound()
    if touch:
        try:
            os.utime(dest)   # shown just now, so it is not the first to be removed
        except OSError:
            pass
    return web.FileResponse(dest, headers={"Cache-Control": "max-age=604800"})


async def h_picture(request):
    return _file(request, PICTURES, True)


async def h_cover(request):
    return _file(request, COVERS, False)


def routes(r):
    r.add_get("/api/gallery/menu", h_menu)
    r.add_get("/api/gallery/play", h_play)
    r.add_post("/api/gallery/picks", h_picks)
    r.add_post("/api/gallery/open", h_open)
    r.add_post("/api/gallery/hide", h_hide)
    r.add_post("/api/gallery/unhide", h_unhide)
    r.add_get("/api/gallery/img/{key}.jpg", h_picture)
    r.add_get("/api/gallery/cover/{key}.jpg", h_cover)
