/* Screensaver: a big clock, the date and the weather over whatever background Home is showing.
   Home's wallpaper (a Wallpaper Engine video while the PC is on) or the plain built-in scenes (PC off) keep playing
   behind it; the dock, the shelf and the buttons fade away. Starts after Settings > Screensaver minutes with no key press,
   or on demand (Settings > Start the screensaver now, or the phone). Any key closes it, and that key does nothing else.
   The clock drifts a little every minute so nothing stays in one spot. Only opacity/transform animate. Needs window.TVOS_HOME.
   With "New extras" there is also an idle screen that comes first, after one minute: the clock glides a little lower,
   the dock folds into a thin pill and the top buttons fade (the music island stays). From there the Classic saver is a
   continuation: the same clock keeps gliding into the saver's place. The first press only wakes, and it all glides back.
   With the "New extras" feature there are more styles: StandBy (large rounded numbers), Analog (a clock beside the
   month) and Artwork (the sections picked on the Artwork page, artwork.js; the bridge finds and fetches the pictures).
   Each picture gets a small caption that fades away; holding OK hides that picture for good. Without the computer,
   Artwork falls back to Classic. */
(function () {
  "use strict";
  var H = null, el = null, on = false, last = Date.now(), tickT = null, driftT = null, idleT = null, drift = 0;
  var root = document.documentElement;
  var style = "classic", art = [], artAt = 0, artT = null, artSide = 0, artRun = 0, thumbArt = null, thumbAsked = false;
  var artNow = null, capT = null, holdT = null, holding = false, retryT = null;
  var calm = false, CALM_AFTER = 60000, eaten = null, calmEatClick = 0, CALM_DROP = 110;
  var STYLES = [["classic", "Classic"], ["standby", "StandBy"], ["analog", "Analog"], ["gallery", "Artwork"]];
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
    "#ss .ss-art{object-fit:contain}" +
    "#ss .ga-cap{position:absolute;left:4.5rem;bottom:3.4rem;max-width:62rem;color:#fff;text-shadow:0 .125rem .9rem rgba(0,0,0,.85);opacity:0;transform:translateY(.8rem);transition:opacity 1400ms ease,transform 1400ms cubic-bezier(.3,.7,.2,1)}" +
    "#ss .ga-cap.show{opacity:1;transform:none}" +
    "#ss .ga-cap b{display:block;font-size:2.1rem;line-height:1.3;font-weight:700;letter-spacing:-.01em}#ss .ga-cap span{display:block;margin-top:.35rem;font-size:1.55rem;color:rgba(255,255,255,.86)}" +
    "#ss .ga-cap small{display:block;margin-top:.35rem;font-size:1.25rem;color:rgba(255,255,255,.62)}" +
    "html.saver .top,html.saver .shelf,html.saver .apps,html.saver .hint,html.saver .gclock,html.saver .date{opacity:0!important;transition:opacity 700ms ease-out}" +
    // ---- the idle screen ("New extras" only). Everything is a transition, so waking is the same movement backwards,
    // and it can turn round half way. Only transform and opacity move.
    "html.extras .scene .gclock{transform-origin:var(--clk-origin,50% 50%);transition:transform 1100ms cubic-bezier(.45,0,.15,1),opacity 900ms ease}" +
    "html.extras.theme-night .date{transition:opacity 600ms ease-in-out,transform 1100ms cubic-bezier(.45,0,.15,1)}" +
    "html.extras.calm .scene .gclock,html.extras.calm.theme-night .date{transform:translateY(6.875rem)}" +
    "html.extras.saver.saver-classic .scene .gclock{transform:var(--clk-saver,none)}" +
    "html.extras.saver .top,html.extras.saver .shelf,html.extras.saver .scene .gclock,html.extras.saver .date{transition:transform 1100ms cubic-bezier(.45,0,.15,1),opacity 800ms ease}" +
    "html.extras .qbtns .qbtn{transition:opacity 600ms ease,transform 700ms cubic-bezier(.4,0,.2,1),background-color 200ms ease}" +
    "html.extras.calm .qbtns .qbtn{opacity:0!important;transform:translateY(-1.125rem) scale(.85)!important}" +
    "html.extras.theme-night .apps{transform-origin:50% 100%;transition:transform 1000ms cubic-bezier(.45,0,.15,1),opacity 700ms ease}" +
    "html.extras.theme-night .apps .app,html.extras.theme-night .apps .hint{transition-property:transform,opacity;transition-duration:300ms,500ms}" +
    "html.extras.calm.theme-night .apps{transform:translateX(-50%) translateY(1.625rem) scale(.34,.08);opacity:0}" +
    "html.extras.calm.theme-night .apps .app,html.extras.calm.theme-night .apps .hint{opacity:0;transition-duration:300ms,350ms}" +
    // Smoothness on a weak TV: what moves gets its own layer, and the clocks shed their faint soft shadow only while
    // they are on the move (.glide), because re-blurring it every frame took the handover down to 13 frames a second.
    "html.extras.theme-night .apps,html.extras .date,html.extras .qbtns .qbtn,html.extras #calmbar,html.extras #ss{will-change:transform,opacity}" +
    "html.extras.glide .scene.on .gclock,html.extras.glide #ss.s-classic .ss-time{will-change:transform}" +
    "html.extras.glide .scene .gclock,html.extras.glide #ss.s-classic .ss-time{filter:none}" +
    "html.extras.glide .night .scene .gclock{filter:brightness(.72)}" +
    "html.extras #ss{display:block;visibility:hidden}html.extras #ss.show{visibility:visible}" +
    "#calmbar{position:fixed;left:50%;bottom:.75rem;z-index:12;width:20rem;height:.75rem;margin-left:-10rem;border-radius:.375rem;background:rgba(255,255,255,.82);" +
    "box-shadow:0 .25rem 1rem rgba(0,0,0,.35);pointer-events:none;opacity:0;transform:scaleX(2.6);transition:opacity 350ms ease,transform 900ms cubic-bezier(.45,0,.15,1)}" +
    "html.extras.calm #calmbar{opacity:1;transform:scaleX(1);transition:opacity 500ms ease 450ms,transform 1100ms cubic-bezier(.45,0,.15,1)}" +
    "html.extras.saver #calmbar{opacity:0;transform:scaleX(.4);transition:opacity 500ms ease,transform 900ms ease}" +
    "html.extras #ss.s-classic .ss-time{transition:transform 1100ms cubic-bezier(.45,0,.15,1)}" +
    "html.extras #ss.s-classic .ss-date{transition:opacity 800ms ease 300ms,transform 1100ms cubic-bezier(.45,0,.15,1);opacity:0;transform:translateY(-2.5rem)}" +
    "html.extras #ss.s-classic.in .ss-date{opacity:1;transform:none}";

  function $(id) { return document.getElementById(id); }
  function featOn() { return !window.TVOS_FEAT || TVOS_FEAT.on("screensaver"); }
  function minutes() {
    var m = H && H.get ? H.get("saver") : null;
    return m == null ? 10 : +m;
  }

  var styled = false;
  function styles_() {   // needed by the idle screen too, which comes before the saver is ever built
    if (styled) return;
    styled = true;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  }
  function build() {
    styles_();
    if (el) return;
    el = document.createElement("div"); el.id = "ss"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="ss-ga"><img class="ss-art" id="ss-a0" alt=""><img class="ss-art" id="ss-a1" alt=""><div class="ga-shade"></div>' +
      '<div class="ga-clock"><span id="ga-date"></span><b id="ga-time"></b></div><div class="ga-cap" id="ga-cap"><b id="ga-title"></b><span id="ga-by"></span><small id="ga-src"></small></div></div>' +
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

  // ---------------- artwork ----------------
  function caption(a, note) {
    var cap = $("ga-cap");
    clearTimeout(capT);
    $("ga-title").textContent = a ? a.title : note;
    $("ga-by").textContent = a ? [a.note || a.place, a.maker, a.date].filter(Boolean).join("  ·  ") : "";
    $("ga-src").textContent = a ? [a.source, a.license, "Hold OK to hide this picture"].join("  ·  ") : "";
    cap.classList.add("show");
    if (a) capT = setTimeout(function () { cap.classList.remove("show"); }, 11000);
  }
  function nextArt() {
    if (!on || style !== "gallery" || !art.length) return;
    if (artAt >= art.length) { artAt = 0; getArt(true); }   // once round: ask again, more may have arrived
    var a = art[artAt++ % art.length], run = artRun, side = 1 - artSide, img = $("ss-a" + side);
    clearTimeout(capT); $("ga-cap").classList.remove("show");
    img.onload = function () {
      if (!on || run !== artRun) return;
      artSide = side;
      // photos close to the screen's shape fill it; everything else (and every artwork) is shown whole
      var shape = img.naturalWidth / img.naturalHeight, photo = a.source === "Wikimedia Commons";
      img.style.objectFit = (photo ? shape > 1.45 && shape < 2.1 : shape > 1.7 && shape < 1.86) ? "cover" : "contain";
      img.classList.add("on"); $("ss-a" + (1 - side)).classList.remove("on");
      artNow = a;
      capT = setTimeout(function () { if (on && run === artRun) caption(a); }, 1300);
    };
    img.onerror = function () { if (on && run === artRun) { art.splice(art.indexOf(a), 1); nextArt(); } };
    img.src = H.base() + "/api/gallery/img/" + a.id + ".jpg";
  }
  function getArt(quietly) {
    var run = artRun;
    H.api("GET", "/api/gallery/play", null, 30000).then(function (j) {
      if (!on || run !== artRun) return;
      if (j.items && j.items.length) {
        var first = !art.length || !quietly;
        art = j.items;
        if (first) { artAt = 0; nextArt(); clearInterval(artT); artT = setInterval(nextArt, 45000); }
        // only a few ready so far: look again soon
        if (j.ready < Math.min(8, j.want)) retryT = setTimeout(function () { if (on && run === artRun) getArt(true); }, 20000);
      } else if (!quietly || !art.length) {
        caption(null, "Your computer is getting the pictures…");
        retryT = setTimeout(function () { if (on && run === artRun) getArt(false); }, 8000);
      }
    }, function () { if (on && run === artRun && !art.length) setStyle("classic"); });
  }
  function startArt() { art = []; artAt = 0; getArt(false); }
  function hideArt() {
    var a = artNow;
    if (!a) return;
    artNow = null;
    art = art.filter(function (x) { return x.id !== a.id; });
    artAt = Math.max(0, artAt - 1);
    H.api("POST", "/api/gallery/hide", { id: a.id }, 15000).then(function () {}, function () {});
    caption(null, "Hidden. It won't show again.");
    clearInterval(artT);
    var run = artRun;
    capT = setTimeout(function () {
      if (!on || run !== artRun) return;
      if (art.length) { nextArt(); artT = setInterval(nextArt, 45000); } else startArt();
    }, 1400);
  }

  function setStyle(next) {
    style = next; artRun++; clearInterval(artT); fill._sig = null;
    el.className = el.className.replace(/ ?s-\w+/g, "") + " s-" + style;
    $("an-dial").innerHTML = style === "analog" ? dial() : "";
    clearTimeout(capT); clearTimeout(retryT); $("ga-cap").classList.remove("show"); artNow = null;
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
  var DRIFT = [[0, 0], [-2.5, 1.5], [2.5, -1.5], [-1.5, -2]];   // in rem
  function moveClock() {   // a small random drift so the picture is never fixed in one place
    drift = (drift + 1) % 4;
    var pos = DRIFT[drift], move = "translate(" + pos[0] + "rem," + pos[1] + "rem)";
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
        H.api("GET", "/api/gallery/play?peek=1", null, 30000).then(function (j) {
          if (j.items && j.items.length) {
            thumbArt = j.items[0].id;
            Array.prototype.forEach.call(document.querySelectorAll("img[data-gallery]"), function (i) { i.src = H.base() + "/api/gallery/img/" + thumbArt + ".jpg"; });
          } else thumbAsked = false;
        }, function () { thumbAsked = false; });
      }
      return '<div style="position:absolute;inset:0;background:linear-gradient(160deg,#6d8aa8,#d8c9a8 60%,#5a6248)"></div><img data-gallery alt="" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover"' +
        (thumbArt ? ' src="' + H.base() + "/api/gallery/img/" + thumbArt + '.jpg"' : "") + ' onerror="this.removeAttribute(\'src\')">';
    }
    return '<div style="position:absolute;inset:0;background:var(--wall-img,linear-gradient(160deg,#3b3a8c,#d97aa0 60%,#f2a86a)) center/cover"></div>' +
      box(text(128, 104, "rgba(255,255,255,.62)", "Antonio,sans-serif", 300));
  }

  // ---------------- the idle screen ----------------
  function extras() { return !!(H && H.featOn && H.featOn("extras")); }
  var OVERLAYS = "#boot, #artm.on, #welcome.on, .settings.on, #pin.on, #ccx.on, #lts.on, #np.on, #msg.on, #msglist.on, #wpick.on, #airpods.on, .sheet.on, .ask.on, .sleep-menu.on, .sleep-menu.open";
  function homeFree() { return !!(H && H.homeIdle && H.homeIdle() && !document.querySelector(OVERLAYS)); }
  function setCalm(want) {
    if (want === calm) return;
    calm = want;
    if (want) { styles_(); void document.body.offsetWidth; }
    gliding();
    if (want && !$("calmbar")) { var bar = document.createElement("div"); bar.id = "calmbar"; document.body.appendChild(bar); void bar.offsetWidth; }
    root.classList.toggle("calm", want);
  }
  var glideT = null;
  function gliding() {   // marks the clocks as moving for as long as a glide takes
    if (!extras()) return;
    root.classList.add("glide");
    clearTimeout(glideT);
    glideT = setTimeout(function () { root.classList.remove("glide"); }, 1400);
  }
  function wake() { stop(); setCalm(false); last = Date.now(); }

  // Where the two clocks are, so the Classic saver can pick Home's clock up where it is and carry it on.
  function homeClock() {
    var g = document.querySelector(".scene.on .gclock"), rim = g && g.querySelector(".rim");
    if (!rim || !rim.firstChild) return null;
    var cs = getComputedStyle(g), m = cs.transform, moved = 0;
    if (m && m !== "none") moved = +(m.slice(m.indexOf("(") + 1, -1).split(",")[5]) || 0;
    var rg = document.createRange(); rg.selectNodeContents(rim);
    var t = rg.getBoundingClientRect(), box = g.getBoundingClientRect();
    if (!t.width) return null;
    var drop = CALM_DROP * window.innerHeight / 1080;
    return { x: t.left + t.width / 2, y: t.top + t.height / 2 - moved, ox: t.left + t.width / 2 - box.left, oy: t.top + t.height / 2 - box.top,
      size: parseFloat(cs.fontSize), moved: moved, drop: drop };
  }
  function saverClock() {   // the saver's digits as they come to rest
    var face = $("ss-time"), cells = face ? face.getElementsByTagName("i") : [];
    if (!cells.length) return null;
    face.style.transition = "none"; face.style.transform = "none";
    var a = cells[0].getBoundingClientRect(), b = cells[cells.length - 1].getBoundingClientRect(), box = face.getBoundingClientRect();
    return { x: (a.left + b.right) / 2, y: a.top + a.height / 2, ox: (a.left + b.right) / 2 - box.left, oy: a.top + a.height / 2 - box.top, size: parseFloat(getComputedStyle(face).fontSize) };
  }
  function pose(dx, dy, k) { return "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px) scale(" + k.toFixed(4) + ")"; }
  var link = null;   // the two clocks' places while the Classic saver is up
  function glideIn() {
    link = null;
    var face = $("ss-time"), inner = $("ss-in");
    drift = 0; inner.style.transition = "none"; inner.style.transform = "translateY(-52%)";
    $("ss-sb").style.transform = $("ss-an").style.transform = "";
    var h = homeClock(), s = h && saverClock();
    if (!h || !s) { inner.style.transition = ""; if (face) { face.style.transition = ""; face.style.transform = ""; } return; }
    root.style.setProperty("--clk-origin", h.ox.toFixed(1) + "px " + h.oy.toFixed(1) + "px");
    root.style.setProperty("--clk-saver", pose(s.x - h.x, s.y - h.y, s.size / h.size));
    face.style.transformOrigin = s.ox.toFixed(1) + "px " + s.oy.toFixed(1) + "px";
    face.style.transform = pose(h.x - s.x, h.y + h.moved - s.y, h.size / s.size);
    void face.offsetWidth;
    inner.style.transition = ""; face.style.transition = "";
    link = { h: h, s: s };
  }
  function glideAway() {
    if (!link) return;
    var rem = parseFloat(getComputedStyle(root).fontSize) || 16;   // the box may have drifted since the saver began
    $("ss-time").style.transform = pose(link.h.x - link.s.x - DRIFT[drift][0] * rem, link.h.y - link.s.y - DRIFT[drift][1] * rem, link.h.size / link.s.size);
  }

  function start(want) {
    if (on || !H || !featOn()) return;
    build();
    on = true;
    setStyle(typeof want === "string" ? OLD[want] || want : chosen());
    el.classList.add("show");
    gliding();
    if (extras() && style === "classic") { glideIn(); root.classList.add("saver-classic"); }
    root.classList.add("saver");
    void el.offsetWidth;
    el.classList.add("in");
    if (link) $("ss-time").style.transform = "none";
    tickT = setInterval(fill, 1000);
    driftT = setInterval(moveClock, 60000);
  }
  function stop() {
    if (!on) return;
    on = false;
    clearInterval(tickT); clearInterval(driftT); clearInterval(artT); clearTimeout(capT); clearTimeout(retryT); clearTimeout(holdT); holding = false; artRun++;
    gliding();
    glideAway();   // the saver's clock rides back with Home's
    root.classList.remove("saver");
    root.classList.remove("saver-classic");
    if (el) { el.classList.remove("in"); setTimeout(function () { if (!on && el) el.classList.remove("show"); }, 950); }
    last = Date.now();
  }

  // The press that wakes the screen does only that: all of it (held repeats and the release too) goes no further.
  function key(e) {
    var code = e.key || e.keyCode;
    if (eaten !== null && code === eaten && (e.type !== "keydown" || e.repeat)) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.type === "keyup") eaten = null;
      return;
    }
    // on the artwork saver OK waits for the release: a tap wakes, a hold hides this picture and stays
    if (holding) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.type === "keyup" && H.isOk(e)) { holding = false; if (holdT) { clearTimeout(holdT); holdT = null; wake(); } }
      return;
    }
    if (on && style === "gallery" && artNow && e.type === "keydown" && !e.repeat && H && H.isOk(e)) {
      e.preventDefault(); e.stopImmediatePropagation();
      holding = true; eaten = null;
      holdT = setTimeout(function () { holdT = null; hideArt(); }, 900);
      return;
    }
    if (on || calm) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.type === "keydown") { eaten = code; wake(); }
      return;
    }
    if (e.type === "keydown") eaten = null;
    last = Date.now();
  }
  ["keydown", "keyup", "keypress"].forEach(function (t) { window.addEventListener(t, key, true); });
  // a pointer (air mouse, phone as a mouse) wakes it too, and the waking click opens nothing
  ["pointerdown", "mousemove", "wheel", "touchstart", "click"].forEach(function (t) {
    window.addEventListener(t, function (e) {
      var asleep = on || calm;
      if (asleep) { wake(); if (t === "pointerdown" || t === "touchstart") calmEatClick = Date.now(); }
      else last = Date.now();
      if (t === "click" && (asleep || Date.now() - calmEatClick < 600)) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
  });

  function busy() {   // never start over Settings, a message, a sheet or the picker
    return !!document.querySelector(".settings.on, #artm.on, #wpick.on, .msg.on, #msg.on, .sheet.on, .ask.on");
  }
  function idleCheck() {
    if (on || document.hidden || !H) return;
    // something opened by itself (a message, the music screen): the idle screen makes way for it
    if (calm && !homeFree()) { setCalm(false); last = Date.now(); return; }
    var idle = Date.now() - last;
    if (!calm && extras() && idle >= CALM_AFTER && homeFree()) setCalm(true);
    var m = minutes();
    if (!m || !featOn() || busy()) return;
    if (idle >= m * 60000) start();
  }

  function wrapTv(n) {   // the TV's Home and Back (resume is left alone: bringing the launcher forward to start the saver also resumes the page) reach the page through window.tv, not as key presses
    var T = window.tv;
    if (!T || !T.back) { if (n < 50) setTimeout(function () { wrapTv(n + 1); }, 200); return; }
    ["back", "home"].forEach(function (k) {
      var o = T[k];
      if (typeof o !== "function") return;
      T[k] = function () { if (on || calm) { wake(); return; } last = Date.now(); return o.apply(this, arguments); };
    });
  }

  window.TVSS = { start: start, stop: stop, isOn: function () { return on; }, isCalm: function () { return calm; }, calm: function () { if (extras() && homeFree()) setCalm(true); }, wake: wake, styles: STYLES, chosen: chosen, thumb: thumb };

  function init() {
    if (!window.TVOS_HOME) { setTimeout(init, 200); return; }
    H = window.TVOS_HOME;
    wrapTv(0);
    try { window.TVOS && TVOS.keep && TVOS.keep("tvhome.saver_on", featOn() ? "1" : "0"); } catch (e) {}   // the native idle watcher reads this
    idleT = setInterval(idleCheck, 1000);
    document.addEventListener("visibilitychange", function () { if (document.hidden) wake(); else last = Date.now(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
