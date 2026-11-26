/* The Lights screen on the TV: the same Govee lights centre as the phone, made for the remote.
   Only on a TV whose "Govee lights" feature is on (app.js shows the bulb button and the Settings row then).
   Talks to the bridge's /api/govee routes. Needs window.TVOS_HOME from app.js; like wallpaper.js it takes the keys
   itself while open and wraps window.tv.back. Only transform and opacity move: no blur, no filters. */
(function () {
  "use strict";
  var H = null, open = false, data = null, err = "", busy = false;
  var rows = [], ri = 0, ci = 0, target = "all", pollT = null, sendT = null, pending = null, root = null;
  var keepUntil = 0;   // after a press, show what was asked for until the light has caught up

  var COLORS = [["Red", [255, 40, 40]], ["Orange", [255, 130, 20]], ["Amber", [255, 190, 60]], ["Green", [40, 220, 90]],
    ["Teal", [30, 200, 200]], ["Blue", [50, 90, 255]], ["Purple", [150, 70, 255]], ["Pink", [255, 80, 170]],
    ["Warm white", null, 2700, "#ffd9a0"], ["Cool white", null, 6500, "#dbe8ff"]];
  var BULB = '<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></svg>';
  var SYNC = '<svg viewBox="0 0 24 24"><path d="M4 7h16v10H4zM8 21h8M12 17v4M8 12c1.5-3 2.5 3 4 0s2.5 3 4 0"/></svg>';
  var FIND = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
  var OFF = '<svg viewBox="0 0 24 24"><path d="M12 3v9M6.6 6.6a8 8 0 1 0 10.8 0"/></svg>';

  var CSS =
    "#lts{position:fixed;inset:0;z-index:68;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);text-shadow:none;visibility:hidden;opacity:0;pointer-events:none;transition:opacity 180ms ease-out,visibility 0s linear 180ms}" +
    "#lts.on{visibility:visible;opacity:1;pointer-events:auto;transition:opacity 240ms ease-out,visibility 0s}" +
    "#lts .lp{width:76rem;max-width:94vw;padding:2.25rem 2.5rem 1.75rem;border-radius:2.25rem;background:var(--panel-bg,rgba(24,20,28,.96));color:#f5f5f7;box-shadow:0 2rem 5rem rgba(0,0,0,.6),inset 0 0 0 .0625rem rgba(255,255,255,.12);transform:translateY(1.25rem) scale(.96);transition:transform 420ms var(--spring,cubic-bezier(.2,.9,.25,1.1))}" +
    "#lts.on .lp{transform:none}" +
    "#lts .lh{display:flex;align-items:center;gap:1.25rem;margin-bottom:1.5rem}" +
    "#lts .ld{width:2.5rem;height:2.5rem;border-radius:50%;background:#3a353f;box-shadow:0 0 0 .35rem rgba(255,255,255,.08);flex:none}" +
    "#lts h2{margin:0;font-size:var(--fs-headline,2.1rem);font-weight:700;letter-spacing:-.02em}" +
    "#lts .ls{font-size:var(--fs-callout,1.4rem);color:rgba(255,255,255,.68);min-height:1.8rem}" +
    "#lts .lr{display:flex;gap:1rem;margin-bottom:1rem}" +
    "#lts .lt{position:relative;flex:1;min-width:0;border-radius:1.5rem;background:rgba(255,255,255,.09);transition:transform 220ms var(--spring,ease-out),background 160ms,color 160ms}" +
    "#lts .big{height:9.5rem;padding:1.25rem 1.5rem;display:flex;flex-direction:column;justify-content:space-between}" +
    "#lts .big svg{width:2.5rem;height:2.5rem;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}" +
    "#lts .big b{display:block;font-size:var(--fs-body,1.6rem);font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#lts .big small{display:block;font-size:var(--fs-caption,1.2rem);opacity:.66}" +
    "#lts .lt.lit{background:rgba(255,255,255,.9);color:#17121a}" +
    "#lts .lt.focus{transform:scale(1.045);box-shadow:0 .9rem 2.2rem rgba(0,0,0,.5),0 0 0 .25rem #fff;z-index:2}" +
    "#lts .chip{flex:0 0 auto;padding:.6rem 1.6rem;border-radius:999px;font-size:var(--fs-callout,1.4rem)}" +
    "#lts .bar{height:5.5rem;display:flex;align-items:center;gap:1.25rem;padding:0 1.75rem}" +
    "#lts .bar span{flex:none;font-size:var(--fs-body,1.6rem);font-weight:600;min-width:12rem}" +
    "#lts .bar span.pc{min-width:5rem;text-align:right}" +
    "#lts .track{flex:1;height:1.5rem;border-radius:.75rem;background:rgba(255,255,255,.14);overflow:hidden}" +
    "#lts .track i{display:block;height:100%;background:#fff;transform-origin:0 50%;transition:transform 160ms ease-out}" +
    "#lts .sw{height:5rem;border-radius:1.25rem}" +
    "#lts .sw.cur::after{content:'';position:absolute;left:50%;bottom:.6rem;width:.6rem;height:.6rem;margin-left:-.3rem;border-radius:50%;background:#17121a;box-shadow:0 0 0 .15rem #fff}" +
    "#lts .lhelp{margin:.5rem 0 0;font-size:var(--fs-caption,1.2rem);color:rgba(255,255,255,.5)}";

  function $(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function cap(v) { v = String(v); return v.charAt(0).toUpperCase() + v.slice(1); }
  function devices() { return (data && data.devices) || []; }
  function sync() { return (data && data.sync) || {}; }
  function picked() { var d = devices(); return target === "all" ? d : d.filter(function (x) { return x.id === target; }); }
  function lead() {   // the light whose brightness and colour the screen shows
    var p = picked().filter(function (x) { return x.state; });
    return (p.filter(function (x) { return x.state.on; })[0] || p[0] || {}).state || null;
  }
  function anyOn() { return picked().some(function (x) { return x.state && x.state.on; }); }
  function brightness() { if (sync().on) return sync().brightness || 80; var s = lead(); return s ? s.brightness : 50; }

  function layout() {
    var d = devices(), out = [], s = sync();
    if (d.length > 1) {
      out.push([{ k: "target", id: "all", label: "All lights" }].concat(d.map(function (x) { return { k: "target", id: x.id, label: x.name }; })));
    }
    if (d.length) {
      out.push([{ k: "power" }, { k: "sync" }, { k: "follow" }, { k: "find" }]);
      out.push([{ k: "bright" }]);
      out.push(COLORS.map(function (c, i) { return { k: "color", i: i }; }));
    } else out.push([{ k: "find" }]);
    return out;
  }
  function sameColor(a, c) { return a && c && Math.abs(a[0] - c[0]) < 8 && Math.abs(a[1] - c[1]) < 8 && Math.abs(a[2] - c[2]) < 8; }
  function tile(item, focus) {
    var f = focus ? " focus" : "", s = sync(), one = picked(), st = lead();
    if (item.k === "target") return '<div class="lt chip' + (target === item.id ? " lit" : "") + f + '">' + esc(item.label) + "</div>";
    function big(icon, title, note, lit) { return '<div class="lt big' + (lit ? " lit" : "") + f + '">' + icon + "<div><b>" + esc(title) + "</b><small>" + esc(note) + "</small></div></div>"; }
    if (item.k === "power") {
      var on = anyOn(), reach = one.some(function (x) { return x.state; });
      return big(BULB, one.length === 1 ? one[0].name : "Lights", !reach ? "Not answering" : on ? "On" : "Off", on);
    }
    if (item.k === "sync") return big(SYNC, "Match wallpaper", s.on ? (cap((data.sync_info && data.sync_info.note) || "On")) : "Off", !!s.on);
    if (item.k === "follow") return big(OFF, "Off with the TV", s.follow_power === false ? "Off" : "On, while matching", s.follow_power !== false);
    if (item.k === "find") return big(FIND, busy ? "Looking…" : "Find lights", "Search your Wi-Fi", false);
    if (item.k === "bright") {
      var p = brightness();
      return '<div class="lt bar' + f + '"><span>Brightness</span><div class="track"><i style="transform:scaleX(' + (p / 100) + ')"></i></div><span class="pc">' + p + "%</span></div>";
    }
    var c = COLORS[item.i];
    var cur = !s.on && st && st.on && (c[1] ? sameColor(st.color, c[1]) : st.kelvin === c[2]);
    return '<div class="lt sw' + (cur ? " cur" : "") + f + '" style="background:' + (c[1] ? "rgb(" + c[1].join(",") + ")" : c[3]) + '"></div>';
  }
  function help() {
    var it = rows[ri] && rows[ri][ci];
    if (!it) return "";
    if (it.k === "bright") return "Left and right to change. Back to close.";
    if (it.k === "color") return COLORS[it.i][0] + ". OK to use it" + (sync().on ? " (this stops matching the wallpaper)." : ".");
    if (it.k === "sync") return "The lights follow the colours of your wallpaper.";
    if (it.k === "follow") return "While matching, the lights turn off when the TV does.";
    return "Arrows to choose. OK to use. Back to close.";
  }
  function paint() {
    if (!open) return;
    rows = layout();
    if (ri >= rows.length) ri = rows.length - 1;
    if (ci >= rows[ri].length) ci = rows[ri].length - 1;
    var st = lead(), s = sync(), n = devices().length;
    var dot = st && st.on && (st.color[0] || st.color[1] || st.color[2]) ? "rgb(" + st.color.join(",") + ")" : st && st.on ? "#ffe2b0" : "#3a353f";
    var line = err ? err : !data ? "Looking…" : !n ? "No lights yet. In the Govee Home app, switch on LAN Control for the light, then Find lights." :
      s.on ? "Matching your wallpaper" : anyOn() ? "On, " + brightness() + "%" : "Off";
    var h = '<div class="lh"><div class="ld" style="background:' + dot + '"></div><div><h2>Lights</h2><div class="ls">' + esc(line) + "</div></div></div>";
    rows.forEach(function (row, y) {
      if (!data) return;
      h += '<div class="lr">' + row.map(function (item, x) { return tile(item, y === ri && x === ci); }).join("") + "</div>";
    });
    h += '<p class="lhelp">' + esc(help()) + "</p>";
    root.firstChild.innerHTML = h;
  }

  function load() {
    return H.api("GET", "/api/govee", null, 8000).then(function (j) {
      if (!open || Date.now() < keepUntil) return;
      if (j.enabled === false) { err = "Govee lights are switched off for this TV (Settings > Features)."; data = { devices: [], sync: {} }; }
      else { var first = !data; data = j; err = ""; if (first) { ri = j.devices.length > 1 ? 1 : 0; ci = 0; } }
      paint();
    }, function () { if (!open) return; err = "The computer isn't answering."; data = data || { devices: [], sync: {} }; paint(); });
  }
  function post(path, body, ms) {
    return H.api("POST", path, body, ms || 12000).then(null, function (e) { err = e.message || "That didn't work."; keepUntil = 0; paint(); throw e; });
  }
  function expect() {   // the screen already shows the new state; look at the real one a moment later
    err = "";
    keepUntil = Date.now() + 1600;
    clearTimeout(expect.t);
    expect.t = setTimeout(load, 1800);
    paint();
  }
  function setLights(change) {
    picked().forEach(function (d) {
      if (!d.state) return;
      if (change.on !== undefined) d.state.on = change.on;
      if (change.brightness !== undefined) d.state.brightness = change.brightness;
      if (change.color) { d.state.color = change.color; d.state.kelvin = 0; }
      if (change.kelvin) { d.state.color = [0, 0, 0]; d.state.kelvin = change.kelvin; }
    });
    if (change.color || change.kelvin) data.sync.on = false;
    var body = { id: target };
    for (var k in change) body[k] = change[k];
    post("/api/govee/set", body).catch(function () {});
    expect();
  }
  function setSync(change) {
    for (var k in change) data.sync[k] = change[k];
    post("/api/govee/sync", change).catch(function () {});
    expect();
  }
  function flushSlider() {
    clearTimeout(sendT);
    if (pending !== null) { var f = pending; pending = null; f(); }
  }
  function slide(dir) {   // holding the arrow sends at most a few messages a second
    var p = Math.max(1, Math.min(100, (Math.round(brightness() / 10) + dir) * 10));
    if (sync().on) {
      data.sync.brightness = p;
      pending = function () { post("/api/govee/sync", { brightness: p }).catch(function () {}); };
    } else {
      picked().forEach(function (d) { if (d.state) { d.state.brightness = p; d.state.on = true; } });
      var id = target;
      pending = function () { post("/api/govee/set", { id: id, brightness: p, on: true }).catch(function () {}); };
    }
    clearTimeout(sendT);
    sendT = setTimeout(flushSlider, 250);
    expect();
  }
  function press() {
    var it = rows[ri] && rows[ri][ci];
    if (!it || !data) return;
    if (it.k === "target") { target = it.id; paint(); }
    else if (it.k === "power") setLights({ on: !anyOn() });
    else if (it.k === "sync") setSync({ on: !sync().on });
    else if (it.k === "follow") setSync({ follow_power: sync().follow_power === false });
    else if (it.k === "color") { var c = COLORS[it.i]; setLights(c[1] ? { on: true, color: c[1] } : { on: true, kelvin: c[2] }); }
    else if (it.k === "find" && !busy) {
      busy = true; err = ""; paint();
      post("/api/govee/scan", {}, 30000).then(function (r) {
        busy = false; keepUntil = 0;
        load().then(function () { if (!r.found) { err = "No lights answered. Check LAN Control in the Govee Home app."; paint(); } });
      }, function () { busy = false; paint(); });
    }
  }

  function build() {
    if (root) return;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    root = document.createElement("div"); root.id = "lts"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Lights");
    root.innerHTML = '<div class="lp"></div>';
    document.body.appendChild(root);
    document.addEventListener("visibilitychange", function () { if (document.hidden && open) close(); });
  }
  function openScreen() {
    if (!H || open) return;
    build();
    open = true; data = null; err = ""; busy = false; ri = 0; ci = 0; target = "all"; keepUntil = 0;
    root.classList.add("on");
    var sp = $("settings"); if (sp) sp.classList.add("behind");
    if (!H.online()) { err = "The computer isn't answering."; data = { devices: [], sync: {} }; paint(); return; }
    paint(); load();
    pollT = setInterval(function () { if (!busy) load(); }, 3000);
  }
  function close() {
    open = false;
    clearInterval(pollT); clearTimeout(expect.t); flushSlider();
    root.classList.remove("on");
    var sp = $("settings"); if (sp) sp.classList.remove("behind");
    H.settings();
  }
  function key(e) {
    if (!open || document.querySelector(".msg-ov.on") || (window.TVSS && window.TVSS.isOn())) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type !== "keydown") return;
    var a = H.arrowOf(e);
    if (a) {
      var it = rows[ri] && rows[ri][ci];
      if (a[0] && it && it.k === "bright") { slide(a[0]); return; }
      if (a[0]) ci = Math.max(0, Math.min(rows[ri].length - 1, ci + a[0]));
      if (a[1]) {
        var ny = Math.max(0, Math.min(rows.length - 1, ri + a[1]));
        if (ny !== ri) {   // go to the tile that is nearest under or over this one
          var at = rows[ri].length > 1 ? ci / (rows[ri].length - 1) : 0;
          ri = ny; ci = Math.round(at * (rows[ri].length - 1));
        }
      }
      paint();
      return;
    }
    if (H.isBack(e)) { close(); return; }
    if (H.isOk(e) && !e.repeat) press();
  }
  ["keydown", "keyup", "keypress"].forEach(function (t) { window.addEventListener(t, key, true); });

  window.TVOS_LIGHTS = { open: openScreen, icon: BULB, isOpen: function () { return open; } };

  function wrapTv(n) {   // the TV's Back key reaches the page through window.tv.back, not as a key press
    var T = window.tv;
    if (!T || !T.back) { if (n < 50) setTimeout(function () { wrapTv(n + 1); }, 200); return; }
    var ob = T.back;
    T.back = function () { if (open) { close(); return; } return ob.apply(this, arguments); };
  }
  function start() {
    if (!window.TVOS_HOME) { setTimeout(start, 200); return; }
    H = window.TVOS_HOME;
    wrapTv(0);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
