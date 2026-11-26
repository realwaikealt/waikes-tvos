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
  var open = false, root = null, page = 0, pick = 0, greet = 0, greetT = null, awayT = null;
  var AWAY = 180000;   // left alone it steps aside, so the screensaver can run; it comes back the next time the home loads
  var HELLO = ["Hello", "Hola", "Bonjour", "Ciao", "Hallo", "Olá"];
  var CSS =
    "#welcome{position:fixed;inset:0;z-index:69;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#120d13;color:#f5f5f7;text-align:center;text-shadow:none;visibility:hidden;opacity:0;pointer-events:none;transition:opacity 260ms ease-out,visibility 0s linear 260ms}" +
    "#welcome.on{visibility:visible;opacity:1;pointer-events:auto;transition:opacity 420ms ease-out,visibility 0s}" +
    "#welcome .hello{font-size:12rem;line-height:1.15;font-weight:200;letter-spacing:-.03em;transition:opacity 420ms ease-out,transform 420ms ease-out}" +
    "#welcome .hello.out{opacity:0;transform:translateY(-1.5rem)}" +
    "#welcome h2{margin:0 0 .75rem;font-size:3.4rem;font-weight:700;letter-spacing:-.02em}" +
    "#welcome p{margin:0;max-width:52rem;font-size:1.75rem;line-height:1.5;opacity:.7}" +
    "#welcome .opts{display:flex;flex-wrap:wrap;justify-content:center;gap:1.1rem;max-width:76rem;margin-top:2.75rem}" +
    "#welcome .o{padding:1.1rem 2.1rem;border-radius:999px;background:rgba(255,255,255,.1);font-size:1.6rem;font-weight:600;transition:transform 220ms var(--spring,ease-out),background 140ms}" +
    "#welcome .o.focus{background:#fff;color:#17121a;transform:scale(1.08)}" +
    "#welcome .tips{margin-top:2.25rem;text-align:left}#welcome .tips div{padding:.45rem 0;font-size:1.65rem}" +
    "#welcome .hint{position:absolute;left:0;right:0;bottom:3rem;font-size:1.2rem;opacity:.45}";

  function choices() {
    if (page === 1) return ((window.TVSS && TVSS.styles) || []).map(function (s) { return [s[0], s[1]]; });
    if (page === 2) return [[1, "Sounds on"], [0, "Sounds off"]];
    return [["next", page === 0 ? "Get started" : "Done"]];
  }
  function paint() {
    var h = "";
    if (page === 0) h = '<div class="hello" id="wl-hello">' + HELLO[greet % HELLO.length] + "</div>";
    else if (page === 1) h = "<h2>Pick a screensaver</h2><p>It shows when the TV is left alone. You can change it later in Settings.</p>";
    else if (page === 2) h = "<h2>Click sounds</h2><p>Quiet sounds as you move around the home screen.</p>";
    else h = '<h2>You’re set</h2><div class="tips"><div>• The two-sliders button opens Control Center.</div><div>• Control Center has an Edit button for its tiles.</div>' +
      "<div>• A music button appears at the top while music plays.</div><div>• Settings &gt; Show welcome brings this back.</div></div>";
    h += '<div class="opts">' + choices().map(function (c, i) { return '<div class="o' + (i === pick ? " focus" : "") + '">' + c[1] + "</div>"; }).join("") + "</div>";
    h += '<div class="hint">' + (page ? "Arrows to choose. OK to continue. Back to go back." : "OK to start. Back to skip.") + "</div>";
    root.innerHTML = h;
  }
  function turn(to) {
    page = to; pick = 0;
    if (page === 1) { var cur = H.get("saverStyle") || "classic"; choices().forEach(function (c, i) { if (c[0] === cur) pick = i; }); }
    if (page === 2) pick = String(H.get("sounds")) === "0" ? 1 : 0;
    clearInterval(greetT);
    if (page === 0) greetT = setInterval(function () {
      var el = document.getElementById("wl-hello");
      if (!el) return;
      el.classList.add("out");
      setTimeout(function () { if (!open || page !== 0) return; greet++; el.textContent = HELLO[greet % HELLO.length]; el.classList.remove("out"); }, 430);
    }, 2200);
    paint();
  }
  function openWelcome() {
    if (!H || open) return;
    if (!root) {
      var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
      root = document.createElement("div"); root.id = "welcome"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Welcome");
      document.body.appendChild(root);
    }
    open = true; greet = 0;
    wait();
    turn(0);
    root.classList.add("on");
  }
  function hide() {
    open = false;
    clearInterval(greetT); clearTimeout(awayT);
    root.classList.remove("on");
  }
  function wait() { clearTimeout(awayT); awayT = setTimeout(hide, AWAY); }
  function close() {
    hide();
    H.set("welcomed", 1);
  }
  function back() { if (page) turn(page - 1); else close(); }
  function press() {
    var c = choices()[pick];
    if (page === 1) H.set("saverStyle", c[0]);
    if (page === 2) { H.set("sounds", c[0]); if (c[0]) play("ok"); }
    if (page === 3) close(); else turn(page + 1);
  }
  function covered() { return !!document.querySelector(".msg-ov.on"); }
  function key(e) {
    if (!open || covered()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type !== "keydown") return;
    wait();
    var a = H.arrowOf(e);
    if (a) { pick = Math.max(0, Math.min(choices().length - 1, pick + (a[0] || a[1]))); paint(); return; }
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
