/* The Lights screen on the TV: the same Govee lights centre as the phone, made for the remote and laid out like
   a home app: scenes on top, a tile per light, and a light's own screen (hold OK) with a tall brightness slider.
   Only on a TV whose "Govee lights" feature is on (app.js shows the bulb button and the Settings row then).
   Talks to the bridge's /api/govee routes. Needs window.TVOS_HOME from app.js; like wallpaper.js it takes the keys
   itself while open and wraps window.tv.back. Only transform and opacity move: no blur, no filters. */
(function () {
  "use strict";
  var H = null, open = false, data = null, err = "", busy = false;
  var rows = [], ri = 0, ci = 0, target = "all", pollT = null, sendT = null, pending = null, root = null;
  var detail = false, spot = "slider", ki = 0, holdT = null, downOn = null;
  var HOLD = 550;
  var keepUntil = 0;   // after a press, show what was asked for until the light has caught up

  var COLORS = [["Red", [255, 40, 40]], ["Orange", [255, 130, 20]], ["Amber", [255, 190, 60]], ["Green", [40, 220, 90]],
    ["Teal", [30, 200, 200]], ["Blue", [50, 90, 255]], ["Purple", [150, 70, 255]], ["Pink", [255, 80, 170]],
    ["Warm white", null, 2700, "#ffd9a0"], ["Cool white", null, 6500, "#dbe8ff"]];
  var BULB = '<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></svg>';
  function fi(d) { return '<svg class="fi" viewBox="0 0 24 24">' + d + "</svg>"; }
  var IC = {
    bulb: fi('<path d="M12 2.5a6.8 6.8 0 0 0-4 12.3c.8.6 1.2 1.4 1.2 2.3v.4h5.6v-.4c0-.9.4-1.7 1.2-2.3a6.8 6.8 0 0 0-4-12.3z"/><rect x="9.2" y="18.7" width="5.6" height="1.5" rx=".75"/><rect x="10" y="21" width="4" height="1.4" rx=".7"/>'),
    wall: fi('<path fill-rule="evenodd" d="M5 3.5h14A2.5 2.5 0 0 1 21.5 6v12a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 18V6A2.5 2.5 0 0 1 5 3.500zm3 3.700a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600zM4.500 18.500h15L14.500 11l-4 5-2.500-2.500z"/>'),
    sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.3M12 19.2v2.3M2.5 12h2.3M19.2 12h2.3M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>',
    tv: '<svg viewBox="0 0 24 24"><rect x="2.5" y="4" width="19" height="13.5" rx="2.8"/><path d="M8.5 21h7"/></svg>',
    moon: fi('<path d="M20.5 15.2A8.8 8.8 0 1 1 8.8 3.5a7.2 7.2 0 0 0 11.7 11.7z"/>'),
    find: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/></svg>'
  };
  var SCENES = [
    { id: "wall", name: "Wallpaper", icon: "wall", tint: "#bf5af2" },
    { id: "relax", name: "Relax", note: "Warm, 40%", icon: "sun", tint: "#ff9f0a", set: { on: true, kelvin: 2700, brightness: 40 } },
    { id: "movie", name: "Movie", note: "Dim blue", icon: "tv", tint: "#0a84ff", set: { on: true, color: [30, 60, 200], brightness: 20 } },
    { id: "night", name: "Good Night", note: "All off", icon: "moon", tint: "#5e5ce6", set: { on: false } }
  ];
  var DOTS = ["#ff453a", "#ff9f0a", "#ffd60a", "#30d158", "#64d2ff", "#0a84ff", "#bf5af2", "#ff375f", "#ffd9a8", "#ffffff"];

  var CSS =
    "#lts{position:fixed;inset:0;z-index:68;color:#fff;text-shadow:none;visibility:hidden;opacity:0;pointer-events:none;transform:scale(1.04);transition:opacity 180ms ease-out,transform 180ms ease-out,visibility 0s linear 180ms}" +
    "#lts.on{visibility:visible;opacity:1;pointer-events:auto;transform:none;transition:opacity 260ms ease-out,transform 420ms var(--spring,cubic-bezier(.2,.9,.25,1.08)),visibility 0s}" +
    "#lts svg{display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}" +
    "#lts svg.fi{fill:currentColor;stroke:none}" +
    "#lts h1{position:absolute;left:9.4rem;top:5.6rem;margin:0;font-size:4.75rem;line-height:1.2;font-weight:700;letter-spacing:-.03em}" +
    "#lts h3{position:absolute;left:9.4rem;margin:0;font-size:2.1rem;font-weight:700}" +
    "#lts .line{position:absolute;left:9.4rem;display:flex;flex-wrap:wrap;gap:1.25rem;width:102rem}" +
    "#lts .tile{display:flex;align-items:center;gap:1.5rem;width:24.375rem;height:9.4rem;padding:0 1.9rem;border-radius:2.75rem;background:rgba(255,255,255,.17);box-shadow:inset 0 .09rem 0 rgba(255,255,255,.4),inset 0 0 0 .0625rem rgba(255,255,255,.12),0 1.5rem 3.75rem rgba(0,0,0,.24);transition:transform 240ms var(--spring,ease-out),background-color 160ms}" +
    "#lts .tile .ci{flex:none;width:5.4rem;height:5.4rem;padding:1.2rem;border-radius:50%;background:rgba(255,255,255,.18);color:#fff}" +
    "#lts .tile div{min-width:0}#lts .tile b{display:block;font-size:1.8rem;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#lts .tile small{display:block;margin-top:.25rem;font-size:1.55rem;font-weight:500;opacity:.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#lts .tile.lit{background:#fff;color:#111}#lts .tile:not(.lit) .ci{background:rgba(255,255,255,.18)!important}" +
    "#lts .tile.focus{transform:scale(1.08);box-shadow:0 0 0 .3rem #fff,0 1.9rem 3.4rem rgba(0,0,0,.45)}" +
    "#lts .foot{position:absolute;left:9.4rem;bottom:4.4rem;font-size:1.65rem;color:rgba(255,255,255,.58)}" +
    "#lts .dh{position:absolute;left:0;right:0;top:6rem;text-align:center}#lts .dh b{display:block;font-size:3.6rem;font-weight:700}#lts .dh span{display:block;margin-top:.6rem;font-size:1.9rem;color:rgba(255,255,255,.62)}" +
    "#lts .slider{position:absolute;left:37.5rem;top:18.1rem;width:17.5rem;height:40rem;border-radius:6.25rem;overflow:hidden;background:rgba(255,255,255,.17);box-shadow:inset 0 0 0 .0625rem rgba(255,255,255,.2),0 1.5rem 3.75rem rgba(0,0,0,.3);transition:transform 240ms var(--spring,ease-out)}" +
    "#lts .slider i{position:absolute;left:0;right:0;bottom:0;height:100%;transform-origin:50% 100%;transition:transform 200ms ease-out}" +
    "#lts .slider .ic{position:absolute;left:6.25rem;bottom:2.75rem;width:5rem;height:5rem;color:#fff;filter:none}" +
    "#lts .slider.focus{transform:scale(1.05);box-shadow:0 0 0 .3rem #fff,0 1.9rem 3.75rem rgba(0,0,0,.45)}" +
    "#lts .ch{position:absolute;left:70rem;top:22.5rem;font-size:2rem;font-weight:700}" +
    "#lts .dots{position:absolute;left:70rem;top:28.1rem;width:40rem;display:flex;flex-wrap:wrap;gap:1.75rem}" +
    "#lts .dot{width:6.5rem;height:6.5rem;border-radius:50%;box-shadow:inset 0 .0625rem 0 rgba(255,255,255,.5);transition:transform 220ms var(--spring,ease-out)}" +
    "#lts .dot.cur{box-shadow:0 0 0 .3rem #17121c,0 0 0 .55rem rgba(255,255,255,.65)}#lts .dot.focus{transform:scale(1.2);box-shadow:0 0 0 .3rem #17121c,0 0 0 .65rem #fff}" +
    "#lts .sws{position:absolute;left:70rem;top:47.5rem;width:39.5rem}" +
    "#lts .swr{display:flex;align-items:center;justify-content:space-between;height:6rem;margin-bottom:1rem;padding:0 1.25rem 0 2.75rem;border-radius:3rem;background:rgba(255,255,255,.17);font-size:1.85rem;font-weight:600;transition:transform 220ms var(--spring,ease-out),background-color 160ms}" +
    "#lts .swr.focus{background:#fff;color:#111;transform:scale(1.04)}" +
    "#lts .sg{position:relative;width:7.25rem;height:4.25rem;border-radius:2.2rem;background:rgba(120,120,128,.45)}#lts .sg::after{content:'';position:absolute;left:.3rem;top:.3rem;width:3.65rem;height:3.65rem;border-radius:50%;background:#fff;box-shadow:0 .2rem .5rem rgba(0,0,0,.3);transition:transform 220ms ease-out}" +
    "#lts .sg.y{background:#30d158}#lts .sg.y::after{transform:translateX(3rem)}";

  function $(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function devices() { return (data && data.devices) || []; }
  function sync() { return (data && data.sync) || {}; }
  function picked() { var d = devices(); return target === "all" ? d : d.filter(function (x) { return x.id === target; }); }
  function lead() {   // the light whose brightness and colour the screen shows
    var p = picked().filter(function (x) { return x.state; });
    return (p.filter(function (x) { return x.state.on; })[0] || p[0] || {}).state || null;
  }
  function anyOn() { return picked().some(function (x) { return x.state && x.state.on; }); }
  function brightness() { if (sync().on) return sync().brightness || 80; var s = lead(); return s ? s.brightness : 50; }

  function room() {
    var cfg = window.COUCH_CONFIG || {}, mine = new URLSearchParams(location.search).get("tv") || cfg.default_tv;
    var tv = (cfg.tvs || []).filter(function (t) { return t.id === mine; })[0];
    var name = ((tv && tv.name) || "").replace(/\s*TV$/i, "");
    return name ? name + " Room" : "Lights";
  }
  // the main screen: a row of scenes, then a tile for each light (and one to look for more)
  function layout() {
    var d = devices(), out = [];
    if (d.length) out.push(SCENES.map(function (x) { return { k: "scene", id: x.id }; }));
    out.push(d.map(function (x) { return { k: "light", id: x.id }; }).concat([{ k: "find" }]));
    return out;
  }
  function sameColor(a, c) { return a && c && Math.abs(a[0] - c[0]) < 8 && Math.abs(a[1] - c[1]) < 8 && Math.abs(a[2] - c[2]) < 8; }
  function colourOf(st) { return !st ? "#ffd60a" : st.color && (st.color[0] || st.color[1] || st.color[2]) ? "rgb(" + st.color.join(",") + ")" : "#ffd60a"; }
  function one(id) { return devices().filter(function (x) { return x.id === id; })[0]; }
  function allOff() { var d = devices().filter(function (x) { return x.state; }); return d.length > 0 && d.every(function (x) { return !x.state.on; }); }
  function sceneLit(x) {
    if (x.id === "wall") return !!sync().on;
    if (sync().on) return false;
    if (x.id === "night") return allOff();
    var st = lead();
    return !!st && st.on && st.brightness === x.set.brightness && (x.set.color ? sameColor(st.color, x.set.color) : st.kelvin === x.set.kelvin);
  }
  function tileHtml(icon, tint, name, note, lit, focus) {
    return '<div class="tile' + (lit ? " lit" : "") + (focus ? " focus" : "") + '"><div class="ci" style="background:' + tint + '">' + IC[icon] + "</div><div><b>" + esc(name) + "</b><small>" + esc(note) + "</small></div></div>";
  }
  function tile(item, focus) {
    if (item.k === "scene") {
      var x = SCENES.filter(function (v) { return v.id === item.id; })[0], lit = sceneLit(x);
      var note = x.id === "wall" ? (sync().on ? "Matching" : "Off") : x.note;
      return tileHtml(x.icon, x.tint, x.name, note, lit, focus);
    }
    if (item.k === "find") return tileHtml("find", "#8e8e93", busy ? "Looking…" : "Find Lights", "Search your Wi-Fi", false, focus);
    var d = one(item.id), st = d.state, on = !!(st && st.on);
    return tileHtml("bulb", on ? colourOf(st) : "#8e8e93", d.name, !st ? "Not answering" : on ? (sync().on ? "Matching" : st.brightness + "%") : "Off", on, focus);
  }
  function mainHtml() {
    var h = "<h1>" + esc(room()) + "</h1>";
    if (!data) return h + '<div class="foot">Looking for your lights…</div>';
    var n = devices().length, y = 0;
    rows.forEach(function (row, r) {
      var isScenes = row[0].k === "scene", top = isScenes ? 15.6 : n ? 34.4 : 15.6;
      h += '<h3 style="top:' + top + 'rem">' + (isScenes ? "Scenes" : "Lights") + "</h3>";
      h += '<div class="line" style="top:' + (top + 4.4) + 'rem">' + row.map(function (item, x) { return tile(item, r === ri && x === ci); }).join("") + "</div>";
    });
    var it = rows[ri] && rows[ri][ci];
    var foot = err ? err : !n ? "No lights yet. In the Govee Home app, switch on LAN Control for the light, then choose Find Lights."
      : it && it.k === "light" ? "OK turns it on or off. Hold OK for color and brightness." : "Arrows to choose. OK to use. Back to close.";
    return h + '<div class="foot">' + esc(foot) + "</div>";
  }

  // one light's own screen
  function detailHtml() {
    var d = one(target), st = lead(), s = sync(), on = anyOn(), p = brightness();
    var h = '<div class="dh"><b>' + esc(d ? d.name : "Light") + "</b><span>" + esc(err ? err : !st ? "Not answering" : !on ? "Off" : p + "% Brightness") + "</span></div>";
    var col = s.on ? "#bf5af2" : colourOf(st);
    h += '<div class="slider' + (spot === "slider" ? " focus" : "") + '"><i style="background:' + col + ";transform:scaleY(" + (on ? p / 100 : 0) + ')"></i><div class="ic">' + IC.bulb + "</div></div>";
    h += '<div class="ch">Color</div><div class="dots">' + COLORS.map(function (c, i) {
      var cur = !s.on && st && st.on && (c[1] ? sameColor(st.color, c[1]) : st.kelvin === c[2]);
      return '<div class="dot' + (cur ? " cur" : "") + (spot === "dots" && ki === i ? " focus" : "") + '" style="background:' + DOTS[i] + '"></div>';
    }).join("") + "</div>";
    function sw(id, name, v) { return '<div class="swr' + (spot === id ? " focus" : "") + '">' + name + '<span class="sg' + (v ? " y" : "") + '"></span></div>'; }
    h += '<div class="sws">' + sw("match", "Match Wallpaper", !!s.on) + sw("follow", "Turn Off With the TV", s.follow_power !== false) + "</div>";
    var help = spot === "slider" ? "Up and down for brightness. OK turns it on or off. Right for colors." : spot === "dots" ? COLORS[ki][0] + ". OK to use it." :
      spot === "match" ? "The light follows the colors of your wallpaper." : "While matching, the light turns off when the TV does.";
    return h + '<div class="foot">' + esc(help + "  Back to return.") + "</div>";
  }
  function paint() {
    if (!open) return;
    rows = layout();
    if (ri >= rows.length) ri = rows.length - 1;
    if (ci >= rows[ri].length) ci = rows[ri].length - 1;
    if (detail && data && !one(target)) detail = false;
    var html = detail ? detailHtml() : mainHtml();
    if (root._html !== html) { root.innerHTML = html; root._html = html; }
  }

  function load() {
    return H.api("GET", "/api/govee", null, 8000).then(function (j) {
      if (!open || Date.now() < keepUntil) return;
      if (j.enabled === false) { err = "Govee lights are switched off for this TV (Settings > Features)."; data = { devices: [], sync: {} }; }
      else { var first = !data; data = j; err = ""; if (first) { ri = j.devices.length ? 1 : 0; ci = 0; } }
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
  function find() {
    if (busy) return;
    busy = true; err = ""; paint();
    post("/api/govee/scan", {}, 30000).then(function (r) {
      busy = false; keepUntil = 0;
      load().then(function () { if (!r.found) { err = "No lights answered. Check LAN Control in the Govee Home app."; paint(); } });
    }, function () { busy = false; paint(); });
  }
  function scene(id) {
    var x = SCENES.filter(function (v) { return v.id === id; })[0];
    target = "all";
    if (id === "wall") { setSync({ on: !sync().on }); return; }
    if (sync().on) setSync({ on: false });   // or matching would change the light straight back
    setLights(x.set);
  }
  function press() {   // a short press of OK
    if (!data) return;
    if (detail) {
      if (spot === "slider") setLights({ on: !anyOn() });
      else if (spot === "dots") { var c = COLORS[ki]; setLights(c[1] ? { on: true, color: c[1] } : { on: true, kelvin: c[2] }); }
      else if (spot === "match") setSync({ on: !sync().on });
      else setSync({ follow_power: sync().follow_power === false });
      return;
    }
    var it = rows[ri] && rows[ri][ci];
    if (!it) return;
    if (it.k === "scene") scene(it.id);
    else if (it.k === "find") find();
    else toggle(it.id);
  }
  function toggle(id) { target = id; setLights({ on: !anyOn() }); target = "all"; paint(); }
  function openLight(id) { flushSlider(); target = id; detail = true; spot = "slider"; ki = 0; paint(); }
  function closeLight() { flushSlider(); detail = false; target = "all"; paint(); }
  function move(dx, dy) {
    if (!data) return;
    if (!detail) {
      if (dx) ci = Math.max(0, Math.min(rows[ri].length - 1, ci + dx));
      if (dy) { var ny = Math.max(0, Math.min(rows.length - 1, ri + dy)); if (ny !== ri) { ri = ny; ci = Math.min(ci, rows[ri].length - 1); } }
    } else if (spot === "slider") {
      if (dy) { slide(-dy); return; }
      if (dx > 0) spot = "dots";
    } else if (spot === "dots") {
      if (dx < 0 && ki % 5 === 0) spot = "slider";
      else if (dx) ki = Math.max(0, Math.min(COLORS.length - 1, ki + dx));
      else if (dy > 0) { if (ki < 5) ki += 5; else spot = "match"; }
      else if (dy < 0 && ki >= 5) ki -= 5;
    } else {
      if (dx < 0) spot = "slider";
      else if (dy > 0) spot = "follow";
      else if (dy < 0) spot = spot === "follow" ? "match" : "dots";
    }
    paint();
  }

  function build() {
    if (root) return;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    root = document.createElement("div"); root.id = "lts"; root.className = "glass-bg"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Lights");
    document.body.appendChild(root);
    document.addEventListener("visibilitychange", function () { if (document.hidden && open) close(); });
  }
  function openScreen() {
    if (!H || open) return;
    build();
    open = true; data = null; err = ""; busy = false; ri = 0; ci = 0; target = "all"; keepUntil = 0; detail = false; downOn = null; root._html = null;
    root.classList.add("on");
    var sp = $("settings"); if (sp) sp.classList.add("behind");
    if (!H.online()) { err = "The computer isn't answering."; data = { devices: [], sync: {} }; paint(); return; }
    paint(); load();
    pollT = setInterval(function () { if (!busy) load(); }, 3000);
  }
  function close() {
    open = false;
    clearInterval(pollT); clearTimeout(expect.t); clearTimeout(holdT); downOn = null; flushSlider();
    root.classList.remove("on");
    var sp = $("settings"); if (sp) sp.classList.remove("behind");
    H.settings();
  }
  function back() { if (detail) closeLight(); else close(); }
  function key(e) {
    if (!open || document.querySelector(".msg-ov.on") || (window.TVSS && window.TVSS.isOn())) return;
    e.preventDefault(); e.stopImmediatePropagation();
    // OK on a light's tile: a short press switches it, holding it opens the light. So that one waits for the key to come up.
    if (e.type === "keyup") {
      if (H.isOk(e) && downOn) { var id = downOn; downOn = null; clearTimeout(holdT); toggle(id); }
      return;
    }
    if (e.type !== "keydown") return;
    var a = H.arrowOf(e);
    if (a) { clearTimeout(holdT); downOn = null; move(a[0], a[1]); return; }
    if (H.isBack(e)) { back(); return; }
    if (H.isOk(e) && !e.repeat) {
      var it = !detail && data && rows[ri] && rows[ri][ci];
      if (it && it.k === "light") {
        downOn = it.id;
        holdT = setTimeout(function () { var held = downOn; downOn = null; if (open && held) openLight(held); }, HOLD);
      } else press();
    }
  }
  ["keydown", "keyup", "keypress"].forEach(function (t) { window.addEventListener(t, key, true); });

  window.TVOS_LIGHTS = { open: openScreen, icon: BULB, isOpen: function () { return open; } };

  function wrapTv(n) {   // the TV's Back key reaches the page through window.tv.back, not as a key press
    var T = window.tv;
    if (!T || !T.back) { if (n < 50) setTimeout(function () { wrapTv(n + 1); }, 200); return; }
    var ob = T.back;
    T.back = function () { if (open) { back(); return; } return ob.apply(this, arguments); };
  }
  function start() {
    if (!window.TVOS_HOME) { setTimeout(start, 200); return; }
    H = window.TVOS_HOME;
    wrapTv(0);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
