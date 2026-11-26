/* Screensaver: a big clock, the date and the weather over whatever background Home is showing.
   Home's wallpaper (a Wallpaper Engine video while the PC is on) or the plain built-in scenes (PC off) keep playing
   behind it; the dock, the shelf and the buttons fade away. Starts after Settings > Screensaver minutes with no key press,
   or on demand (Settings > Start the screensaver now, or the phone). Any key closes it, and that key does nothing else.
   The clock drifts a little every minute so nothing stays in one spot. Only opacity/transform animate. Needs window.TVOS_HOME.
   With the "New extras" feature there are more styles: large digital, analog, stacked, and art (CC0 paintings from the
   Cleveland Museum of Art, fetched through the bridge) with a small clock. Without the computer, art falls back to classic. */
(function () {
  "use strict";
  var H = null, el = null, on = false, last = Date.now(), tickT = null, driftT = null, idleT = null, drift = 0;
  var root = document.documentElement;
  var style = "classic", art = [], artAt = 0, artT = null, artSide = 0, artRun = 0;
  var STYLES = [["classic", "Classic over the wallpaper"], ["digital", "Large digital"], ["analog", "Analog"], ["stack", "Stacked"], ["art", "Art and clock"]];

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
    "#ss.s-digital,#ss.s-analog,#ss.s-stack,#ss.s-art{background:#000}" +
    "#ss .ss-big{font-weight:200;font-size:21rem;line-height:1;letter-spacing:-.04em;color:#f5f5f7;white-space:nowrap;font-variant-numeric:tabular-nums}" +
    "#ss .ss-big small{font-size:.17em;font-weight:500;letter-spacing:0;margin-left:.6em;color:rgba(255,255,255,.55)}" +
    "#ss .ss-two{display:flex;flex-direction:column;align-items:center;font-family:'Antonio','Arial Narrow',sans-serif;font-weight:600;font-size:19rem;line-height:1.08;font-variant-numeric:tabular-nums}" +
    "#ss .ss-two b{color:#f5f5f7;font-weight:inherit}#ss .ss-two u{color:#ff9a4d;text-decoration:none}" +
    "#ss.s-stack .ss-date{margin-top:2.5rem}" +
    "#ss .ss-dial{width:46rem;height:46rem;max-height:76vh;display:block;margin:0 auto}" +
    "#ss.s-analog .ss-date{margin-top:1rem;font-size:2rem}" +
    "#ss .ss-art{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity 2400ms ease-in-out}" +
    "#ss .ss-art.on{opacity:1}" +
    "#ss .ss-cap{position:absolute;left:3.5rem;bottom:2.75rem;max-width:62%;padding:.9rem 1.4rem;border-radius:1.1rem;background:rgba(0,0,0,.58);color:#fff;font-size:1.25rem;line-height:1.35}" +
    "#ss .ss-cap b{display:block;font-size:1.6rem;font-weight:650}#ss .ss-cap span{opacity:.7}" +
    "#ss .ss-mini{position:absolute;right:3.5rem;bottom:2.75rem;padding:.7rem 1.5rem;border-radius:1.1rem;background:rgba(0,0,0,.58);color:#fff;text-align:right}" +
    "#ss .ss-mini b{display:block;font-size:4rem;font-weight:300;line-height:1.1}#ss .ss-mini span{font-size:1.25rem;opacity:.78}" +
    "#ss.s-art .ss-in,#ss:not(.s-art) .ss-art,#ss:not(.s-art) .ss-cap,#ss:not(.s-art) .ss-mini{display:none}" +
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
    el.innerHTML = '<img class="ss-art" id="ss-a0" alt=""><img class="ss-art" id="ss-a1" alt="">' +
      '<div class="ss-cap" id="ss-cap" hidden></div><div class="ss-mini" id="ss-mini"><b></b><span></span></div>' +
      '<div class="ss-in" id="ss-in"><div id="ss-face"></div><div class="ss-date" id="ss-date"></div></div>';
    document.body.appendChild(el);
  }
  function parts() {
    var n = new Date(), h = n.getHours(), m = n.getMinutes(), is24 = !!(H && H.get && String(H.get("clock")) === "24");
    return { n: n, h: is24 ? (h < 10 ? "0" : "") + h : String(h % 12 || 12), m: (m < 10 ? "0" : "") + m, ap: is24 ? "" : h < 12 ? "AM" : "PM" };
  }
  function dial() {
    var out = '<svg class="ss-dial" viewBox="-100 -100 200 200"><circle r="96" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1"/>';
    for (var i = 0; i < 60; i++) {
      var big = i % 5 === 0;
      out += '<line x1="0" y1="-93" x2="0" y2="' + (big ? -84 : -89) + '" stroke="rgba(255,255,255,' + (big ? ".9" : ".35") + ')" stroke-width="' + (big ? 1.8 : 0.8) + '" transform="rotate(' + i * 6 + ')"/>';
    }
    for (var k = 1; k <= 12; k++) {
      var a = k * Math.PI / 6;
      out += '<text x="' + (Math.sin(a) * 72).toFixed(1) + '" y="' + (-Math.cos(a) * 72 + 4.6).toFixed(1) + '" fill="#f5f5f7" font-size="13" font-weight="500" text-anchor="middle">' + k + "</text>";
    }
    return out + '<line id="ss-hh" x1="0" y1="8" x2="0" y2="-46" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>' +
      '<line id="ss-mm" x1="0" y1="10" x2="0" y2="-70" stroke="#fff" stroke-width="3" stroke-linecap="round"/>' +
      '<line id="ss-sec" x1="0" y1="16" x2="0" y2="-80" stroke="#ff9a4d" stroke-width="1.1" stroke-linecap="round"/><circle r="3" fill="#ff9a4d"/></svg>';
  }
  function dateLine() {
    var d = $("date");
    if (d && d.innerHTML && $("ss-date")._html !== d.innerHTML) { $("ss-date").innerHTML = d.innerHTML; $("ss-date")._html = d.innerHTML; }
  }
  function nextArt() {
    if (!on || style !== "art" || !art.length) return;
    var a = art[artAt++ % art.length], run = artRun, side = 1 - artSide, img = $("ss-a" + side);
    img.onload = function () {
      if (!on || run !== artRun) return;
      artSide = side;
      img.classList.add("on"); $("ss-a" + (1 - side)).classList.remove("on");
      var cap = $("ss-cap");
      cap.hidden = false;
      cap.textContent = "";
      var t = document.createElement("b"); t.textContent = a.title; cap.appendChild(t);
      cap.appendChild(document.createTextNode([a.artist, a.date].filter(Boolean).join(", ")));
      var c = document.createElement("span"); c.textContent = "  ·  Cleveland Museum of Art, CC0"; cap.appendChild(c);
    };
    img.onerror = function () { if (on && run === artRun && artAt < art.length) nextArt(); };
    img.src = H.base() + "/api/art/" + a.id + ".jpg";
  }
  function startArt() {
    var run = artRun;
    $("ss-cap").hidden = false;
    $("ss-cap").textContent = "Getting a painting…";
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
    $("ss-face").innerHTML = style === "analog" ? dial() : "";
    $("ss-face").className = style === "classic" ? "ss-time" : style === "digital" ? "ss-big" : style === "stack" ? "ss-two" : "";
    $("ss-face").id = "ss-face";
    $("ss-date")._html = null;
    $("ss-cap").hidden = true;
    $("ss-a0").classList.remove("on"); $("ss-a1").classList.remove("on");
    if (style === "art") startArt();
    fill();
  }
  function chosen() {
    if (!H || !H.featOn || !H.featOn("extras")) return "classic";
    var v = H.get("saverStyle") || "classic";
    return STYLES.some(function (x) { return x[0] === v; }) ? v : "classic";
  }

  function fill() {   // the same clock and date strings Home shows, read live from the page
    var p = parts(), face = $("ss-face");
    if (style === "analog") {
      var sec = p.n.getSeconds(), min = p.n.getMinutes();
      $("ss-hh").setAttribute("transform", "rotate(" + ((p.n.getHours() % 12) * 30 + min / 2) + ")");
      $("ss-mm").setAttribute("transform", "rotate(" + (min * 6 + sec / 10) + ")");
      $("ss-sec").setAttribute("transform", "rotate(" + sec * 6 + ")");
      dateLine(); return;
    }
    if (style === "digital" || style === "stack") {
      var html = style === "digital" ? p.h + ":" + p.m + (p.ap ? "<small>" + p.ap + "</small>" : "") : "<b>" + p.h + "</b><u>" + p.m + "</u>";
      if (fill._sig !== html) { fill._sig = html; face.innerHTML = html; }
      dateLine(); return;
    }
    if (style === "art") {
      var mini = $("ss-mini"), when = p.n.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
      mini.firstChild.textContent = p.h + ":" + p.m; mini.lastChild.textContent = when;
      return;
    }
    var t = $("time"), d = $("date");
    var raw = t && t.innerHTML ? t.innerHTML : (function () {
      var n = new Date(); return n.getHours() + ":" + (n.getMinutes() < 10 ? "0" : "") + n.getMinutes();
    })();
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
    var pos = [[0, 0], [-2.5, 1.5], [2.5, -1.5], [-1.5, -2]][drift];
    $("ss-in").style.transform = "translate(" + pos[0] + "rem," + pos[1] + "rem) translateY(-52%)";
  }

  function start(want) {
    if (on || !H || !featOn()) return;
    build();
    on = true;
    setStyle(typeof want === "string" ? want : chosen());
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

  window.TVSS = { start: start, stop: stop, isOn: function () { return on; }, styles: STYLES, chosen: chosen };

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
