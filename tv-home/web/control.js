/* Control Center on the TV: the weather ahead on the left, big tiles for the remote on the right.
   Only on a TV whose "Control Center" feature is on (app.js shows the button and the Settings row then).
   Needs window.TVOS_HOME from app.js. Like lights.js it takes the keys itself while open and wraps window.tv.back.
   Edit (the last button) lets the remote move, widen, remove and add back tiles; the layout is kept on this TV.
   Only transform and opacity move: no blur, no filters (the TV's WebView is weak).
   Layout ideas (tile grid, temperature range bars) from the MIT-licensed WacOS snapshot: see THIRD-PARTY-NOTICES.md. */
(function () {
  "use strict";
  var H = null, open = false, root = null, wx = null, wxErr = "", sleepEnds = null, choosing = false;
  var at = 0, si = 0, tick = null, lastKey = 0;
  var editing = false, menu = null, mi = 0, moving = null, tip = "";
  var MAXROWS = 5;
  var SLEEP = [0, 15, 30, 60, 90];
  var IDLE_CLOSE = 90000;   // left alone, it puts itself away

  function svg(d) { return '<svg viewBox="0 0 24 24">' + d + "</svg>"; }
  var IC = {
    cc: svg('<rect x="3" y="4.5" width="18" height="6.5" rx="3.25"/><circle cx="7" cy="7.75" r="1.3"/><rect x="3" y="13" width="18" height="6.5" rx="3.25"/><circle cx="17" cy="16.25" r="1.3"/>'),
    lights: svg('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'),
    sleep: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
    wall: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M4 18l5.5-5 4 3.5 3-2.5 4 3.5"/>'),
    saver: svg('<rect x="2.5" y="4" width="19" height="13" rx="2.5"/><path d="M8 21h8M10 8l5 2.5-5 2.5z"/>'),
    msg: svg('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z"/>'),
    music: svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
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
    "#ccx .focus,#ccx .tl.focus,#ccx .slp span.focus,#ccx .foot span.focus{background:#fff;color:#17121a;transform:scale(1.045);box-shadow:0 .8rem 2rem rgba(0,0,0,.45)}" +
    "#ccx .slp{display:flex;gap:.6rem}" +
    "#ccx .slp span{flex:1;text-align:center;padding:.75rem 0;border-radius:999px;background:rgba(255,255,255,.1);font-size:var(--fs-caption,1.2rem);font-weight:600;transition:transform 200ms var(--spring,ease-out)}" +
    "#ccx .tl.wide{width:33rem}" +
    "#ccx .dense .tl{height:5.5rem;flex-direction:row;justify-content:flex-start;align-items:center;gap:.9rem;padding:0 1.1rem}" +
    "#ccx .dense .tl div{min-width:0}" +
    "#ccx .tl.ghost{opacity:.45;box-shadow:inset 0 0 0 .125rem rgba(255,255,255,.5);background:transparent}" +
    "#ccx .tl.ghost.focus{opacity:1;background:#fff}" +
    "#ccx .tl.moving{box-shadow:0 0 0 .25rem #ffb366,0 .8rem 2rem rgba(0,0,0,.45)}" +
    "#ccx .foot{display:flex;justify-content:center}" +
    "#ccx .foot span{padding:.6rem 2.2rem;border-radius:999px;background:rgba(255,255,255,.1);font-size:var(--fs-caption,1.2rem);font-weight:600;transition:transform 200ms var(--spring,ease-out)}" +
    "#ccx .sky{display:flex;gap:.75rem;margin-top:.9rem;padding-top:.9rem;border-top:.0625rem solid rgba(255,255,255,.14)}" +
    "#ccx .sky div{flex:1;text-align:center;font-size:var(--fs-callout,1.4rem);font-weight:600}" +
    "#ccx .sky small{display:block;font-size:1rem;font-weight:400;color:rgba(255,255,255,.6)}" +
    "#ccx .help{margin:0;padding:0 .5rem;min-height:1.6rem;font-size:1.1rem;color:rgba(255,255,255,.5)}";

  // ---------------- the Apple-style tiles ("New extras") ----------------
  // A 4 x 5 grid: "media" 2x2, "wide" 2x1, "slider" 1x2, "round" 1x1. Tiles keep their elements between paints, so
  // focus and moves animate. Every control here does something real; the sliders wait for OK before taking the arrows.
  var gv = null, gvHold = 0, gvT = null, sendT = null, pending = null, adjust = null, nudge = 0, vol = null, muted = false;
  var COLS = 4, CW = 7.5, CH = 6.3, GX = 1, GY = 0.7;
  var SIZES = { media: [2, 2], wide: [2, 1], slider: [1, 2], round: [1, 1] };
  var ORDER = ["music", "lights", "sync", "bright", "vol", "sleep", "saver", "wall", "msg", "power", "mute", "gear"];
  function apple() { return !!H && H.featOn("extras"); }
  var AIC = {
    sync: svg('<path d="M4.5 9.5a7.8 7.8 0 0 1 14-2.2M19.5 14.5a7.8 7.8 0 0 1-14 2.2"/><path d="M18.8 3.5v4.2h-4.2M5.2 20.5v-4.2h4.2"/>'),
    power: svg('<path d="M12 3.5v8"/><path d="M7.2 6.6a7.8 7.8 0 1 0 9.6 0"/>'),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/>'),
    speaker: svg('<path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
    mute: svg('<path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>')
  };
  function lamp() { return (gv && gv.devices && gv.devices.length) ? gv.devices : []; }
  function lampsOn() { return lamp().some(function (d) { return d.state && d.state.on; }); }
  function lampLevel() {
    if (gv && gv.sync && gv.sync.on) return gv.sync.brightness || 100;
    var d = lamp().filter(function (x) { return x.state; })[0];
    return d ? d.state.brightness : 0;
  }
  function loadLights() {
    if (!apple() || !H.online() || !H.featOn("govee")) return;
    H.api("GET", "/api/govee", null, 8000).then(function (j) {
      if (Date.now() < gvHold) return;
      gv = j.enabled === false ? null : j; paint();
    }, function () {});
  }
  function holdLights() { gvHold = Date.now() + 1600; clearTimeout(gvT); gvT = setTimeout(loadLights, 1800); paint(); }
  function lightPost(path, body) {
    H.api("POST", path, body, 12000).then(null, function (e) { tip = e.message || "The lights didn't answer."; gvHold = 0; loadLights(); paint(); });
  }
  function flush() { clearTimeout(sendT); if (pending) { var f = pending; pending = null; f(); } }
  function slideLights(dir) {   // holding the arrow sends at most a few messages a second
    var p = Math.max(1, Math.min(100, (Math.round(lampLevel() / 10) + dir) * 10));
    if (gv.sync && gv.sync.on) {
      gv.sync.brightness = p;
      pending = function () { lightPost("/api/govee/sync", { brightness: p }); };
    } else {
      lamp().forEach(function (d) { if (d.state) { d.state.brightness = p; d.state.on = true; } });
      pending = function () { lightPost("/api/govee/set", { id: "all", brightness: p, on: true }); };
    }
    clearTimeout(sendT); sendT = setTimeout(flush, 250);
    holdLights();
  }
  function volumeKey(action) {
    H.api("POST", "/api/volume", { action: action }, 12000).then(function (j) {
      vol = j.volume && j.volume.known ? j.volume : null; paint();
    }, function (e) { tip = e.message || "The TV didn't take that."; paint(); });
  }
  function stepVolume(dir) {
    nudge = dir; volumeKey(dir > 0 ? "up" : "down"); paint();
    setTimeout(function () { nudge = 0; paint(); }, 180);
  }

  function appleTiles() {
    var out = [], have = {};
    available().forEach(function (t) { have[t.k] = t; });
    function add(k, kind, o) { o = o || {}; o.k = k; o.kind = kind; out.push(o); }
    if (have.music) {
      var song = window.TVOS_MUSIC.now();
      add("music", "media", { name: "Now Playing", song: song });
    }
    if (have.lights) {
      var n = lamp().length;
      add("lights", "wide", { name: "Lights", note: !n ? "Open" : lampsOn() ? "On" : "Off", tint: "#ffd60a", lit: lampsOn() });
      if (n) {
        add("sync", "wide", { name: "Wallpaper Sync", note: gv.sync && gv.sync.on ? "On" : "Off", tint: "#bf5af2", lit: !!(gv.sync && gv.sync.on) });
        add("bright", "slider", { name: "Brightness", value: lampLevel(), off: !lampsOn() });
        add("power", "round", { name: lampsOn() ? "Lights On" : "Lights Off", tint: "#ff9f0a", lit: lampsOn() });
      }
    }
    add("vol", "slider", { name: "Volume", value: vol && vol.level != null && vol.max ? Math.round(vol.level / vol.max * 100) : null });
    add("mute", "round", { name: muted ? "Muted" : "Mute", tint: "#ff453a", lit: muted });
    var m = minutesLeft();
    add("sleep", "wide", { name: "Sleep Timer", note: m ? "TV off in " + m + " min" : "Off", tint: "#5e5ce6", lit: !!m });
    if (have.saver) add("saver", "round", { name: "Screen Saver" });
    if (have.wall) add("wall", "round", { name: "Wallpaper" });
    if (have.msg) add("msg", "round", { name: "Messages", tint: "#30d158", lit: !!have.msg.lit, badge: window.TVOS_MSG.unread() });
    add("gear", "round", { name: "Settings" });
    return out;
  }
  function appleOrdered() {
    var all = appleTiles(), order = layout().order;
    function rank(t) { var i = order.indexOf(t.k); if (i >= 0) return i; var d = ORDER.indexOf(t.k); return order.length + (d < 0 ? 99 : d); }
    return all.slice().sort(function (a, b) { return rank(a) - rank(b); });
  }
  // first free place for each tile, in order; returns the number of rows used
  function place(list) {
    var used = {}, rows = 0;
    function free(c, r, w, h) { for (var y = r; y < r + h; y++) for (var x = c; x < c + w; x++) if (used[x + "," + y]) return false; return true; }
    list.forEach(function (t) {
      if (t.foot) return;
      var w = SIZES[t.kind][0], h = SIZES[t.kind][1];
      for (var r = 0; r < 40; r++) {
        for (var c = 0; c + w <= COLS; c++) {
          if (!free(c, r, w, h)) continue;
          for (var y = r; y < r + h; y++) for (var x = c; x < c + w; x++) used[x + "," + y] = 1;
          t.col = c; t.row = r; t.w = w; t.h = h; rows = Math.max(rows, r + h);
          return;
        }
      }
    });
    return rows;
  }
  function appleList() {
    var v = layout(), all = appleOrdered();
    all.forEach(function (t) {
      var want = v.size[t.k];
      if (want && (t.kind === "round" || t.kind === "wide")) t.kind = want;
    });
    var shown = all.filter(function (t) { return v.off.indexOf(t.k) < 0; });
    if (editing) all.forEach(function (t) { if (v.off.indexOf(t.k) >= 0) shown.push({ k: t.k, name: t.name, note: "Add back", kind: "round", ghost: true }); });
    place(shown);
    shown.push({ k: "edit", name: editing ? "Done" : "Edit", foot: true });
    return shown;
  }
  // the nearest tile in that direction: ones that line up with this one first
  function appleStep(list, from, dx, dy) {
    var f = list[from], last = list.length - 1;
    if (f.foot) {
      if (dy >= 0) return from;
      var best = from, score = -1;
      list.forEach(function (t, i) { if (!t.foot) { var sc = (t.row + t.h) * 10 - Math.abs(t.col + t.w / 2 - 2); if (sc > score) { score = sc; best = i; } } });
      return best;
    }
    var pick = -1, cost = 1e9;
    list.forEach(function (t, i) {
      if (i === from || t.foot) return;
      var gap = dx > 0 ? t.col - (f.col + f.w) : dx < 0 ? f.col - (t.col + t.w) : dy > 0 ? t.row - (f.row + f.h) : f.row - (t.row + t.h);
      if (gap < 0) return;
      var a0 = dx ? f.row : f.col, a1 = a0 + (dx ? f.h : f.w), b0 = dx ? t.row : t.col, b1 = b0 + (dx ? t.h : t.w);
      var lined = Math.min(a1, b1) - Math.max(a0, b0) > 0;
      if (dx && !lined) return;   // left and right stay on the same row
      var c = gap * 10 + (lined ? 0 : 100) + Math.abs(b0 - a0);
      if (c < cost) { cost = c; pick = i; }
    });
    if (pick < 0 && dy > 0) return last;
    return pick < 0 ? from : pick;
  }

  function appleInner(t) {
    var icon = t.k === "gear" ? H.gearIcon : t.k === "sync" ? AIC.sync : t.k === "power" ? AIC.power : t.k === "bright" ? AIC.sun :
      t.k === "vol" ? AIC.speaker : t.k === "mute" ? AIC.mute : IC[t.k];
    if (t.kind === "round") return '<i class="dot">' + icon + (t.badge ? "<u>" + t.badge + "</u>" : "") + "</i><span>" + esc(t.name) + "</span>";
    if (t.kind === "wide") return '<i class="dot">' + icon + "</i><div><b>" + esc(t.name) + "</b><small>" + esc(t.note || "") + "</small></div>";
    if (t.kind === "slider") {
      var p = t.value == null ? null : t.off ? 0 : t.value;
      return (p == null ? '<em class="pm up">+</em><em class="pm down">\u2212</em>' : '<s style="transform:scaleY(' + (p / 100) + ')"></s>') +
        '<span class="num">' + (p == null ? "" : t.off ? "Off" : p + "%") + "</span>" +
        '<i class="gl' + (p != null && p > 24 ? " on" : "") + '">' + icon + "</i>";
    }
    var song = t.song;
    var art = song && song.cover ? '<img alt="" src="' + H.base() + "/api/cover/" + esc(song.cover) + '.jpg" onerror="this.remove()">' : "";
    return '<div class="art">' + IC.music + art + "</div><b>" + esc(song ? song.title : "Not Playing") + "</b><small>" +
      esc(song ? (song.artist || song.app || "") : "Play something in Spotify") + "</small>" +
      (song ? '<span class="state">' + (song.playing ? "Playing" : "Paused") + (song.app ? " \u00b7 " + esc(song.app) : "") + "</span>" : "");
  }
  function appleSide(list) {
    var side = root.querySelector(".side"), grid = side.querySelector(".ag");
    if (!grid) {
      side.innerHTML = '<div class="ag"></div><div class="afoot"></div><p class="help"></p>';
      grid = side.querySelector(".ag");
    }
    var busy = choosing || !!menu, seen = {}, rows = 0;
    list.forEach(function (t, i) {
      if (t.foot) return;
      seen[t.k] = 1; rows = Math.max(rows, t.row + t.h);
      var el = grid.querySelector('[data-k="' + t.k + '"]');
      if (!el) { el = document.createElement("div"); el.setAttribute("data-k", t.k); el.innerHTML = '<div class="bx"></div>'; grid.appendChild(el); }
      var cls = "ax-t " + t.kind + (t.lit && !editing ? " lit" : "") + (t.ghost ? " ghost" : "") + (moving === t.k ? " moving" : "") +
        (editing && !t.ghost ? " jig" : "") + (!busy && i === at ? " focus" : "") + (adjust === t.k ? " adjust" : "") +
        (adjust === t.k && nudge ? (nudge > 0 ? " up-hit" : " down-hit") : "");
      if (el.className !== cls) el.className = cls;
      el.style.transform = "translate(" + (t.col * (CW + GX)) + "rem," + (t.row * (CH + GY)) + "rem)";
      el.style.setProperty("--tint", t.tint || "#0a84ff");
      var html = appleInner(t);
      if (el._html !== html) { el.firstChild.innerHTML = html; el._html = html; }
    });
    Array.prototype.slice.call(grid.children).forEach(function (el) { if (!seen[el.getAttribute("data-k")]) grid.removeChild(el); });
    grid.style.height = Math.max(0, rows * (CH + GY) - GY) + "rem";
    var foot;
    if (choosing) foot = '<div class="slp">' + SLEEP.map(function (v, i) { return "<span" + (i === si ? ' class="focus"' : "") + ">" + (v ? v + " min" : "Off") + "</span>"; }).join("") + "</div>";
    else if (menu) foot = '<div class="slp">' + menuItems(list[at]).map(function (m, i) { return "<span" + (i === mi ? ' class="focus"' : "") + ">" + m[1] + "</span>"; }).join("") + "</div>";
    else foot = '<div class="foot"><span' + (at === list.length - 1 ? ' class="focus"' : "") + ">" + list[list.length - 1].name + "</span></div>";
    side.querySelector(".afoot").innerHTML = foot;
    side.querySelector(".help").textContent = tip || (choosing ? "Left and right to choose. OK to set." : menu ? "Left and right to choose. OK to use."
      : adjust ? "Up and down to change. OK when you're done." : moving ? "Arrows to move the tile. OK to put it down."
      : editing ? "OK on a tile to change it. Back when you're done." : list[at] && list[at].kind === "slider" ? "OK to change it." : "");
  }

  function applePress() {
    var t = tiles()[at];
    if (!t) return;
    if (t.k === "bright" || t.k === "vol") { adjust = t.k; paint(); return true; }
    if (t.k === "sync") { gv.sync.on = !gv.sync.on; lightPost("/api/govee/sync", { on: gv.sync.on }); holdLights(); return true; }
    if (t.k === "power") {
      var on = !lampsOn();
      lamp().forEach(function (d) { if (d.state) d.state.on = on; });
      lightPost("/api/govee/set", { id: "all", on: on }); holdLights(); return true;
    }
    if (t.k === "mute") { muted = !muted; volumeKey("mute"); paint(); return true; }
    if (t.k === "music") { go(function () { window.TVOS_MUSIC.open(); }); return true; }
    return false;
  }

  var ACSS =
    "#ccx.ax .cp{align-items:stretch}" +
    "#ccx.ax .side{width:33rem;gap:.45rem;justify-content:flex-start}" +
    "#ccx.ax .ag{position:relative;width:33rem;flex:none}" +
    "#ccx.ax .ax-t{position:absolute;left:0;top:0;width:7.5rem;height:6.3rem;transition:transform 320ms cubic-bezier(.22,.9,.24,1)}" +
    "#ccx.ax .ax-t.wide{width:16rem}#ccx.ax .ax-t.media{width:16rem;height:13.3rem}#ccx.ax .ax-t.slider{height:13.3rem}" +
    "#ccx.ax .bx{position:absolute;left:0;top:0;right:0;bottom:0;border-radius:1.9rem;transform:translateZ(0);transition:transform 260ms var(--spring,cubic-bezier(.2,.9,.25,1.2))}" +
    "#ccx.ax .wide .bx,#ccx.ax .media .bx,#ccx.ax .slider .bx{background:linear-gradient(180deg,rgba(255,255,255,.15),rgba(255,255,255,.085));box-shadow:inset 0 .0625rem 0 rgba(255,255,255,.2),inset 0 0 0 .0625rem rgba(255,255,255,.07)}" +
    "#ccx.ax .wide .bx{border-radius:3.3rem;display:flex;align-items:center;gap:.8rem;padding:0 .9rem 0 1.05rem}" +
    "#ccx.ax .wide .bx div{min-width:0}" +
    "#ccx.ax .wide b{display:block;font-size:1.12rem;font-weight:650;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#ccx.ax .wide small{display:block;font-size:1.05rem;color:rgba(255,255,255,.62);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#ccx.ax .dot{position:relative;display:flex;align-items:center;justify-content:center;flex:none;width:4.3rem;height:4.3rem;border-radius:50%;background:rgba(255,255,255,.16);font-style:normal;transition:background 180ms,color 180ms}" +
    "#ccx.ax .wide .dot{width:3.9rem;height:3.9rem}" +
    "#ccx.ax .dot svg{width:2.1rem;height:2.1rem}" +
    "#ccx.ax .lit .dot{background:var(--tint);color:#fff}" +
    "#ccx.ax .dot u{position:absolute;right:-.25rem;top:-.25rem;min-width:1.6rem;height:1.6rem;border-radius:.8rem;background:#ff453a;color:#fff;text-decoration:none;font-size:1rem;font-weight:700;line-height:1.6rem;text-align:center}" +
    "#ccx.ax .round .bx{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:.28rem}" +
    "#ccx.ax .round span{font-size:1rem;line-height:1.2rem;color:rgba(255,255,255,.72);white-space:nowrap}" +
    "#ccx.ax .slider .bx{overflow:hidden;border-radius:2.4rem}" +
    "#ccx.ax .slider s{position:absolute;left:0;right:0;top:0;bottom:0;background:#f2f2f5;transform-origin:50% 100%;transition:transform 180ms ease-out}" +
    "#ccx.ax .slider .gl{position:absolute;left:50%;bottom:1.15rem;width:2.4rem;height:2.4rem;margin-left:-1.2rem;color:#fff}" +
    "#ccx.ax .slider .gl.on{color:#3a3a3e}#ccx.ax .slider .gl svg{width:2.4rem;height:2.4rem}" +
    "#ccx.ax .slider .num{position:absolute;left:0;right:0;top:.9rem;text-align:center;font-size:1.05rem;font-weight:700;color:#fff;mix-blend-mode:difference}" +
    "#ccx.ax .pm{position:absolute;left:0;right:0;text-align:center;font-style:normal;font-size:2.4rem;line-height:3rem;font-weight:300;color:rgba(255,255,255,.85);transition:transform 120ms}" +
    "#ccx.ax .pm.up{top:.9rem}#ccx.ax .pm.down{top:5rem}" +
    "#ccx.ax .up-hit .pm.up,#ccx.ax .down-hit .pm.down{transform:scale(1.5)}" +
    "#ccx.ax .media .bx{padding:1.05rem 1.15rem;border-radius:2.1rem}" +
    "#ccx.ax .media .art{position:relative;width:6.4rem;height:6.4rem;border-radius:1.1rem;overflow:hidden;background:linear-gradient(145deg,#ff375f,#bf5af2);display:flex;align-items:center;justify-content:center;margin-bottom:.55rem}" +
    "#ccx.ax .media .art svg{width:3rem;height:3rem}#ccx.ax .media .art img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover}" +
    "#ccx.ax .media b{display:block;font-size:1.3rem;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#ccx.ax .media small{display:block;font-size:1.1rem;color:rgba(255,255,255,.62);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#ccx.ax .media .state{position:absolute;right:1.15rem;top:1.25rem;max-width:6.5rem;text-align:right;font-size:.95rem;line-height:1.3;color:rgba(255,255,255,.55)}" +
    /* focus: a white ring and a lift on everything, so on and off colours stay readable */
    "#ccx.ax .ax-t.focus{z-index:2;background:none;box-shadow:none;color:inherit}" +
    "#ccx.ax .ax-t.focus .bx{transform:scale(1.07)}" +
    "#ccx.ax .wide.focus .bx,#ccx.ax .media.focus .bx,#ccx.ax .slider.focus .bx{box-shadow:0 0 0 .22rem #fff,0 .9rem 2rem rgba(0,0,0,.5)}" +
    "#ccx.ax .round.focus .dot{box-shadow:0 0 0 .22rem #fff,0 .7rem 1.5rem rgba(0,0,0,.5);background:rgba(255,255,255,.34)}" +
    "#ccx.ax .round.lit.focus .dot{background:var(--tint)}#ccx.ax .round.focus span{color:#fff;font-weight:650}" +
    "#ccx.ax .slider.adjust .bx{transform:scale(1.12);box-shadow:0 0 0 .3rem #0a84ff,0 1.2rem 2.4rem rgba(0,0,0,.55)}" +
    "#ccx.ax .ghost{opacity:.42}#ccx.ax .ghost.focus{opacity:1}" +
    "#ccx.ax .moving .bx{transform:scale(1.14)}" +
    "#ccx.ax .jig:not(.moving) .bx::after{content:\"\";position:absolute;right:.15rem;top:.15rem;width:.7rem;height:.7rem;border-radius:50%;background:rgba(255,255,255,.75)}" +
    "#ccx.ax .afoot .slp{gap:.5rem}" +
    "#ccx.ax .foot span{padding:.35rem 2.2rem}" +
    "#ccx.ax .help{min-height:1.3rem;text-align:center;font-size:1.05rem}" +
    "@media (prefers-reduced-motion:reduce){#ccx.ax .ax-t,#ccx.ax .bx,#ccx.ax .slider s{transition:none}}";

  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function deg(c) { return c == null ? "–" : Math.round(H.unit() === "F" ? c * 9 / 5 + 32 : c) + "°"; }
  function hourLabel(h) { return H.get("clock") === "24h" ? (h < 10 ? "0" : "") + h : (h % 12 || 12) + (h < 12 ? "am" : "pm"); }
  function minutesLeft() { return sleepEnds ? Math.max(0, Math.ceil((sleepEnds - Date.now()) / 60000)) : 0; }

  function layout() {
    var v = H.get("ccLayout") || {};
    var size = {}; for (var k in v.size || {}) size[k] = v.size[k];
    return { order: (v.order || []).slice(), wide: (v.wide || []).slice(), off: (v.off || []).slice(), size: size };
  }
  function saveLayout(v) { H.set("ccLayout", v); }
  // every tile this TV can offer, in the saved order (new ones go to the end)
  function ordered() {
    var all = available(), order = layout().order;
    function rank(t) { var i = order.indexOf(t.k); return i < 0 ? order.length + all.indexOf(t) : i; }
    return all.slice().sort(function (a, b) { return rank(a) - rank(b); });
  }
  // what can be focused: the tiles shown, while editing the removed ones too, then the Edit / Done button
  function tiles() {
    if (apple()) return appleList();
    var v = layout(), all = ordered();
    var shown = all.filter(function (t) { return v.off.indexOf(t.k) < 0; });
    shown.forEach(function (t) { t.wide = v.wide.indexOf(t.k) >= 0; });
    if (editing) all.forEach(function (t) { if (v.off.indexOf(t.k) >= 0) shown.push({ k: t.k, name: t.name, note: "Add back", ghost: true }); });
    shown.push({ k: "edit", name: editing ? "Done" : "Edit", foot: true });
    return shown;
  }
  // the same two-column packing the screen does, as rows of positions in the list
  function rowsOf(list) {
    var rows = [], used = 2;
    list.forEach(function (t, i) {
      var w = t.wide || t.foot ? 2 : 1;
      if (used + w > 2 || t.foot) { rows.push([]); used = 0; }
      rows[rows.length - 1].push({ i: i, col: used, w: w });
      used += w;
    });
    return rows;
  }
  function step(list, from, dx, dy) {
    if (apple()) return appleStep(list, from, dx, dy);
    var rows = rowsOf(list), r = 0, c = 0;
    rows.forEach(function (row, y) { row.forEach(function (cell, x) { if (cell.i === from) { r = y; c = x; } }); });
    if (dx) return rows[r][c + dx] ? rows[r][c + dx].i : from;
    var row = rows[r + dy];
    if (!row) return from;
    var col = rows[r][c].col, best = row[0];
    row.forEach(function (cell) { if (Math.abs(cell.col - col) < Math.abs(best.col - col)) best = cell; });
    return best.i;
  }
  function menuItems(t) {
    var out = [["move", "Move"], ["size", t.wide || t.kind === "wide" ? "Smaller" : "Wider"]];
    if (t.kind === "media" || t.kind === "slider") out.pop();   // these have one size
    if (t.k !== "gear") out.push(["off", "Remove"]);   // Settings always stays
    out.push(["no", "Cancel"]);
    return out;
  }
  function moveTile(to) {
    var list = tiles(), target = list[to];
    if (!target || target.foot || target.ghost || to === at) return;
    var keys = (apple() ? appleOrdered() : ordered()).map(function (t) { return t.k; }), a = keys.indexOf(moving), b = keys.indexOf(target.k);
    keys.splice(a, 1); keys.splice(b, 0, moving);
    var v = layout(); v.order = keys; saveLayout(v);
    tiles().forEach(function (t, i) { if (t.k === moving) at = i; });
  }
  function menuPick() {
    var t = tiles()[at], what = menuItems(t)[mi][0], v = layout();
    menu = null;
    if (what === "move") moving = t.k;
    else if (what === "off") { v.off.push(t.k); saveLayout(v); }
    else if (what === "size" && apple()) {
      v.size[t.k] = t.kind === "wide" ? "round" : "wide";
      var trial = appleOrdered().filter(function (x) { return v.off.indexOf(x.k) < 0; });
      trial.forEach(function (x) { if (v.size[x.k] && (x.kind === "round" || x.kind === "wide")) x.kind = v.size[x.k]; });
      if (v.size[t.k] === "wide" && place(trial) > MAXROWS) tip = "There isn't room for another wide tile.";
      else { saveLayout(v); tiles().forEach(function (x, i) { if (x.k === t.k) at = i; }); }
    }
    else if (what === "size") {
      if (t.wide) v.wide.splice(v.wide.indexOf(t.k), 1); else v.wide.push(t.k);
      var test = tiles().filter(function (x) { return !x.foot && !x.ghost; });
      test.forEach(function (x) { if (x.k === t.k) x.wide = !t.wide; });
      if (!t.wide && rowsOf(test).length > MAXROWS) tip = "There isn't room for another wide tile."; else saveLayout(v);
    }
    paint();
  }
  function editPress() {
    var t = tiles()[at];
    if (t.foot) { editing = false; at = tiles().length - 1; }
    else if (t.ghost) {
      var v = layout(); v.off.splice(v.off.indexOf(t.k), 1);
      if (apple() && place(appleOrdered().filter(function (x) { return v.off.indexOf(x.k) < 0; })) > MAXROWS) tip = "There isn't room. Make a wide tile smaller first.";
      else { saveLayout(v); tiles().forEach(function (x, i) { if (x.k === t.k) at = i; }); }
    }
    else { menu = t.k; mi = 0; }
    paint();
  }

  function available() {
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
    if (window.TVOS_MUSIC && H.featOn("extras")) {
      var song = window.TVOS_MUSIC.now();
      out.push({ k: "music", name: "Now Playing", note: song ? song.title : "Nothing playing", lit: !!(song && song.playing) });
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
    return h + skyHtml();
  }
  function skyHtml() {
    function at(v) { if (!v) return "–"; var d = new Date(v * 1000), m = d.getUTCMinutes(); return hm(d.getUTCHours(), m); }
    function hm(h, m) { return (H.get("clock") === "24h" ? (h < 10 ? "0" : "") + h : (h % 12 || 12)) + ":" + (m < 10 ? "0" : "") + m + (H.get("clock") === "24h" ? "" : h < 12 ? " am" : " pm"); }
    var q = wx.aqi, word = q == null ? "" : q <= 50 ? "Good" : q <= 100 ? "Moderate" : q <= 150 ? "Poor for some" : q <= 200 ? "Unhealthy" : q <= 300 ? "Very unhealthy" : "Hazardous";
    return '<div class="sky"><div><small>Sunrise</small>' + at(wx.sunrise) + "</div><div><small>Sunset</small>" + at(wx.sunset) +
      "</div><div><small>Air quality</small>" + (q == null ? "–" : q + " " + word) + "</div></div>";
  }
  function clockText() {
    var d = new Date(), m = d.getMinutes(), h = d.getHours();
    return (H.get("clock") === "24h" ? (h < 10 ? "0" : "") + h : (h % 12 || 12)) + ":" + (m < 10 ? "0" : "") + m;
  }
  function paint() {
    if (!open) return;
    var list = tiles();
    if (at >= list.length) at = list.length - 1;
    if (apple()) { appleSide(list); paintWeather(); return; }
    var side = '<div class="clk"><b>' + clockText() + '</b><span class="dim">' +
      esc(new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })) + "</span></div>";
    var shown = list.filter(function (t) { return !t.foot; }), busy = choosing || !!menu;
    var dense = rowsOf(shown).length > 3;
    side += '<div class="grid2' + (dense ? " dense" : "") + '">' + shown.map(function (t, i) {
      return '<div class="tl' + (t.lit && !editing ? " lit" : "") + (t.wide ? " wide" : "") + (t.ghost ? " ghost" : "") + (moving === t.k ? " moving" : "") +
        (!busy && i === at ? " focus" : "") + '" data-k="' + t.k + '">' + (t.k === "gear" ? H.gearIcon : IC[t.k]) +
        "<div><b>" + esc(t.name) + "</b><small>" + esc(t.note) + "</small></div></div>";
    }).join("") + "</div>";
    if (choosing) side += '<div class="slp">' + SLEEP.map(function (v, i) { return "<span" + (i === si ? ' class="focus"' : "") + ">" + (v ? v + " min" : "Off") + "</span>"; }).join("") + "</div>";
    else if (menu) side += '<div class="slp">' + menuItems(list[at]).map(function (m, i) { return "<span" + (i === mi ? ' class="focus"' : "") + ">" + m[1] + "</span>"; }).join("") + "</div>";
    else side += '<div class="foot"><span' + (at === list.length - 1 ? ' class="focus"' : "") + ">" + list[list.length - 1].name + "</span></div>";
    var help = choosing ? "Left and right to choose. OK to set. Back to cancel." : menu ? "Left and right to choose. OK to use. Back to cancel."
      : moving ? "Arrows to move the tile. OK to put it down." : editing ? "OK on a tile to change it. Back when you're done." : "Arrows to choose. OK to use. Back to close.";
    side += '<p class="help">' + (tip || help) + "</p>";
    root.querySelector(".side").innerHTML = side;
    paintWeather();
  }
  function paintWeather() {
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
    if (moving) { moving = null; paint(); return; }
    if (editing) { editPress(); return; }
    if (t.foot) { editing = true; at = 0; paint(); return; }
    if (apple() && applePress()) return;
    if (t.k === "sleep") { choosing = true; si = minutesLeft() ? 0 : 2; paint(); }
    else if (t.k === "lights") go(function () { window.TVOS_LIGHTS.open(); });
    else if (t.k === "wall") go(function () { window.TVOS_WP.open(); });
    else if (t.k === "saver") go(function () { window.TVSS.start(); }, 450);
    else if (t.k === "msg") go(function () { window.TVOS_MSG.openList(); });
    else if (t.k === "gear") go(function () { H.openSettings(); });
    else if (t.k === "music") go(function () { window.TVOS_MUSIC.open(); });
  }

  function build() {
    if (root) return;
    var st = document.createElement("style"); st.textContent = CSS + (apple() ? ACSS : ""); document.head.appendChild(st);
    root = document.createElement("div"); root.id = "ccx"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Control Center");
    root.innerHTML = '<div class="cp"><div class="wx"></div><div class="side"></div></div>';
    if (apple()) root.className = "ax";
    document.body.appendChild(root);
    document.addEventListener("visibilitychange", function () { if (document.hidden && open) close(); });
  }
  function openScreen() {
    if (!H || open) return;
    build();
    open = true; at = 0; choosing = false; editing = false; menu = moving = null; tip = ""; lastKey = Date.now(); adjust = null;
    paint();
    root.classList.add("on");
    loadWeather(); loadSleep(); loadLights();
    tick = setInterval(function () {
      if (Date.now() - lastKey > IDLE_CLOSE) { close(); return; }
      loadLights(); paint();
    }, 5000);
  }
  function close() {
    open = false; choosing = false; editing = false; menu = moving = null; tip = ""; adjust = null;
    flush(); clearInterval(tick);
    root.classList.remove("on");
  }
  function back() {
    tip = "";
    if (adjust) { adjust = null; flush(); }
    else if (choosing) choosing = false;
    else if (menu) menu = null;
    else if (moving) moving = null;
    else if (editing) { editing = false; at = tiles().length - 1; }
    else { close(); return; }
    paint();
  }
  // a message popup or the screensaver sits above this panel: their keys are not ours
  function covered() { return !!document.querySelector(".msg-ov.on") || !!(window.TVSS && window.TVSS.isOn()); }
  function key(e) {
    if (!open || covered()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type !== "keydown") return;
    lastKey = Date.now();
    var a = H.arrowOf(e);
    if (a) {
      tip = "";
      if (adjust) {
        if (a[1]) { if (adjust === "bright") slideLights(-a[1]); else if (!e.repeat || Date.now() - (key.last || 0) > 220) { key.last = Date.now(); stepVolume(-a[1]); } }
        return;
      }
      if (choosing) { if (a[0]) si = Math.max(0, Math.min(SLEEP.length - 1, si + a[0])); }
      else if (menu) { if (a[0]) mi = Math.max(0, Math.min(menuItems(tiles()[at]).length - 1, mi + a[0])); }
      else {
        var to = step(tiles(), at, a[0], a[1]);
        if (moving) moveTile(to); else at = to;
      }
      paint();
      return;
    }
    if (H.isBack(e)) { back(); return; }
    if (H.isOk(e) && !e.repeat) { tip = ""; if (adjust) { adjust = null; flush(); paint(); return; } if (choosing) setSleep(SLEEP[si]); else if (menu) menuPick(); else press(); }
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
