/* Screensaver: a big clock, the date and the weather over whatever background Home is showing.
   Home's wallpaper (a Wallpaper Engine video while the PC is on) or the plain built-in scenes (PC off) keep playing
   behind it; the dock, the shelf and the buttons fade away. Starts after Settings > Screensaver minutes with no key press,
   or on demand (Settings > Start the screensaver now, or the phone). Any key closes it, and that key does nothing else.
   The clock drifts a little every minute so nothing stays in one spot. Only opacity/transform animate. Needs window.TVOS_HOME.
   With the "New extras" feature there are more styles: StandBy (large rounded numbers), Analog (a clock beside the
   month) and Gallery (CC0 paintings from the Cleveland Museum of Art, fetched through the bridge). Without the
   computer, Gallery falls back to Classic. */
(function () {
  "use strict";
  var H = null, el = null, on = false, last = Date.now(), tickT = null, driftT = null, idleT = null, drift = 0;
  var root = document.documentElement;
  var style = "classic", art = [], artAt = 0, artT = null, artSide = 0, artRun = 0, thumbArt = null, thumbAsked = false;
  var STYLES = [["classic", "Classic"], ["standby", "StandBy"], ["analog", "Analog"], ["gallery", "Gallery"]];
  var OLD = { digital: "standby", stack: "standby", art: "gallery" };   // names saved by the first version

  var CSS =
    "#ss{position:fixed;inset:0;z-index:45;display:none;opacity:0;pointer-events:none;transition:opacity 900ms ease-out;" +
    "background:radial-gradient(ellipse at 50% 46%,rgba(0,0,0,.18) 0,rgba(0,0,0,.55) 100%)}" +
    "#ss.show{display:block}#ss.in{opacity:1}" +
    "#ss .ss-in{position:absolute;left:0;right:0;top:50%;text-align:center;transform:translateY(-52%);transition:transform 3000ms ease-in-out}" +
    "#ss .ss-time{font-family:'Antonio','Arial Narrow',sans-serif;font-weight:300;font-size:34rem;line-height:.86;letter-spacing:0;white-space:nowrap;" +
    "color:rgba(255,255,255,.16);-webkit-text-stroke:.1rem rgba(255,255,255,.7);filter:drop-shadow(0 .4rem 2rem rgba(0,0,0,.25))}" +
    "#ss .ss-time i{display:inline-block;font-style:normal;width:.44em;text-align:center}#ss .ss-time i.c{width:.2em}" +
    "#ss .ss-time small{font-size:.16em;letter-spacing:.04em;margin-left:.3em;-webkit-text-stroke:0;color:rgba(255,255,255,.7)}" +
    "#ss .ss-date{margin-top:3.4rem;font-size:var(--fs-headline,2.5rem);font-weight:500;color:rgba(255,255,255,.92);text-shadow:0 .1rem .8rem rgba(0,0,0,.45)}" +
    "#ss .ss-date .wx{margin-left:1.6rem;color:rgba(255,255,255,.8);font-weight:400}" +
    "#ss .ss-date svg{width:2.4rem;height:2.4rem;vertical-align:-.4rem;margin-right:.5rem}" +
    "#ss .ss-date svg,#ss .sb-wx svg{fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}" +
    // the new styles
    "#ss.s-standby,#ss.s-analog,#ss.s-gallery{background:#000}" +
    "#ss:not(.s-classic) .ss-in,#ss:not(.s-standby) .ss-sb,#ss:not(.s-analog) .ss-an,#ss:not(.s-gallery) .ss-ga{display:none}" +
    "#ss .ss-sb,#ss .ss-an{position:absolute;inset:0;font-family:Nunito,Inter,sans-serif;text-shadow:none;transition:transform 3000ms ease-in-out}" +
    "#ss .sb-time{position:absolute;left:0;right:0;top:9.5rem;text-align:center;font-weight:800;font-size:35rem;line-height:1.05;letter-spacing:-.04em;color:#ff9f45;white-space:nowrap;font-variant-numeric:tabular-nums}" +
    "#ss .sb-date{position:absolute;left:9.5rem;top:49.5rem;font-size:3.4rem;font-weight:700;color:#fff}" +
    "#ss .sb-wx{position:absolute;right:9.5rem;top:49.5rem;font-size:3.4rem;font-weight:700;color:rgba(255,255,255,.62)}" +
    "#ss .sb-wx .wx{display:flex;align-items:center;gap:1.1rem}#ss .sb-wx svg{width:3.4rem;height:3.4rem}" +
    "#ss .an-dial{position:absolute;left:10.6rem;top:11.9rem;width:43.75rem;height:43.75rem;border-radius:11.9rem;background:#f4f4f6}" +
    "#ss .an-dial svg{width:100%;height:100%;display:block}" +
    "#ss .an-cal{position:absolute;left:67rem;top:13.4rem;width:42rem;color:#fff}" +
    "#ss .an-cal h3{margin:0 0 2.1rem .9rem;font-size:3rem;font-weight:800;color:#ff453a;text-transform:uppercase}" +
    "#ss .an-cal .gr{display:flex;flex-wrap:wrap}" +
    "#ss .an-cal .gr span{width:6rem;height:4.9rem;display:flex;align-items:center;justify-content:center;font-size:2.4rem;font-weight:800}" +
    "#ss .an-cal .gr span.h{height:3.4rem;font-size:1.9rem;color:#8e8e93}" +
    "#ss .an-cal .gr span.t b{width:4.4rem;height:4.4rem;border-radius:50%;background:#ff453a;display:flex;align-items:center;justify-content:center;font-weight:800}" +
    "#ss .ss-art{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity 2400ms ease-in-out}" +
    "#ss .ss-art.on{opacity:1}" +
    "#ss .ga-shade{position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,.38),rgba(0,0,0,0) 30%,rgba(0,0,0,0) 62%,rgba(0,0,0,.68))}" +
    "#ss .ga-clock{position:absolute;right:6.25rem;top:4.4rem;text-align:right;color:#fff;text-shadow:0 .125rem 1.25rem rgba(0,0,0,.45)}" +
    "#ss .ga-clock span{display:block;font-size:1.9rem;font-weight:600}#ss .ga-clock b{display:block;font-size:9.4rem;line-height:1.08;font-weight:600;letter-spacing:-.04em}" +
    "#ss .ga-cap{position:absolute;left:6.25rem;bottom:4.75rem;max-width:70%;color:#fff;text-shadow:0 .125rem 1rem rgba(0,0,0,.6)}" +
    "#ss .ga-cap b{display:block;font-size:2.6rem;font-weight:700;letter-spacing:-.02em}#ss .ga-cap span{display:block;margin-top:.5rem;font-size:1.75rem;color:rgba(255,255,255,.8)}" +
    "html.saver .top,html.saver .shelf,html.saver .apps,html.saver .hint,html.saver .gclock,html.saver .date{opacity:0!important;transition:opacity 700ms ease-out}";

  function $(id) { return document.getElementById(id); }
  function featOn() { return !window.TVOS_FEAT || TVOS_FEAT.on("screensaver"); }
  function minutes() {
    var m = H && H.get ? H.get("saver") : null;
    return m == null ? 10 : +m;
  }

  function build() {
    if (el) return;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    el = document.createElement("div"); el.id = "ss"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="ss-ga"><img class="ss-art" id="ss-a0" alt=""><img class="ss-art" id="ss-a1" alt=""><div class="ga-shade"></div>' +
      '<div class="ga-clock"><span id="ga-date"></span><b id="ga-time"></b></div><div class="ga-cap"><b id="ga-title"></b><span id="ga-by"></span></div></div>' +
      '<div class="ss-sb" id="ss-sb"><div class="sb-time" id="sb-time"></div><div class="sb-date" id="sb-date"></div><div class="sb-wx" id="sb-wx"></div></div>' +
      '<div class="ss-an" id="ss-an"><div class="an-dial" id="an-dial"></div><div class="an-cal" id="an-cal"></div></div>' +
      '<div class="ss-in" id="ss-in"><div class="ss-time" id="ss-time"></div><div class="ss-date" id="ss-date"></div></div>';
    document.body.appendChild(el);
  }
  function parts() {
    var n = new Date(), h = n.getHours(), m = n.getMinutes(), is24 = !!(H && H.get && String(H.get("clock")) === "24h");
    return { n: n, h: is24 ? (h < 10 ? "0" : "") + h : String(h % 12 || 12), m: (m < 10 ? "0" : "") + m };
  }
  function longDate(d) { return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }); }

  // ---------------- analog ----------------
  function dial() {   // black numbers and hands on the white face, 700 by 700
    var out = '<svg viewBox="-350 -350 700 700">';
    for (var k = 1; k <= 12; k++) {
      var a = k * Math.PI / 6;
      out += '<text x="' + (Math.sin(a) * 268).toFixed(1) + '" y="' + (-Math.cos(a) * 268 + 15).toFixed(1) + '" fill="#111" font-family="Nunito,Inter,sans-serif" font-size="44" font-weight="800" text-anchor="middle">' + k + "</text>";
    }
    return out + '<line id="an-h" x1="0" y1="26" x2="0" y2="-168" stroke="#111" stroke-width="22" stroke-linecap="round"/>' +
      '<line id="an-m" x1="0" y1="26" x2="0" y2="-246" stroke="#111" stroke-width="16" stroke-linecap="round"/>' +
      '<line id="an-s" x1="0" y1="40" x2="0" y2="-282" stroke="#ff9f0a" stroke-width="6" stroke-linecap="round"/><circle r="15" fill="#ff9f0a"/></svg>';
  }
  function calendar(n) {
    var first = new Date(n.getFullYear(), n.getMonth(), 1).getDay(), days = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    var h = "<h3>" + n.toLocaleDateString("en-US", { month: "long" }) + '</h3><div class="gr">';
    "SMTWTFS".split("").forEach(function (d) { h += '<span class="h">' + d + "</span>"; });
    for (var i = 0; i < first; i++) h += "<span></span>";
    for (var day = 1; day <= days; day++) h += day === n.getDate() ? '<span class="t"><b>' + day + "</b></span>" : "<span>" + day + "</span>";
    return h + "</div>";
  }

  // ---------------- gallery ----------------
  function nextArt() {
    if (!on || style !== "gallery" || !art.length) return;
    var a = art[artAt++ % art.length], run = artRun, side = 1 - artSide, img = $("ss-a" + side);
    img.onload = function () {
      if (!on || run !== artRun) return;
      artSide = side;
      // a very wide scroll or a tall portrait is shown whole: filling the screen would blow a strip of it up into a blur
      var shape = img.naturalWidth / img.naturalHeight;
      img.style.objectFit = shape > 1.15 && shape < 2.5 ? "cover" : "contain";
      img.classList.add("on"); $("ss-a" + (1 - side)).classList.remove("on");
      $("ga-title").textContent = a.title;
      $("ga-by").textContent = [[a.artist, a.date].filter(Boolean).join(", "), "Cleveland Museum of Art"].filter(Boolean).join("  ·  ");
    };
    img.onerror = function () { if (on && run === artRun && artAt < art.length) nextArt(); };
    img.src = H.base() + "/api/art/" + a.id + ".jpg";
  }
  function startArt() {
    var run = artRun;
    $("ga-title").textContent = "Getting a painting…"; $("ga-by").textContent = "";
    H.api("GET", "/api/art", null, 30000).then(function (j) {
      if (!on || run !== artRun) return;
      if (!j.items || !j.items.length) { setStyle("classic"); return; }
      art = j.items; artAt = 0; nextArt();
      artT = setInterval(nextArt, 45000);
    }, function () { if (on && run === artRun) setStyle("classic"); });
  }

  function setStyle(next) {
    style = next; artRun++; clearInterval(artT); fill._sig = null;
    el.className = el.className.replace(/ ?s-\w+/g, "") + " s-" + style;
    $("an-dial").innerHTML = style === "analog" ? dial() : "";
    $("ss-a0").classList.remove("on"); $("ss-a1").classList.remove("on");
    if (style === "gallery") startArt();
    fill();
  }
  function chosen() {
    if (!H || !H.featOn || !H.featOn("extras")) return "classic";
    var v = H.get("saverStyle") || "classic";
    v = OLD[v] || v;
    return STYLES.some(function (x) { return x[0] === v; }) ? v : "classic";
  }

  function fill() {   // the same clock and date strings Home shows, read live from the page
    var p = parts();
    if (style === "analog") {
      var sec = p.n.getSeconds(), min = p.n.getMinutes();
      $("an-h").setAttribute("transform", "rotate(" + ((p.n.getHours() % 12) * 30 + min / 2) + ")");
      $("an-m").setAttribute("transform", "rotate(" + (min * 6 + sec / 10) + ")");
      $("an-s").setAttribute("transform", "rotate(" + sec * 6 + ")");
      var day = p.n.toDateString();
      if (fill._sig !== day) { fill._sig = day; $("an-cal").innerHTML = calendar(p.n); }
      return;
    }
    if (style === "standby") {
      var wx = document.querySelector("#date .wx"), w = wx ? wx.outerHTML : "";
      var sig2 = p.h + p.m + "|" + w;
      if (fill._sig === sig2) return;
      fill._sig = sig2;
      $("sb-time").textContent = p.h + ":" + p.m;
      $("sb-date").textContent = longDate(p.n);
      $("sb-wx").innerHTML = w;
      return;
    }
    if (style === "gallery") {
      $("ga-time").textContent = p.h + ":" + p.m; $("ga-date").textContent = longDate(p.n);
      return;
    }
    var face = $("ss-time"), t = $("time"), d = $("date");
    var raw = t && t.innerHTML ? t.innerHTML : p.h + ":" + p.m;
    // runs every second: only rebuild the big clock when the time or the date line really changed (weak TV)
    var sig = raw + "|" + (d ? d.innerHTML : "");
    if (sig === fill._sig && face.firstChild) return;
    fill._sig = sig;
    var cut = raw.indexOf("<"), head = cut < 0 ? raw : raw.slice(0, cut), tail = cut < 0 ? "" : raw.slice(cut);
    // every digit in a cell of the same width, so the clock sits dead centre whatever the numbers are
    face.innerHTML = head.replace(/./g, function (c) { return c === ":" ? '<i class="c">:</i>' : "<i>" + c + "</i>"; }) + tail;
    if (d) $("ss-date").innerHTML = d.innerHTML;
  }
  function moveClock() {   // a small random drift so the picture is never fixed in one place
    drift = (drift + 1) % 4;
    var pos = [[0, 0], [-2.5, 1.5], [2.5, -1.5], [-1.5, -2]][drift], move = "translate(" + pos[0] + "rem," + pos[1] + "rem)";
    $("ss-in").style.transform = move + " translateY(-52%)";
    $("ss-sb").style.transform = move; $("ss-an").style.transform = move;
  }

  // a small picture of a style, for the welcome screen and Settings (any size: it is drawn in a 320 by 180 box)
  function thumb(which) {
    var p = parts(), time = p.h + ":" + p.m;
    function box(inner, bg) {
      return '<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" style="position:absolute;left:0;top:0;width:100%;height:100%;display:block;' + (bg ? "background:" + bg : "") + '">' + inner + "</svg>";
    }
    function text(y, size, fill_, font, weight) { return '<text x="160" y="' + y + '" text-anchor="middle" font-size="' + size + '" font-family="' + font + '" font-weight="' + weight + '" fill="' + fill_ + '">' + time + "</text>"; }
    if (which === "standby") return box('<rect width="320" height="180" fill="#000"/>' + text(122, 98, "#ff9f45", "Nunito,Inter,sans-serif", 800));
    if (which === "analog") {
      return box('<rect width="320" height="180" fill="#000"/><rect x="95" y="25" width="130" height="130" rx="36" fill="#f4f4f6"/>' +
        '<g stroke-linecap="round"><path d="M160 90L126 72" stroke="#111" stroke-width="6"/><path d="M160 90L206 66" stroke="#111" stroke-width="4.5"/><path d="M160 90L182 138" stroke="#ff9f0a" stroke-width="2"/></g><circle cx="160" cy="90" r="4.5" fill="#ff9f0a"/>' +
        [[160, 45, 12], [205, 95, 3], [160, 145, 6], [115, 95, 9]].map(function (n) { return '<text x="' + n[0] + '" y="' + n[1] + '" text-anchor="middle" font-size="13" font-weight="800" font-family="Nunito,Inter,sans-serif" fill="#111">' + n[2] + "</text>"; }).join(""));
    }
    if (which === "gallery") {
      if (!thumbArt && !thumbAsked && H && H.online && H.online()) {
        thumbAsked = true;
        H.api("GET", "/api/art", null, 30000).then(function (j) {
          if (j.items && j.items.length) {
            thumbArt = j.items[0].id;
            Array.prototype.forEach.call(document.querySelectorAll("img[data-gallery]"), function (i) { i.src = H.base() + "/api/art/" + thumbArt + ".jpg"; });
          } else thumbAsked = false;
        }, function () { thumbAsked = false; });
      }
      return '<div style="position:absolute;inset:0;background:linear-gradient(160deg,#6d8aa8,#d8c9a8 60%,#5a6248)"></div><img data-gallery alt="" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover"' +
        (thumbArt ? ' src="' + H.base() + "/api/art/" + thumbArt + '.jpg"' : "") + ' onerror="this.removeAttribute(\'src\')">';
    }
    return '<div style="position:absolute;inset:0;background:var(--wall-img,linear-gradient(160deg,#3b3a8c,#d97aa0 60%,#f2a86a)) center/cover"></div>' +
      box(text(128, 104, "rgba(255,255,255,.62)", "Antonio,sans-serif", 300));
  }

  function start(want) {
    if (on || !H || !featOn()) return;
    build();
    on = true;
    setStyle(typeof want === "string" ? OLD[want] || want : chosen());
    el.classList.add("show");
    root.classList.add("saver");
    void el.offsetWidth;
    el.classList.add("in");
    tickT = setInterval(fill, 1000);
    driftT = setInterval(moveClock, 60000);
  }
  function stop() {
    if (!on) return;
    on = false;
    clearInterval(tickT); clearInterval(driftT); clearInterval(artT); artRun++;
    root.classList.remove("saver");
    if (el) { el.classList.remove("in"); setTimeout(function () { if (!on && el) el.classList.remove("show"); }, 950); }
    last = Date.now();
  }

  // any key closes it, and is not passed on
  function key(e) {
    if (on) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.type === "keydown") stop();
      return;
    }
    last = Date.now();
  }
  ["keydown", "keyup", "keypress"].forEach(function (t) { window.addEventListener(t, key, true); });

  function busy() {   // never start over Settings, a message, a sheet or the picker
    return !!document.querySelector(".settings.on, #wpick.on, .msg.on, #msg.on, .sheet.on, .ask.on");
  }
  function idleCheck() {
    if (on || document.hidden || !H || !featOn()) return;
    var m = minutes();
    if (!m || busy()) return;
    if (Date.now() - last >= m * 60000) start();
  }

  function wrapTv(n) {   // the TV's Home and Back (resume is left alone: bringing the launcher forward to start the saver also resumes the page) reach the page through window.tv, not as key presses
    var T = window.tv;
    if (!T || !T.back) { if (n < 50) setTimeout(function () { wrapTv(n + 1); }, 200); return; }
    ["back", "home"].forEach(function (k) {
      var o = T[k];
      if (typeof o !== "function") return;
      T[k] = function () { if (on) { stop(); return; } last = Date.now(); return o.apply(this, arguments); };
    });
  }

  window.TVSS = { start: start, stop: stop, isOn: function () { return on; }, styles: STYLES, chosen: chosen, thumb: thumb };

  function init() {
    if (!window.TVOS_HOME) { setTimeout(init, 200); return; }
    H = window.TVOS_HOME;
    wrapTv(0);
    try { window.TVOS && TVOS.keep && TVOS.keep("tvhome.saver_on", featOn() ? "1" : "0"); } catch (e) {}   // the native idle watcher reads this
    idleT = setInterval(idleCheck, 15000);
    document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else last = Date.now(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
