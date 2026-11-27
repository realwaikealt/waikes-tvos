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
  // "asher" is written by hand, then each letter reshapes into the clean lettering, one after the other. "OS" slides
  // out from behind the r while the name glides to the middle, then a thin bar. The final lettering is pictures (no
  // waiting for a font). Only the pen lines are redrawn; everything else moves with transform and opacity.
  // Geometry is on a 1100 x 320 canvas, shared with word-asher.png and word-os.png.
  var PEN = "M 506 306 C 530 282 566 224 612 212 C 646 204 664 216 668 232 C 654 204 598 208 574 252 C 550 298 570 326 598 322 C 634 316 658 266 672 214 C 662 256 650 296 662 314 C 674 332 708 316 736 284 C 758 262 772 232 784 212 C 788 240 822 260 816 292 C 810 322 772 332 750 316 C 782 330 822 320 850 292 C 910 262 976 170 986 106 C 993 60 960 52 944 98 C 924 158 908 246 894 322 C 908 258 946 208 980 208 C 1016 208 1004 252 994 286 C 984 322 1006 332 1036 312 C 1076 288 1136 270 1134 232 C 1132 198 1084 202 1064 242 C 1044 288 1068 324 1108 322 C 1144 320 1172 296 1198 262 C 1210 246 1218 228 1222 210 C 1222 232 1250 226 1270 218 C 1266 250 1244 292 1254 312 C 1264 332 1298 316 1324 288";
  var APPLE_FULL = 6600, APPLE_SHORT = 1300;
  // The reshape. "from, to" count the pen's curves; the shape beside them is where those curves end up in the clean
  // letter (a point means that bit of joining stroke shrinks away). Ends stop short of the flat letter edges because
  // a round line end sticks out by half the line's width.
  var CLEAN = [
    [[0, 2, "M175,163 C182,150 194,145 210,145 C232,145 244.5,155 244.5,176 L244.5,195"], [2, 5, "M244.5,195 C230,199 200,197 186,204 C175,208 171,213 171,222 C171,234 182,240 196,240 C222,240 244.5,226 244.5,204"], [5, 7, "M244.5,204 L244.5,239"], [7, 8, [244.5, 239]]],
    [[8, 9, "M355,164 C350,151 337,145 320,145 C300,145 288,155 288,169 C288,185 305,190 322,193"], [9, 10, "M322,193 C342,197 355,204 355,219 C355,233 341,241 320,241 C302,241 288,233 283,218"], [10, 11, [283, 218]]],
    [[11, 12, "M395.5,205 L395.5,110"], [12, 13, "M395.5,110 L395.5,130"], [13, 14, "M395.5,130 L395.5,239"], [14, 15, "M395.5,239 L395.5,185 C398,160 415,145 436,145"], [15, 16, "M436,145 C458,145 469,158 469,180 L469,239"], [16, 17, [469, 239]]],
    [[17, 18, "M511,191 L588,191"], [18, 19, "M588,191 C588,162 573,145 550,145 C525,145 510,166 510,193"], [19, 20, "M510,193 C510,223 526,240 551,240"], [20, 21, "M551,240 C567,240 579,233 588,222"], [21, 22, [588, 222]]],
    [[22, 23, "M669,146 C649,144 634,156 629.5,180 L629.5,147"], [23, 24, "M629.5,147 L629.5,239"], [24, 0, [629.5, 239]]]
  ];
  var MORPH_AT = 2400, MORPH_STAGGER = 150, MORPH_LEN = 950, PER = 22;
  var AFTER_MERGE = 2300;   // the letters settle, the name glides, "OS" arrives and the bar fills
  function isApple() {
    var f = (window.COUCH_CONFIG && window.COUCH_CONFIG.features) || {};
    return f.extras === true;
  }
  var APPLE = isApple();
  // 1 unit of the 1100 x 320 lettering canvas is 0.09375rem. In the full startup the clean name starts 130 units
  // right of its final place (so it is centred while it is only "asher").
  var APPLE_CSS =
    "#boot.apple{background:#000}" +
    "#boot.apple .aw{position:absolute;left:50%;top:17rem;width:103.125rem;height:30rem;margin-left:-51.5625rem}" +
    "#boot.apple .aw>*,#boot.apple .ag>*{position:absolute;left:0;top:0;width:100%;height:100%}" +
    "#boot.apple .ag{will-change:transform}" +
    "#boot.apple .cur{overflow:visible;opacity:0}" +
    "#boot.apple .cur path{fill:none;stroke-width:18.6;stroke-linecap:round;stroke-linejoin:round}" +
    "#boot.apple .cur .shape{display:none}#boot.apple .cur.reshaping .pen{display:none}#boot.apple .cur.reshaping .shape{display:inline}" +
    "#boot.apple .wa{opacity:0}" +
    "#boot.apple .aw .osc{left:64.125rem;width:27.1875rem;overflow:hidden}" +
    "#boot.apple .osc .wo{position:absolute;left:-64.125rem;top:0;width:103.125rem;height:30rem;opacity:0;will-change:transform,opacity}" +
    "#boot.apple .abar{position:absolute;left:50%;top:49.8rem;width:24.4rem;height:.7rem;margin-left:-12.2rem;border-radius:.35rem;background:rgba(255,255,255,.18);overflow:hidden;opacity:0}" +
    "#boot.apple .abar b,#boot.apple .abar s{position:absolute;left:0;top:0;width:100%;height:100%;border-radius:.35rem;background:#fff;transform-origin:0 50%;transform:scaleX(0)}" +
    "#boot.apple .boot-note{top:53rem}" +
    "#boot.apple .abar s{transition:transform 240ms ease-out}#boot.apple.full-bar .abar s{transform:scaleX(1)}" +
    /* full: write 0.25-2.25 s, reshape from 2.4 s (see reshape()); the rest waits for the letters to be done */
    "#boot.apple.k-full .ag,#boot.apple.k-full .osc{transform:translateX(12.1875rem)}" +
    "#boot.apple.k-full.go .cur{animation:as-show 1ms linear forwards}" +
    "#boot.apple.k-full.go .cur .pen{animation:as-write 2000ms cubic-bezier(.45,.05,.4,1) 250ms both}" +
    /* the real letters arrive on top first and only then do the strokes under them leave, so nothing dims or doubles */
    "#boot.apple.k-full.merged .wa{animation:as-show 260ms ease-in-out forwards}" +
    "#boot.apple.k-full.merged .cur{animation:as-show 1ms linear forwards,as-hide 180ms ease-in-out 250ms forwards}" +
    "#boot.apple.k-full.merged .ag,#boot.apple.k-full.merged .osc{animation:as-glide 950ms cubic-bezier(.65,0,.3,1) 520ms forwards}" +
    "#boot.apple.k-full.merged .wo{animation:as-os 950ms cubic-bezier(.65,0,.3,1) 520ms both}" +
    "#boot.apple.k-full.merged .abar{animation:bt-in 350ms ease-out 1100ms forwards}" +
    "#boot.apple.k-full.merged .abar b{animation:as-bar 1050ms cubic-bezier(.4,0,.3,1) 1200ms forwards}" +
    "#boot.apple.k-short.go .wa,#boot.apple.k-short.go .wo,#boot.apple.k-wake.go .wa,#boot.apple.k-wake.go .wo{animation:as-clean 460ms cubic-bezier(.22,1,.36,1) forwards}" +
    "#boot.apple.k-short.go .abar{animation:bt-in 250ms ease-out 200ms forwards}#boot.apple.k-short.go .abar b{animation:as-bar 850ms cubic-bezier(.4,0,.3,1) 250ms forwards}" +
    "#boot.apple.k-off .wa,#boot.apple.k-off .wo,#boot.apple.k-reduced .wa,#boot.apple.k-reduced .wo{opacity:1;transform:none}" +
    "#boot.apple .b-core{transform-origin:50% 40%}#boot.apple.open .b-core{transform:scale(1.14)}" +
    "@keyframes as-show{to{opacity:1}}@keyframes as-hide{from{opacity:1}to{opacity:0}}" +
    "@keyframes as-write{from{stroke-dashoffset:var(--len)}to{stroke-dashoffset:0}}" +
    "@keyframes as-glide{from{transform:translateX(12.1875rem)}to{transform:translateX(0)}}" +
    "@keyframes as-os{0%{opacity:0;transform:translateX(-24.5625rem)}45%{opacity:1}100%{opacity:1;transform:translateX(0)}}" +
    "@keyframes as-clean{from{opacity:0;transform:scale(1.05)}to{opacity:1;transform:none}}" +
    "@keyframes as-bar{to{transform:scaleX(.86)}}";
  // The pen's path was drawn on its own scale; PEN_AT puts it on the lettering canvas, 130 units left of where the
  // clean name sits inside .ag, so the handwriting is centred on the screen.
  var PEN_X = -477.9, PEN_Y = -61.64, PEN_K = .98;
  var APPLE_HTML = '<div class="b-core"><div class="aw"><div class="ag">' +
    '<svg class="cur" viewBox="0 0 1100 320"><defs><linearGradient class="spec" id="boot-spec" gradientUnits="userSpaceOnUse" x1="18" y1="235" x2="819" y2="98">' +
    '<stop offset="0" stop-color="#0A84FF"/><stop offset=".28" stop-color="#5E5CE6"/><stop offset=".52" stop-color="#BF5AF2"/><stop offset=".76" stop-color="#FF375F"/><stop offset="1" stop-color="#FF9F0A"/></linearGradient></defs>' +
    '<path class="pen" stroke="url(#boot-spec)"/><g class="shape"></g></svg>' +
    '<img class="wa" src="word-asher.png" alt=""></div><div class="osc"><img class="wo" src="word-os.png" alt=""></div></div>' +
    '<div class="abar"><b></b><s></s></div><div class="boot-note" id="boot-note"></div></div>';

  // ---------------- the pen and the reshape ----------------
  var SHAPES = null;   // worked out once: the pen's path, and for each letter the same points in both shapes
  function curves() {
    var v = PEN.match(/-?\d+(\.\d+)?/g).map(Number), out = [], x = v[0], y = v[1];
    function at(a, b) { return (a * PEN_K + PEN_X).toFixed(1) + "," + (b * PEN_K + PEN_Y).toFixed(1); }
    for (var i = 2; i + 5 < v.length; i += 6) {
      out.push({ from: at(x, y), c: "C" + at(v[i], v[i + 1]) + " " + at(v[i + 2], v[i + 3]) + " " + at(v[i + 4], v[i + 5]) });
      x = v[i + 4]; y = v[i + 5];
    }
    return out;
  }
  function shapes(svg) {
    if (SHAPES) return SHAPES;
    var cs = curves(), tmp = doc.createElementNS("http://www.w3.org/2000/svg", "path");
    tmp.setAttribute("fill", "none");
    svg.appendChild(tmp);
    function points(d, n) {
      tmp.setAttribute("d", d);
      var len = tmp.getTotalLength(), out = [];
      for (var k = 0; k < n; k++) { var q = tmp.getPointAtLength(len * k / (n - 1)); out.push(q.x, q.y); }
      return out;
    }
    var letters = CLEAN.map(function (list) {
      var from = [], to = [];
      list.forEach(function (r) {
        var set = cs.slice(r[0], r[1] || cs.length), n = PER * set.length;
        from = from.concat(points("M" + set[0].from + " " + set.map(function (c) { return c.c; }).join(" "), n));
        if (typeof r[2] === "string") to = to.concat(points(r[2], n));
        else for (var k = 0; k < n; k++) to.push(r[2][0], r[2][1]);
      });
      return { from: from, to: to };
    });
    svg.removeChild(tmp);
    SHAPES = { pen: "M" + cs[0].from + " " + cs.map(function (c) { return c.c; }).join(" "), letters: letters };
    return SHAPES;
  }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function merged(el) {
    if (el._mergedAt) return;
    el._mergedAt = Date.now();
    el.classList.add("merged");
  }
  function reshape(el) {   // runs from the moment the writing starts; by clock time, so a busy moment never slows it
    var svg = el.querySelector(".cur"), box = el.querySelector(".cur .shape"), grad = el.querySelector(".cur .spec");
    if (!svg || !box || !SHAPES) return merged(el);
    var lines = SHAPES.letters.map(function () {
      var l = doc.createElementNS("http://www.w3.org/2000/svg", "path");
      l.setAttribute("stroke", "url(#boot-spec)");
      box.appendChild(l);
      return l;
    });
    var t0 = 0, total = MORPH_STAGGER * (lines.length - 1) + MORPH_LEN;
    function step(now) {
      if (el._mergedAt) return;
      if (!t0) t0 = now;
      var ms = now - t0 - MORPH_AT;
      if (ms >= 0) {
        svg.classList.add("reshaping");
        var all = ease(Math.min(1, ms / total));   // the colours move with the letters
        grad.setAttribute("x1", (18 + (158 - 18) * all).toFixed(1));
        grad.setAttribute("x2", (819 + (682 - 819) * all).toFixed(1));
        SHAPES.letters.forEach(function (s, i) {
          var t = Math.max(0, Math.min(1, (ms - i * MORPH_STAGGER) / MORPH_LEN)), p = ease(t);
          if (lines[i]._p === p) return;   // a letter that has not moved is left alone
          lines[i]._p = p;
          var d = "";
          for (var k = 0; k < s.from.length; k += 2) d += (k ? "L" : "M") + (s.from[k] + (s.to[k] - s.from[k]) * p).toFixed(1) + " " + (s.from[k + 1] + (s.to[k + 1] - s.from[k + 1]) * p).toFixed(1);
          lines[i].setAttribute("d", d);
          lines[i].style.strokeWidth = (18.6 + 5.4 * p).toFixed(2);
        });
      }
      if (ms >= total) return merged(el);
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
    setTimeout(function () { merged(el); }, MORPH_AT + total + 900);   // if frames stop coming, it still finishes
  }

  var goT = 0;
  function go(el) {   // start moving once the picture can actually be seen (the launcher's black splash lifts at page load)
    if (!APPLE || !el || el.classList.contains("go")) return;
    var svg = el.querySelector(".cur"), pen = el.querySelector(".cur .pen"), full = el.classList.contains("k-full");
    el._mergedAt = 0;
    if (pen && full) {
      try {
        pen.setAttribute("d", shapes(svg).pen);
        var len = Math.ceil(pen.getTotalLength()) + 2;
        pen.style.setProperty("--len", len);
        pen.style.strokeDasharray = len + " " + (len + 80);
      } catch (e) { SHAPES = null; }
    }
    el.classList.add("go");
    goT = Date.now();
    if (full) reshape(el);
  }
  // calls back once the startup has played right through (never cut off in the middle of a letter)
  function whenPlayed(el, k, cb) {
    var at = k === "full" ? (el._mergedAt ? el._mergedAt + AFTER_MERGE : 0) : goT + minFor(k);
    if (at && Date.now() >= at) return cb();
    if (Date.now() - goT > 12000) return cb();
    setTimeout(function () { whenPlayed(el, k, cb); }, at ? Math.max(30, at - Date.now()) : 80);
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
      if (!el.classList.contains("go")) go(el);
      whenPlayed(el, kind, function () {
        el.classList.add("full-bar");
        setTimeout(function () { open(el, done); }, 280);
      });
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
    function leave() { open(el, function () { playing = false; cur = prev; if (done) done(); }); }
    if (APPLE) {
      void el.offsetWidth; go(el);
      whenPlayed(el, k, function () {
        if (k === "wake") return leave();
        el.classList.add("full-bar");
        setTimeout(leave, 280);
      });
      return;
    }
    setTimeout(leave, hold);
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
