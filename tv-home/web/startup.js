/* Startup animation for Asher’s tvOS: the “operating system launching” moment.
 *
 * Owns the #boot overlay (markup + CSS live in index.html, so it paints before anything else loads).
 *   cold start   mark → wordmark letter by letter → progress that follows the real loading stages → “door opens” onto Home
 *   wake         the same, short (about a second), played when the TV wakes from standby (the launcher calls tv.wake())
 *   short / off  Settings > Startup animation
 * Everything animates transform and opacity only (no blur, no endless loops). Home never waits longer than it really
 * needs to: the animation has a floor (min) and ends the moment the page is ready.
 *
 * API (window.TVSTART): mode() min() stage(frac, text) finish(el, done) wake() play(kind) setMode(m)
 */
(function () {
  "use strict";
  var doc = document, root = doc.documentElement;
  var NAME = "Asher’s tvOS";
  var native = !!window.TVOS;            // inside the launcher: the native splash already drew the logo
  var reduced = false;
  try { reduced = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}

  function savedMode() {
    var m = null;
    try {
      var raw = (window.TVOS && TVOS.kept && TVOS.kept("tvhome.settings")) || localStorage.getItem("tvhome.settings") ||
        localStorage.getItem("mock:tvhome.settings");
      m = raw ? JSON.parse(raw).startup : null;
    } catch (e) {}
    try { if (window.COUCH_CONFIG && window.COUCH_CONFIG.features && window.COUCH_CONFIG.features.startup === false) return "off"; } catch (e) {}
    return m === "short" || m === "off" ? m : "full";
  }
  var MODE = savedMode();

  // A page reload a moment after start (settings synced from the computer) is not a new launch: no replay.
  var soft = false;
  try {
    var t = +sessionStorage.getItem("tvstart.t") || 0;
    soft = t && Date.now() - t < 25000;
    sessionStorage.setItem("tvstart.t", String(Date.now()));
  } catch (e) {}


  // ---------------- asherOS ("New extras") ----------------
  // "asher" is written by hand, eases into the clean lettering, then "OS" and a thin bar. The lettering is pictures
  // (no waiting for a font) and everything moves with transform and opacity; only the pen line redraws itself.
  // Geometry is on a 1100 x 320 canvas, shared with word-asher.png and word-os.png.
  var PEN = "M 506 306 C 530 282 566 224 612 212 C 646 204 664 216 668 232 C 654 204 598 208 574 252 C 550 298 570 326 598 322 C 634 316 658 266 672 214 C 662 256 650 296 662 314 C 674 332 708 316 736 284 C 758 262 772 232 784 212 C 788 240 822 260 816 292 C 810 322 772 332 750 316 C 782 330 822 320 850 292 C 910 262 976 170 986 106 C 993 60 960 52 944 98 C 924 158 908 246 894 322 C 908 258 946 208 980 208 C 1016 208 1004 252 994 286 C 984 322 1006 332 1036 312 C 1076 288 1136 270 1134 232 C 1132 198 1084 202 1064 242 C 1044 288 1068 324 1108 322 C 1144 320 1172 296 1198 262 C 1210 246 1218 228 1222 210 C 1222 232 1250 226 1270 218 C 1266 250 1244 292 1254 312 C 1264 332 1298 316 1324 288";
  var APPLE_FULL = 5200, APPLE_SHORT = 1300;
  function isApple() {
    var f = (window.COUCH_CONFIG && window.COUCH_CONFIG.features) || {};
    return f.extras === true;
  }
  var APPLE = isApple();
  var APPLE_CSS =
    "#boot.apple{background:#000}" +
    "#boot.apple .aw{position:absolute;left:50%;top:17rem;width:103.125rem;height:30rem;margin-left:-51.5625rem}" +
    "#boot.apple .aw>*{position:absolute;left:0;top:0;width:100%;height:100%}" +
    "#boot.apple .cur{overflow:visible;transform-origin:0 0;opacity:0}" +
    "#boot.apple .cur path{fill:none;stroke-width:19;stroke-linecap:round;stroke-linejoin:round}" +
    "#boot.apple .wa{opacity:0;transform:scale(1.07);transform-origin:37.6% 59.4%}" +
    "#boot.apple .wo{opacity:0;transform:translateX(1.3%)}" +
    "#boot.apple .abar{position:absolute;left:50%;top:49.8rem;width:24.4rem;height:.7rem;margin-left:-12.2rem;border-radius:.35rem;background:rgba(255,255,255,.18);overflow:hidden;opacity:0}" +
    "#boot.apple .abar b,#boot.apple .abar s{position:absolute;left:0;top:0;width:100%;height:100%;border-radius:.35rem;background:#fff;transform-origin:0 50%;transform:scaleX(0)}" +
    "#boot.apple .boot-note{top:53rem}" +
    "#boot.apple .abar s{transition:transform 240ms ease-out}#boot.apple.full-bar .abar s{transform:scaleX(1)}" +
    /* full: write 0.25-2.25 s, melt 2.7-3.9 s, OS 3.75 s, bar 4 s */
    "#boot.apple.k-full.go .cur{animation:as-cur 3420ms linear both,as-melt 950ms cubic-bezier(.45,0,.25,1) 2700ms forwards}" +
    "#boot.apple.k-full.go .cur path{animation:as-write 2000ms cubic-bezier(.45,.05,.4,1) 250ms both,as-thick 950ms ease-in-out 2700ms forwards}" +
    "#boot.apple.k-full.go .wa{animation:as-clean 720ms cubic-bezier(.3,0,.2,1) 3170ms forwards}" +
    "#boot.apple.k-full.go .wo{animation:as-os 600ms cubic-bezier(.22,1,.36,1) 3750ms forwards}" +
    "#boot.apple.k-full.go .abar{animation:bt-in 350ms ease-out 4000ms forwards}" +
    "#boot.apple.k-full.go .abar b{animation:as-bar 1100ms cubic-bezier(.4,0,.3,1) 4100ms forwards}" +
    "#boot.apple.k-short.go .wa,#boot.apple.k-short.go .wo,#boot.apple.k-wake.go .wa,#boot.apple.k-wake.go .wo{animation:as-clean 460ms cubic-bezier(.22,1,.36,1) forwards}" +
    "#boot.apple.k-short.go .abar{animation:bt-in 250ms ease-out 200ms forwards}#boot.apple.k-short.go .abar b{animation:as-bar 850ms cubic-bezier(.4,0,.3,1) 250ms forwards}" +
    "#boot.apple.k-off .wa,#boot.apple.k-off .wo,#boot.apple.k-reduced .wa,#boot.apple.k-reduced .wo{opacity:1;transform:none}" +
    "#boot.apple .b-core{transform-origin:50% 40%}#boot.apple.open .b-core{transform:scale(1.14)}" +
    "@keyframes as-cur{0%,86%{opacity:1}100%{opacity:0}}" +
    "@keyframes as-melt{to{transform:translate(5.35%,-3.19%) scale(.6447,1.0408)}}" +
    "@keyframes as-write{from{stroke-dashoffset:var(--len)}to{stroke-dashoffset:0}}" +
    "@keyframes as-thick{to{stroke-width:25}}" +
    "@keyframes as-clean{from{opacity:0;transform:scale(1.07)}to{opacity:1;transform:none}}" +
    "@keyframes as-os{from{opacity:0;transform:translateX(1.3%)}to{opacity:1;transform:none}}" +
    "@keyframes as-bar{to{transform:scaleX(.86)}}";
  var APPLE_HTML = '<div class="b-core"><div class="aw">' +
    '<svg class="cur" viewBox="0 0 1100 320"><defs><linearGradient id="boot-spec" gradientUnits="userSpaceOnUse" x1="506" y1="300" x2="1324" y2="160">' +
    '<stop offset="0" stop-color="#0A84FF"/><stop offset=".28" stop-color="#5E5CE6"/><stop offset=".52" stop-color="#BF5AF2"/><stop offset=".76" stop-color="#FF375F"/><stop offset="1" stop-color="#FF9F0A"/></linearGradient></defs>' +
    '<g transform="translate(-347.9 -61.64) scale(.98)"><path stroke="url(#boot-spec)" d="' + PEN + '"/></g></svg>' +
    '<img class="wa" src="word-asher.png" alt=""><img class="wo" src="word-os.png" alt=""></div>' +
    '<div class="abar"><b></b><s></s></div><div class="boot-note" id="boot-note"></div></div>';

  var goT = 0;
  function go(el) {   // start moving once the picture can actually be seen (the launcher's black splash lifts at page load)
    if (!APPLE || !el || el.classList.contains("go")) return;
    var path = el.querySelector(".cur path");
    if (path) {
      var len = Math.ceil(path.getTotalLength()) + 2;
      path.style.setProperty("--len", len);
      path.style.strokeDasharray = len + " " + (len + 80);
    }
    el.classList.add("go");
    goT = Date.now();
  }

  var boot = doc.getElementById("boot");
  if (APPLE) {
    var st = doc.createElement("style"); st.textContent = APPLE_CSS; doc.head.appendChild(st);
    doc.title = "asherOS";
    var ico = doc.querySelector('link[rel="icon"]'); if (ico) ico.href = "favicon-os.png";
    if (boot) boot.innerHTML = APPLE_HTML;
  }
  var TPL = boot ? boot.innerHTML : "";
  var kind = reduced ? "reduced" : MODE === "off" || soft ? "off" : MODE === "short" ? "short" : "full";

  function letters(el) {
    var n = el && el.querySelector(".boot-name");
    if (!n || n.getAttribute("data-split")) return;
    n.setAttribute("data-split", "1");
    var h = "";
    for (var i = 0; i < NAME.length; i++) h += '<i style="--i:' + i + '">' + (NAME[i] === " " ? "&nbsp;" : NAME[i]) + "</i>";
    n.setAttribute("aria-label", NAME);
    n.innerHTML = h;
  }
  function setup(el, k, pre) {
    el.className = "k-" + k + (pre ? " pre" : "") + (APPLE ? " apple" : " classic");
    el.style.setProperty("--p", "0.06");
    letters(el);
  }

  var cur = null, stageT = 0, started = 0, finished = false;
  if (boot) {
    setup(boot, kind, native);
    if (kind === "full" || kind === "short") root.classList.add("booting");   // Home waits behind the overlay, then arrives
    cur = boot; started = Date.now();
    if (APPLE) {
      if (!native || doc.readyState === "complete") setTimeout(function () { go(boot); }, 60);
      else {
        window.addEventListener("load", function () { setTimeout(function () { go(boot); }, 380); });
        setTimeout(function () { go(boot); }, 2200);   // never waits on a slow file
      }
    }
  }

  function minFor(k) {
    if (APPLE) return k === "full" ? APPLE_FULL : k === "short" ? APPLE_SHORT : k === "wake" ? 550 : 0;
    return k === "full" ? 1300 : k === "short" ? 800 : k === "wake" ? 450 : 0;
  }

  function stage(frac, text) {
    if (!cur) return;
    stageT = Date.now();
    cur.style.setProperty("--p", String(Math.max(0.06, Math.min(1, frac))));
    var n = cur.querySelector(".boot-note");
    if (n && text && (kind === "full" || cur.className.indexOf("k-full") >= 0)) { n.textContent = text; n.classList.add("on"); }
  }

  // The door opens: the mark and name zoom past you, the ground fades, Home arrives (rise / fade animations in app.css).
  function open(el, done) {
    var k = (el.className.match(/k-(\w+)/) || [])[1] || "full";
    el.classList.add("open");
    root.classList.remove("booting");
    var ms = k === "off" || k === "reduced" ? 320 : 700;
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); if (done) done(); }, ms);
  }
  function finish(el, done) {
    el = el || cur;
    if (!el) { root.classList.remove("booting"); if (done) done(); return; }
    if (APPLE && (kind === "full" || kind === "short")) {
      // the writing is never cut off: wait for its end, let the bar reach the end, then open
      if (!goT) go(el);
      setTimeout(function () {
        el.classList.add("full-bar");
        setTimeout(function () { open(el, done); }, 280);
      }, Math.max(0, goT + minFor(kind) - Date.now()));
      return;
    }
    open(el, done);
  }

  // Play the sequence again over whatever is on screen (Settings > Play now, Developer > Replay, wake from standby).
  var playing = false;
  function play(k, done) {
    if (playing || (boot && boot.parentNode)) { if (done) done(); return; }
    playing = true;
    var el = doc.createElement("div");
    el.id = "boot"; el.setAttribute("aria-hidden", "true"); el.innerHTML = TPL;
    var nm = el.querySelector(".boot-name"); if (nm) nm.removeAttribute("data-split");
    setup(el, k, true);
    el.classList.add("replay");
    doc.body.appendChild(el);
    var prev = cur; cur = el; kind = k;
    var steps = k === "wake" ? [[120, 0.5], [320, 0.9]] : k === "short" ? [[250, 0.6], [550, 1]] : [[400, 0.2, "Starting up"], [800, 0.45, "Loading your apps"], [1100, 0.7, "Checking the weather"], [1350, 1, "Ready"]];
    steps.forEach(function (s) { setTimeout(function () { if (el.parentNode) { el.style.setProperty("--p", String(s[1])); var n = el.querySelector(".boot-note"); if (s[2] && n) { n.textContent = s[2]; n.classList.add("on"); } } }, s[0]); });
    var hold = k === "wake" ? 450 : k === "short" ? 900 : 1700;
    if (APPLE) {
      void el.offsetWidth; go(el);
      hold = minFor(k === "wake" || k === "short" ? k : "full");
      if (k !== "wake") setTimeout(function () { el.classList.add("full-bar"); }, hold - 40);
      hold += k === "wake" ? 0 : 260;
    }
    setTimeout(function () {
      open(el, function () { playing = false; cur = prev; if (done) done(); });
    }, hold);
  }

  function setMode(m) { MODE = m === "short" || m === "off" ? m : "full"; }

  window.TVSTART = {
    mode: function () { return MODE; },
    min: function () { return minFor(kind); },
    kind: function () { return kind; },
    stage: stage,
    finish: function (el, done) { finished = true; finish(el, done); },
    wake: function () {
      if (MODE === "off" || reduced) return;
      play("wake");
    },
    play: function (k) { play(k || (MODE === "off" ? "short" : MODE)); },
    setMode: setMode
  };
})();
