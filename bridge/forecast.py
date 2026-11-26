"""The hourly and 5-day forecast for the TV's Control Center (Open-Meteo: free, no account, no key).
Temperatures are Celsius, like /api/weather; the TV turns them into the unit it is set to."""
import logging
import time

from aiohttp import ClientSession, ClientTimeout, web

import config

log = logging.getLogger("forecast")
EVERY = 30 * 60
_cache = {"at": 0.0, "data": None}


def shape(j):
    """Open-Meteo's answer (asked with timeformat=unixtime) as the few things the TV draws."""
    cur, hr, day = j["current"], j["hourly"], j["daily"]
    off = int(j.get("utc_offset_seconds") or 0)
    now = int(cur["time"])
    start = max([i for i, t in enumerate(hr["time"]) if t <= now] or [0])
    hours = [{"at": hr["time"][i] + off, "temp": hr["temperature_2m"][i], "code": hr["weather_code"][i],
              "is_day": bool(hr["is_day"][i]), "rain": hr["precipitation_probability"][i] or 0}
             for i in range(start, min(start + 7, len(hr["time"])))]
    days = [{"at": t + off, "high": day["temperature_2m_max"][i], "low": day["temperature_2m_min"][i],
             "code": day["weather_code"][i], "rain": day["precipitation_probability_max"][i] or 0}
            for i, t in enumerate(day["time"][:5])]
    def first(k):   # today's sunrise or sunset, as local time
        v = (day.get(k) or [None])[0]
        return v + off if v else None
    return {"sunrise": first("sunrise"), "sunset": first("sunset"), "temp": cur["temperature_2m"], "feels": cur.get("apparent_temperature"), "code": int(cur["weather_code"]),
            "is_day": bool(cur.get("is_day")), "hours": hours, "days": days}


async def air(w):
    """The US air quality index now, or None."""
    try:
        async with ClientSession(timeout=ClientTimeout(total=8)) as s:
            async with s.get("https://air-quality-api.open-meteo.com/v1/air-quality",
                             params={"latitude": str(w["lat"]), "longitude": str(w["lon"]), "current": "us_aqi"}) as r:
                v = (await r.json())["current"]["us_aqi"]
        return None if v is None else int(v)
    except Exception as e:
        log.warning("air quality: %s", e)
        return None


async def get():
    if _cache["data"] and time.time() - _cache["at"] < EVERY:
        return _cache["data"]
    w = config.WEATHER
    params = {"latitude": str(w["lat"]), "longitude": str(w["lon"]), "timezone": w["timezone"], "forecast_days": "5",
              "timeformat": "unixtime", "current": "temperature_2m,apparent_temperature,weather_code,is_day",
              "hourly": "temperature_2m,weather_code,is_day,precipitation_probability",
              "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset"}
    try:
        async with ClientSession(timeout=ClientTimeout(total=8)) as s:
            async with s.get("https://api.open-meteo.com/v1/forecast", params=params) as r:
                data = shape(await r.json())
        data["place"] = w["place"]
        data["aqi"] = await air(w)
        _cache.update(at=time.time(), data=data)
    except Exception as e:   # keep the last good one
        log.warning("forecast: %s", e)
    return _cache["data"]


async def h_forecast(request):
    d = await get()
    if not d:
        return web.json_response({"ok": False, "error": "No forecast right now."}, status=503)
    return web.json_response(dict(d, ok=True))


def routes(r):
    r.add_get("/api/forecast", h_forecast)
