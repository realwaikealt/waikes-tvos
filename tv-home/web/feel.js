/* Two small extras (the "New extras" feature): our own quiet click sounds, made here with WebAudio (no sound files),
   and the welcome screen. Loaded before the other screens so it hears every key. Needs window.TVOS_HOME. */
(function () {
  "use strict";
  var H = null, ctx = null, lastTick = 0;

  // ---------------- click sounds ----------------
  function soundsOn() { return !!H && H.featOn("extras") && String(H.get("sounds")) !== "0"; }
  function tone(freq, start, len, peak) {
    var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + start;
    o.type = "sine"; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + len + 0.02);
  }
  function play(kind) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!ctx) ctx = new AC();
      if (ctx.state === "suspended") ctx.resume();
      if (kind === "move") tone(1250, 0, 0.035, 0.03);
      else if (kind === "ok") { tone(880, 0, 0.05, 0.045); tone(1320, 0.045, 0.07, 0.04); }
      else { tone(660, 0, 0.05, 0.04); tone(440, 0.04, 0.07, 0.035); }
    } catch (e) {}
  }
  function soundKey(e) {
    if (e.type !== "keydown" || !soundsOn() || (window.TVSS && window.TVSS.isOn())) return;
    if (H.arrowOf(e)) { var t = Date.now(); if (t - lastTick > 70) { lastTick = t; play("move"); } }
    else if (H.isBack(e)) play("back");
    else if (H.isOk(e) && !e.repeat) play("ok");
  }
  window.addEventListener("keydown", soundKey, true);

  // ---------------- welcome ----------------
  var open = false, root = null, page = 0, pick = 0, saver = 0, greet = 0, greetT = null, hintT = null, awayT = null;
  var AWAY = 180000;   // left alone it steps aside, so the screensaver can run; it comes back the next time the home loads
  // our own handwriting, one unbroken line each, drawn as if being written
  var HEAD = "M 70 292 C 130 262 196 170 206 106 C 213 60 180 52 164 98 C 144 158 128 246 114 322 C 128 258 166 208 200 208 C 236 208 224 252 214 286 C 204 322 226 332 256 312 ";
  var WORDS = [
    HEAD + "C 296 288 356 270 354 232 C 352 198 304 202 284 242 C 264 288 288 324 328 322 C 364 320 392 296 418 262 C 462 206 500 138 496 96 C 493 56 460 62 444 112 C 425 172 408 256 418 298 C 428 332 464 322 496 288 C 540 238 592 138 588 96 C 585 56 552 62 536 112 C 517 172 500 256 510 298 C 520 332 558 322 588 288 C 606 244 636 212 668 212 C 706 212 714 250 700 282 C 684 320 642 334 618 312 C 596 290 604 244 634 224 C 646 215 660 212 668 212 C 668 238 698 250 736 238 C 750 233 764 224 774 216",
    HEAD + "C 280 296 292 262 318 236 C 332 220 348 212 362 212 C 400 212 408 250 394 282 C 378 320 336 334 312 312 C 290 290 298 244 328 224 C 340 215 354 212 362 212 C 362 238 392 250 424 236 C 462 212 524 142 524 96 C 521 56 488 62 472 112 C 453 172 436 256 446 298 C 456 332 492 322 524 288 C 548 262 566 224 612 212 C 646 204 664 216 668 232 C 654 204 598 208 574 252 C 550 298 570 326 598 322 C 634 316 658 266 672 214 C 662 256 650 296 662 314 C 674 332 708 316 736 284"
  ];
  var CSS =
    "#welcome{position:fixed;inset:0;z-index:69;background:#000;color:#fff;text-align:center;text-shadow:none;visibility:hidden;opacity:0;pointer-events:none;transition:opacity 260ms ease-out,visibility 0s linear 260ms}" +
    "#welcome.on{visibility:visible;opacity:1;pointer-events:auto;transition:opacity 420ms ease-out,visibility 0s}" +
    "#welcome.setup{background:#0b0b0d}" +
    "#welcome .hw{position:absolute;left:25.6rem;top:17.8rem;width:68.75rem;height:27.5rem;transition:opacity 600ms ease-out}" +
    "#welcome .hw.out{opacity:0}" +
    "#welcome .hw path{fill:none;stroke:#fff;stroke-width:23;stroke-linecap:round;stroke-linejoin:round}" +
    "#welcome .go{position:absolute;left:0;right:0;bottom:7.5rem;font-size:1.9rem;font-weight:500;color:rgba(255,255,255,.55);opacity:0;transition:opacity 900ms ease-out}" +
    "#welcome .go.in{opacity:1}" +
    "#welcome h2{position:absolute;left:0;right:0;top:9.4rem;margin:0;font-size:4.1rem;line-height:1.2;font-weight:700;letter-spacing:-.03em}" +
    "#welcome .sub{position:absolute;left:0;right:0;top:15.5rem;font-size:1.8rem;color:rgba(255,255,255,.58)}" +
    "#welcome .cards{position:absolute;left:0;right:0;top:26.25rem;display:flex;justify-content:center;gap:3.75rem}" +
    "#welcome .card{width:21.25rem;transition:transform 260ms var(--spring,ease-out)}" +
    "#welcome .card .pic{position:relative;height:12.5rem;border-radius:1.6rem;overflow:hidden;background:#000;box-shadow:inset 0 0 0 .0625rem rgba(255,255,255,.18)}" +
    "#welcome .card .pic::after{content:'';position:absolute;inset:0;border-radius:1.6rem;box-shadow:inset 0 0 0 .0625rem rgba(255,255,255,.18)}" +
    "#welcome .card span{display:block;margin-top:1.9rem;font-size:1.75rem;font-weight:500;color:rgba(255,255,255,.62)}" +
    "#welcome .card.sel span{color:#fff;font-weight:650}#welcome .card.sel .pic::after{box-shadow:inset 0 0 0 .2rem rgba(255,255,255,.55)}" +
    "#welcome .card.focus{transform:scale(1.1)}#welcome .card.focus .pic{box-shadow:0 0 0 .3rem #fff,0 1.9rem 3.75rem rgba(0,0,0,.6)}#welcome .card.focus .pic::after{box-shadow:none}" +
    "#welcome .rows{position:absolute;left:50%;top:26rem;width:44rem;margin-left:-22rem}" +
    "#welcome .row{height:5.4rem;margin-bottom:1rem;border-radius:1.5rem;background:rgba(255,255,255,.11);display:flex;align-items:center;justify-content:center;font-size:1.9rem;font-weight:500;transition:transform 220ms var(--spring,ease-out)}" +
    "#welcome .row.focus{background:#fff;color:#111;font-weight:650;transform:scale(1.045)}" +
    "#welcome .btn{position:absolute;left:50%;top:51.9rem;width:21.25rem;margin-left:-10.6rem;height:5.25rem;border-radius:2.7rem;background:rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;font-size:1.95rem;font-weight:650;transition:transform 220ms var(--spring,ease-out)}" +
    "#welcome .btn.focus{background:#fff;color:#111;transform:scale(1.06)}" +
    "#welcome .tips{position:absolute;left:50%;top:22rem;width:56rem;margin-left:-28rem;text-align:left}" +
    "#welcome .tips div{padding:1.1rem 0;border-bottom:.0625rem solid rgba(255,255,255,.14);font-size:1.75rem}" +
    "#welcome .tips b{display:block;font-weight:650}#welcome .tips span{color:rgba(255,255,255,.58);font-size:1.5rem}";

  function styles() { return (window.TVSS && TVSS.styles) || []; }
  function count() { return page === 0 ? 1 : page === 1 ? styles().length + 1 : page === 2 ? 2 : 1; }
  function write() {   // draw the next word, as handwriting
    var box = root.querySelector(".hw"), path = box && box.querySelector("path");
    if (!path) return;
    box.classList.add("out");
    greetT = setTimeout(function () {
      if (!open || page !== 0) return;
      path.style.transition = "none";
      path.setAttribute("d", WORDS[greet % WORDS.length]);
      var len = Math.ceil(path.getTotalLength()) + 2;
      path.style.strokeDasharray = len + " " + len;
      path.style.strokeDashoffset = len;
      box.classList.remove("out");
      void path.getBoundingClientRect();
      path.style.transition = "stroke-dashoffset 2800ms cubic-bezier(.45,.05,.4,1)";
      path.style.strokeDashoffset = 0;
      greet++;
      greetT = setTimeout(write, 5200);
    }, greet ? 650 : 250);
  }
  function paint() {
    var h = "";
    root.classList.toggle("setup", page > 0);
    if (page === 0) {
      h = '<svg class="hw out" viewBox="0 0 880 400"><path d=""></path></svg><div class="go">Press OK to get started</div>';
    } else if (page === 1) {
      h = '<h2>Choose a Screen Saver</h2><div class="sub">You can change this later in Settings.</div><div class="cards">' +
        styles().map(function (x, i) {
          return '<div class="card' + (i === pick ? " focus" : "") + (i === saver ? " sel" : "") + '"><div class="pic">' + TVSS.thumb(x[0]) + "</div><span>" + x[1] + "</span></div>";
        }).join("") + '</div><div class="btn' + (pick === styles().length ? " focus" : "") + '">Continue</div>';
    } else if (page === 2) {
      h = '<h2>Click Sounds</h2><div class="sub">Quiet sounds as you move around.</div><div class="rows">' +
        ["On", "Off"].map(function (t, i) { return '<div class="row' + (i === pick ? " focus" : "") + '">' + t + "</div>"; }).join("") + "</div>";
    } else {
      h = '<h2>You\u2019re All Set</h2><div class="tips">' +
        [["Control Center", "The two-sliders button at the top. Choose Edit to arrange its tiles."], ["Now Playing", "A music button appears while music plays."],
          ["Show this again", "Settings, then Screen Saver, then Show Welcome."]].map(function (t) { return "<div><b>" + t[0] + "</b><span>" + t[1] + "</span></div>"; }).join("") +
        '</div><div class="btn focus">Done</div>';
    }
    root.innerHTML = h;
  }
  function repaintPick() {   // move the focus without redrawing the pictures
    var list = root.querySelectorAll(page === 1 ? ".card" : ".row");
    for (var i = 0; i < list.length; i++) {
      list[i].classList.toggle("focus", i === pick);
      if (page === 1) list[i].classList.toggle("sel", i === saver);
    }
    var btn = root.querySelector(".btn");
    if (btn && page === 1) btn.classList.toggle("focus", pick === styles().length);
  }
  function turn(to) {
    page = to; pick = 0;
    clearTimeout(greetT); clearTimeout(hintT);
    if (page === 1) {
      var cur = TVSS.chosen();
      styles().forEach(function (c, i) { if (c[0] === cur) pick = saver = i; });
    }
    if (page === 2) pick = String(H.get("sounds")) === "0" ? 1 : 0;
    paint();
    if (page === 0) {
      greet = 0;
      write();
      hintT = setTimeout(function () { var g = root.querySelector(".go"); if (g) g.classList.add("in"); }, 3200);
    }
  }
  function openWelcome() {
    if (!H || open) return;
    if (!root) {
      var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
      root = document.createElement("div"); root.id = "welcome"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Welcome");
      document.body.appendChild(root);
    }
    open = true;
    wait();
    turn(0);
    root.classList.add("on");
  }
  function hide() {
    open = false;
    clearTimeout(greetT); clearTimeout(hintT); clearTimeout(awayT);
    root.classList.remove("on");
  }
  function wait() { clearTimeout(awayT); awayT = setTimeout(hide, AWAY); }
  function close() {
    hide();
    H.set("welcomed", 1);
  }
  function back() { if (page) turn(page - 1); else close(); }
  function press() {
    if (page === 1) { if (pick < styles().length) saver = pick; H.set("saverStyle", styles()[saver][0]); }
    if (page === 2) { H.set("sounds", pick ? 0 : 1); if (!pick) play("ok"); }
    if (page === 3) close(); else turn(page + 1);
  }
  function move(dx, dy) {
    if (page === 1) {
      var n = styles().length;
      if (pick < n) { if (dx) pick = Math.max(0, Math.min(n - 1, pick + dx)); if (pick < n) saver = pick; if (dy > 0) pick = n; }
      else if (dy < 0) pick = saver;
    } else if (page === 2) pick = Math.max(0, Math.min(1, pick + (dy || dx)));
    repaintPick();
  }
  function covered() { return !!document.querySelector(".msg-ov.on"); }
  function key(e) {
    if (!open || covered()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type !== "keydown") return;
    wait();
    var a = H.arrowOf(e);
    if (a) { move(a[0], a[1]); return; }
    if (H.isBack(e)) { back(); return; }
    if (H.isOk(e) && !e.repeat) press();
  }
  ["keydown", "keyup", "keypress"].forEach(function (t) { window.addEventListener(t, key, true); });

  window.TVOS_WELCOME = { open: openWelcome, isOpen: function () { return open; } };

  function wrapTv(n) {
    var T = window.tv;
    if (!T || !T.back) { if (n < 50) setTimeout(function () { wrapTv(n + 1); }, 200); return; }
    var ob = T.back;
    T.back = function () { if (open) { back(); return; } return ob.apply(this, arguments); };
  }
  function first() {   // once, the first time the extras are on, and never over something else
    if (!H.featOn("extras") || H.get("welcomed")) return;
    if (document.hidden || !H.online() || document.getElementById("boot") || document.querySelector(".settings.on,#wpick.on,.msg-ov.on,#ccx.on,#lts.on,#np.on") || (window.TVSS && TVSS.isOn())) { setTimeout(first, 5000); return; }
    openWelcome();
  }
  function start() {
    if (!window.TVOS_HOME) { setTimeout(start, 200); return; }
    H = window.TVOS_HOME;
    wrapTv(0);
    setTimeout(first, 5000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
