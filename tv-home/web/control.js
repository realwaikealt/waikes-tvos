/* Control Center on the TV: the weather ahead on the left, big tiles for the remote on the right.
   Only on a TV whose "Control Center" feature is on (app.js shows the button and the Settings row then).
   Needs window.TVOS_HOME from app.js. Like lights.js it takes the keys itself while open and wraps window.tv.back.
   Only transform and opacity move: no blur, no filters (the TV's WebView is weak).
   Layout ideas (tile grid, temperature range bars) from the MIT-licensed WacOS snapshot: see THIRD-PARTY-NOTICES.md. */
(function () {
  "use strict";
  var H = null, open = false, root = null, wx = null, wxErr = "", sleepEnds = null, choosing = false;
  var at = 0, si = 0, tick = null, lastKey = 0;
  var SLEEP = [0, 15, 30, 60, 90];
  var COLS = 2;
  var IDLE_CLOSE = 90000;   // left alone, it puts itself away

  function svg(d) { return '<svg viewBox="0 0 24 24">' + d + "</svg>"; }
  var IC = {
    cc: svg('<rect x="3" y="4.5" width="18" height="6.5" rx="3.25"/><circle cx="7" cy="7.75" r="1.3"/><rect x="3" y="13" width="18" height="6.5" rx="3.25"/><circle cx="17" cy="16.25" r="1.3"/>'),
    lights: svg('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'),
    sleep: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
    wall: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M4 18l5.5-5 4 3.5 3-2.5 4 3.5"/>'),
    saver: svg('<rect x="2.5" y="4" width="19" height="13" rx="2.5"/><path d="M8 21h8M10 8l5 2.5-5 2.5z"/>'),
    msg: svg('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z"/>'),
    gear: svg('<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>')
  };
  var WMO = { 0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy", 45: "Fog", 48: "Fog", 51: "Drizzle", 53: "Drizzle", 55: "Drizzle",
    56: "Drizzle", 57: "Drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Rain", 67: "Rain", 71: "Light snow", 73: "Snow",
    75: "Heavy snow", 77: "Snow", 80: "Showers", 81: "Showers", 82: "Heavy showers", 85: "Snow showers", 86: "Snow showers",
    95: "Storms", 96: "Storms", 99: "Storms" };

  var CSS =
    "#ccx{position:fixed;inset:0;z-index:66;background:rgba(0,0,0,.45);text-shadow:none;visibility:hidden;opacity:0;pointer-events:none;transition:opacity 180ms ease-out,visibility 0s linear 180ms}" +
    "#ccx.on{visibility:visible;opacity:1;pointer-events:auto;transition:opacity 220ms ease-out,visibility 0s}" +
    "#ccx .cp{position:absolute;right:3.5rem;top:9.5rem;width:84rem;max-width:94vw;display:flex;gap:1.25rem;padding:1.5rem;border-radius:2.25rem;background:var(--panel-bg,rgba(24,20,28,.96));color:#f5f5f7;box-shadow:0 2rem 5rem rgba(0,0,0,.6),inset 0 0 0 .0625rem rgba(255,255,255,.12);transform-origin:88% -2rem;transform:scale(.9);transition:transform 180ms ease-in}" +
    "#ccx.on .cp{transform:none;transition:transform 420ms var(--spring,cubic-bezier(.2,.9,.25,1.08))}" +
    "#ccx .wx{flex:1 1 0;min-width:0;border-radius:1.5rem;background:rgba(255,255,255,.07);padding:1.5rem 1.75rem}" +
    "#ccx svg{fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}" +
    "#ccx .now{display:flex;align-items:center;gap:1.25rem}" +
    "#ccx .now b{font-size:5rem;line-height:1;font-weight:300;letter-spacing:-.03em}" +
    "#ccx .now svg{width:3.25rem;height:3.25rem}" +
    "#ccx .now .who{margin-left:auto;text-align:right}" +
    "#ccx .big1{font-size:var(--fs-body,1.6rem);font-weight:650}" +
    "#ccx .dim{font-size:var(--fs-caption,1.2rem);color:rgba(255,255,255,.62)}" +
    "#ccx .hrs{display:flex;margin:1.25rem 0 1rem;padding:1rem 0;border-top:.0625rem solid rgba(255,255,255,.14);border-bottom:.0625rem solid rgba(255,255,255,.14)}" +
    "#ccx .hr{flex:1;display:flex;flex-direction:column;align-items:center;gap:.5rem;font-size:var(--fs-caption,1.2rem)}" +
    "#ccx .hr svg,#ccx .dy svg{width:1.9rem;height:1.9rem;flex:none}" +
    "#ccx .hr i,#ccx .dy i{font-style:normal;font-size:1rem;color:#8fd0ff;min-height:1.2rem}" +
    "#ccx .dy{display:flex;align-items:center;gap:.9rem;height:2.9rem;font-size:var(--fs-callout,1.4rem)}" +
    "#ccx .dy .dn{width:5.5rem;flex:none;font-weight:600}" +
    "#ccx .dy i{width:3rem;flex:none}" +
    "#ccx .dy .lo,#ccx .dy .hi{width:3rem;flex:none;text-align:right}" +
    "#ccx .dy .lo{color:rgba(255,255,255,.6)}" +
    "#ccx .rg{position:relative;flex:1;height:.55rem;border-radius:.3rem;background:rgba(255,255,255,.14)}" +
    "#ccx .rg u{position:absolute;top:0;bottom:0;border-radius:.3rem;background:linear-gradient(90deg,#7fd4ff,#ffd266,#ff9a4d)}" +
    "#ccx .rg s{position:absolute;top:50%;width:.8rem;height:.8rem;margin:-.4rem 0 0 -.4rem;border-radius:50%;background:#fff;box-shadow:0 0 0 .15rem #17121a}" +
    "#ccx .side{width:33rem;flex:none;display:flex;flex-direction:column;gap:1rem}" +
    "#ccx .clk{display:flex;align-items:baseline;justify-content:space-between;padding:0 .5rem}" +
    "#ccx .clk b{font-size:2.6rem;font-weight:650;letter-spacing:-.02em}" +
    "#ccx .grid2{display:flex;flex-wrap:wrap;gap:1rem}" +
    "#ccx .tl{width:16rem;height:8.25rem;padding:1.1rem 1.25rem;display:flex;flex-direction:column;justify-content:space-between;border-radius:1.5rem;background:rgba(255,255,255,.1);transition:transform 220ms var(--spring,ease-out),background 140ms,color 140ms}" +
    "#ccx .tl svg{width:2.35rem;height:2.35rem}" +
    "#ccx .tl b{display:block;font-size:var(--fs-callout,1.4rem);font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#ccx .tl small{display:block;font-size:1.05rem;opacity:.65;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#ccx .tl.lit{background:rgba(255,255,255,.28)}" +
    "#ccx .focus,#ccx .tl.focus,#ccx .slp span.focus{background:#fff;color:#17121a;transform:scale(1.045);box-shadow:0 .8rem 2rem rgba(0,0,0,.45)}" +
    "#ccx .slp{display:flex;gap:.6rem}" +
    "#ccx .slp span{flex:1;text-align:center;padding:.75rem 0;border-radius:999px;background:rgba(255,255,255,.1);font-size:var(--fs-caption,1.2rem);font-weight:600;transition:transform 200ms var(--spring,ease-out)}" +
    "#ccx .help{margin:0;padding:0 .5rem;min-height:1.6rem;font-size:1.1rem;color:rgba(255,255,255,.5)}";

  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function deg(c) { return c == null ? "–" : Math.round(H.unit() === "F" ? c * 9 / 5 + 32 : c) + "°"; }
  function hourLabel(h) { return H.get("clock") === "24" ? (h < 10 ? "0" : "") + h : (h % 12 || 12) + (h < 12 ? "am" : "pm"); }
  function minutesLeft() { return sleepEnds ? Math.max(0, Math.ceil((sleepEnds - Date.now()) / 60000)) : 0; }

  function tiles() {
    var out = [];
    if (H.featOn("govee") && window.TVOS_LIGHTS) out.push({ k: "lights", name: "Lights", note: "Open" });
    var m = minutesLeft();
    out.push({ k: "sleep", name: "Sleep timer", note: m ? "TV off in " + m + " min" : "Off", lit: !!m });
    if (window.TVOS_WP && H.featOn("wallpaper")) out.push({ k: "wall", name: "Wallpaper", note: "Choose a background" });
    if (window.TVSS && H.featOn("screensaver")) out.push({ k: "saver", name: "Screensaver", note: "Start now" });
    if (window.TVOS_MSG && H.featOn("messages")) {
      var n = window.TVOS_MSG.unread();
      out.push({ k: "msg", name: "Messages", note: n ? n + " new" : "Nothing new", lit: !!n });
    }
    out.push({ k: "gear", name: "Settings", note: "All settings" });
    return out;
  }

  function weatherHtml() {
    if (!wx) return '<div class="big1">Weather</div><div class="dim">' + esc(wxErr || "Getting the forecast…") + "</div>";
    var today = wx.days[0] || {};
    var h = '<div class="now">' + H.wxIcon(wx) + "<b>" + deg(wx.temp) + '</b><div class="who"><div class="big1">' + esc(wx.place) + '</div><div class="dim">' +
      esc(WMO[wx.code] || "") + " · feels " + deg(wx.feels) + '</div><div class="dim">High ' + deg(today.high) + "  Low " + deg(today.low) + "</div></div></div>";
    h += '<div class="hrs">' + wx.hours.map(function (x, i) {   // "at" is already local time, so read it as UTC
      return '<div class="hr"><span>' + (i ? hourLabel(new Date(x.at * 1000).getUTCHours()) : "Now") + "</span>" + H.wxIcon(x) +
        "<i>" + (x.rain >= 20 ? x.rain + "%" : "") + "</i><b>" + deg(x.temp) + "</b></div>";
    }).join("") + "</div>";
    var lo = Math.min.apply(null, wx.days.map(function (d) { return d.low; }));
    var hi = Math.max.apply(null, wx.days.map(function (d) { return d.high; }));
    var span = Math.max(1, hi - lo);
    function pos(v) { return Math.max(0, Math.min(100, (v - lo) / span * 100)); }
    h += wx.days.map(function (d, i) {
      var name = i ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(d.at * 1000).getUTCDay()] : "Today";
      return '<div class="dy"><span class="dn">' + name + "</span>" + H.wxIcon({ code: d.code, is_day: true }) + "<i>" + (d.rain >= 20 ? d.rain + "%" : "") +
        '</i><span class="lo">' + deg(d.low) + '</span><div class="rg"><u style="left:' + pos(d.low) + "%;width:" + Math.max(4, pos(d.high) - pos(d.low)) + '%"></u>' +
        (i ? "" : '<s style="left:' + pos(wx.temp) + '%"></s>') + '</div><span class="hi">' + deg(d.high) + "</span></div>";
    }).join("");
    return h;
  }
  function clockText() {
    var d = new Date(), m = d.getMinutes(), h = d.getHours();
    return (H.get("clock") === "24" ? (h < 10 ? "0" : "") + h : (h % 12 || 12)) + ":" + (m < 10 ? "0" : "") + m;
  }
  function paint() {
    if (!open) return;
    var list = tiles();
    if (at >= list.length) at = list.length - 1;
    var side = '<div class="clk"><b>' + clockText() + '</b><span class="dim">' +
      esc(new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })) + "</span></div>";
    side += '<div class="grid2">' + list.map(function (t, i) {
      return '<div class="tl' + (t.lit ? " lit" : "") + (!choosing && i === at ? " focus" : "") + '" data-k="' + t.k + '">' + (t.k === "gear" ? H.gearIcon : IC[t.k]) +
        "<div><b>" + esc(t.name) + "</b><small>" + esc(t.note) + "</small></div></div>";
    }).join("") + "</div>";
    if (choosing) side += '<div class="slp">' + SLEEP.map(function (v, i) { return "<span" + (i === si ? ' class="focus"' : "") + ">" + (v ? v + " min" : "Off") + "</span>"; }).join("") + "</div>";
    side += '<p class="help">' + (choosing ? "Left and right to choose. OK to set. Back to cancel." : "Arrows to choose. OK to use. Back to close.") + "</p>";
    root.querySelector(".side").innerHTML = side;
    var w = weatherHtml(), box = root.querySelector(".wx");
    if (box._html !== w) { box.innerHTML = w; box._html = w; }
  }

  function loadWeather() {
    if (!H.online()) { wxErr = "The computer isn't answering."; paint(); return; }
    H.api("GET", "/api/forecast", null, 12000).then(function (j) { wx = j; wxErr = ""; paint(); },
      function () { if (!wx) wxErr = "No forecast right now."; paint(); });
  }
  function loadSleep() {
    if (!H.online()) return;
    H.api("GET", "/api/sleep").then(function (j) { sleepEnds = j.ends ? Date.parse(j.ends) : null; H.sleepEnds(sleepEnds); paint(); }, function () {});
  }
  function setSleep(minutes) {
    choosing = false;
    sleepEnds = minutes ? Date.now() + minutes * 60000 : null;
    H.sleepEnds(sleepEnds);
    paint();
    H.api("POST", "/api/sleep", { minutes: minutes }).then(function (j) {
      if (j.ends !== undefined) { sleepEnds = j.ends ? Date.parse(j.ends) : null; H.sleepEnds(sleepEnds); paint(); }
    }, function () { loadSleep(); });
  }
  // close first, then open the other screen on the next turn so it does not see this same key press
  function go(fn, wait) { close(); setTimeout(fn, wait || 0); }
  function press() {
    var t = tiles()[at];
    if (!t) return;
    if (t.k === "sleep") { choosing = true; si = minutesLeft() ? 0 : 2; paint(); }
    else if (t.k === "lights") go(function () { window.TVOS_LIGHTS.open(); });
    else if (t.k === "wall") go(function () { window.TVOS_WP.open(); });
    else if (t.k === "saver") go(function () { window.TVSS.start(); }, 450);
    else if (t.k === "msg") go(function () { window.TVOS_MSG.openList(); });
    else if (t.k === "gear") go(function () { H.openSettings(); });
  }

  function build() {
    if (root) return;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    root = document.createElement("div"); root.id = "ccx"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Control Center");
    root.innerHTML = '<div class="cp"><div class="wx"></div><div class="side"></div></div>';
    document.body.appendChild(root);
    document.addEventListener("visibilitychange", function () { if (document.hidden && open) close(); });
  }
  function openScreen() {
    if (!H || open) return;
    build();
    open = true; at = 0; choosing = false; lastKey = Date.now();
    paint();
    root.classList.add("on");
    loadWeather(); loadSleep();
    tick = setInterval(function () {
      if (Date.now() - lastKey > IDLE_CLOSE) { close(); return; }
      paint();
    }, 5000);
  }
  function close() {
    open = false; choosing = false;
    clearInterval(tick);
    root.classList.remove("on");
  }
  function back() { if (choosing) { choosing = false; paint(); } else close(); }
  // a message popup or the screensaver sits above this panel: their keys are not ours
  function covered() { return !!document.querySelector(".msg-ov.on") || !!(window.TVSS && window.TVSS.isOn()); }
  function key(e) {
    if (!open || covered()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type !== "keydown") return;
    lastKey = Date.now();
    var a = H.arrowOf(e);
    if (a) {
      if (choosing) { if (a[0]) si = Math.max(0, Math.min(SLEEP.length - 1, si + a[0])); }
      else {
        var n = tiles().length;
        if (a[0] && Math.floor(at / COLS) === Math.floor((at + a[0]) / COLS) && at + a[0] >= 0 && at + a[0] < n) at += a[0];
        if (a[1]) { var next = at + a[1] * COLS; if (next >= 0 && next < n) at = next; }
      }
      paint();
      return;
    }
    if (H.isBack(e)) { back(); return; }
    if (H.isOk(e) && !e.repeat) { if (choosing) setSleep(SLEEP[si]); else press(); }
  }
  ["keydown", "keyup", "keypress"].forEach(function (t) { window.addEventListener(t, key, true); });

  window.TVOS_CC = { open: openScreen, icon: IC.cc, isOpen: function () { return open; } };

  function wrapTv(n) {   // the TV's Back key reaches the page through window.tv.back, not as a key press
    var T = window.tv;
    if (!T || !T.back) { if (n < 50) setTimeout(function () { wrapTv(n + 1); }, 200); return; }
    var ob = T.back;
    T.back = function () { if (open && !covered()) { back(); return; } return ob.apply(this, arguments); };
  }
  function start() {
    if (!window.TVOS_HOME) { setTimeout(start, 200); return; }
    H = window.TVOS_HOME;
    wrapTv(0);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
