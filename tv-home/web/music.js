/* Now Playing: a small pill at the top of Home while the TV plays music, and a full music screen (cover, controls,
   lyrics from your own .lrc files). The song comes from the bridge (/api/nowplaying, Android's media session).
   Only with the "New extras" feature. Needs window.TVOS_HOME. Only transform and opacity move. */
(function () {
  "use strict";
  var H = null, now = null, at = 0, open = false, root = null, pill = null, pollT = null, tickT = null, bi = 1, busy = false, lyricAt = -2;
  var CSS =
    "#npill{position:fixed;left:50%;top:.9rem;z-index:30;display:flex;align-items:center;gap:.9rem;max-width:34rem;height:3.9rem;padding:0 1.25rem 0 .45rem;border-radius:2rem;background:#050506;color:#f5f5f7;box-shadow:0 .6rem 1.6rem rgba(0,0,0,.45);text-shadow:none;opacity:0;pointer-events:none;transform:translateX(-50%) translateY(-1rem) scale(.7);transition:transform 420ms var(--spring,cubic-bezier(.2,.9,.25,1.1)),opacity 200ms ease-out}" +
    "#npill.on{opacity:1;transform:translateX(-50%)}" +
    "html.saver #npill{opacity:0}" +
    "#npill .art{width:3rem;height:3rem;border-radius:50%;flex:none}" +
    "#npill .t{min-width:0;font-size:1.15rem;line-height:1.35}#npill .t b,#npill .t span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#npill .t span{opacity:.62}" +
    ".eq{display:flex;align-items:center;gap:.18rem;height:1.5rem;flex:none}.eq i{width:.24rem;height:100%;border-radius:.2rem;background:#6ee7a0;transform:scaleY(.25)}" +
    ".eq.go i{animation:np-eq 900ms ease-in-out infinite alternate}.eq.go i:nth-child(2){animation-delay:-600ms}.eq.go i:nth-child(3){animation-delay:-300ms}.eq.go i:nth-child(4){animation-delay:-750ms}" +
    "@keyframes np-eq{from{transform:scaleY(.2)}to{transform:scaleY(1)}}" +
    ".art{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;background:linear-gradient(140deg,#ff9a6c,#d94a7a 55%,#5a2f8c)}" +
    ".art img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover}.art em{font-style:normal;color:rgba(255,255,255,.9)}" +
    "#np{position:fixed;inset:0;z-index:67;background:linear-gradient(120deg,#3a2150,#6e3354 45%,#241636);color:#fff;text-shadow:none;visibility:hidden;opacity:0;pointer-events:none;transform:scale(1.03);transition:opacity 220ms ease-out,transform 220ms ease-out,visibility 0s linear 220ms}" +
    "#np.on{visibility:visible;opacity:1;pointer-events:auto;transform:none;transition:opacity 320ms ease-out,transform 420ms var(--spring,ease-out),visibility 0s}" +
    "#np .bg{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover}" +   // the cover, blurred by the computer
    "#np .cv{position:absolute;left:11.9rem;top:5.6rem;width:37.5rem;height:37.5rem;border-radius:1.75rem;box-shadow:0 3.1rem 6.25rem rgba(0,0,0,.5);font-size:13rem}" +
    "#np .meta{position:absolute;left:11.9rem;top:44.75rem;width:37.5rem}" +
    "#np h2{margin:0;font-size:2.6rem;line-height:1.25;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#np .by{margin-top:.15rem;font-size:1.85rem;color:rgba(255,255,255,.66);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#np .prog{height:.55rem;margin-top:1.5rem;border-radius:.3rem;background:rgba(255,255,255,.24);overflow:hidden}" +
    "#np .prog i{display:block;height:100%;background:#fff;transform-origin:0 50%;transform:scaleX(0)}" +
    "#np .times{display:flex;justify-content:space-between;height:1.9rem;margin-top:.6rem;font-size:1.35rem;font-weight:600;color:rgba(255,255,255,.62);font-variant-numeric:tabular-nums}" +
    "#np .btns{position:absolute;left:11.9rem;top:56.6rem;width:37.5rem;display:flex;justify-content:center;align-items:center;gap:4.4rem}" +
    "#np .b{width:6.6rem;height:6.6rem;border-radius:50%;display:flex;align-items:center;justify-content:center;transition:transform 220ms var(--spring,ease-out),background-color 140ms}" +
    "#np .b:nth-child(2){background:rgba(255,255,255,.16)}" +
    "#np .b svg{width:3.4rem;height:3.4rem;fill:currentColor}" +
    "#np .b.focus{background:#fff;color:#17121a;transform:scale(1.1);box-shadow:0 1.4rem 2.75rem rgba(0,0,0,.4)}" +
    "#np .rgt{position:absolute;left:63rem;right:6.25rem;top:5.6rem;bottom:5.6rem;overflow:hidden}" +
    "#np .lyr{position:absolute;left:0;right:0;top:34%;transition:transform 500ms var(--out,ease-out)}" +
    "#np .lyr p{margin:0;padding:1rem 0;font-size:3.35rem;font-weight:800;line-height:1.2;letter-spacing:-.02em;opacity:.28;transition:opacity 300ms}" +
    "#np .lyr p.cur{opacity:1}#np .lyr p.near{opacity:.45}" +
    "#np .note{position:absolute;left:0;right:0;top:36%;font-size:1.75rem;line-height:1.6;color:rgba(255,255,255,.6)}#np .note b{display:block;margin-bottom:.75rem;font-size:3rem;color:#fff}" +
    "#np .help{position:absolute;right:6.25rem;bottom:2.5rem;font-size:1.2rem;opacity:.4}";
  var IC = {
    note: '<svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M6 5h2.4v14H6zM20 5v14L9.5 12z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M15.6 5H18v14h-2.4zM4 5l10.5 7L4 19z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15L19.5 12z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z"/></svg>'
  };
  var CMDS = ["previous", "play_pause", "next"];

  function $(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function on() { return !!H && H.online() && H.featOn("extras"); }
  function key_(n) { return n ? n.title + "|" + n.artist : ""; }
  function position() {
    if (!now) return 0;
    var p = now.position + (now.playing ? (Date.now() - at) / 1000 : 0);
    return now.duration ? Math.min(p, now.duration) : p;
  }
  function clock(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60); }
  function artHtml() {
    return '<em>♪</em>' + (now && now.cover ? '<img alt="" src="' + H.base() + "/api/cover/" + esc(now.cover) + '.jpg" onerror="this.remove()">' : "");
  }

  function build() {
    if (root) return;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    pill = document.createElement("div"); pill.id = "npill"; pill.setAttribute("aria-live", "polite");
    pill.innerHTML = '<div class="art"></div><div class="t"><b></b><span></span></div><div class="eq"><i></i><i></i><i></i><i></i></div>';
    root = document.createElement("div"); root.id = "np"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Now playing");
    root.innerHTML = '<div id="np-bg"></div><div class="art cv" id="np-art"></div><div class="meta"><h2 id="np-title"></h2><div class="by" id="np-by"></div>' +
      '<div class="prog"><i id="np-bar"></i></div><div class="times"><span id="np-at"></span><span id="np-len"></span></div></div><div class="btns" id="np-btns"></div>' +
      '<div class="rgt" id="np-right"></div><div class="help">Left and right to choose. OK to use. Back to close.</div>';
    document.body.appendChild(pill); document.body.appendChild(root);
  }
  function paintPill() {
    var show = !!now && now.playing && !open;
    pill.classList.toggle("on", show);
    pill.querySelector(".eq").classList.toggle("go", show);
    if (!now) return;
    if (pill._k !== key_(now) + now.cover) {
      pill._k = key_(now) + now.cover;
      pill.querySelector(".art").innerHTML = artHtml();
      pill.querySelector("b").textContent = now.title;
      pill.querySelector("span").textContent = now.artist || now.app;
    }
  }
  function paintButtons() {
    if (!open) return;
    var icons = [IC.prev, now && now.playing ? IC.pause : IC.play, IC.next];
    $("np-btns").innerHTML = icons.map(function (s, i) { return '<div class="b' + (i === bi ? " focus" : "") + '">' + s + "</div>"; }).join("");
  }
  function paintSong() {
    if (!open) return;
    var k = now ? key_(now) + now.cover : "-";
    if (root._k !== k) {
      root._k = k; lyricAt = -2;
      $("np-art").innerHTML = artHtml();
      $("np-bg").innerHTML = now && now.cover ? '<img class="bg" alt="" src="' + H.base() + "/api/cover-blur/" + esc(now.cover) + '.jpg" onerror="this.remove()">' : "";
      $("np-title").textContent = now ? now.title : "Nothing is playing";
      $("np-by").textContent = now ? [now.artist, now.app].filter(Boolean).join("  ·  ") : "Start music in Spotify or another music app.";
      var right = $("np-right"), lines = (now && now.lyrics) || [];
      if (lines.length) right.innerHTML = '<div class="lyr" id="np-lyr">' + lines.map(function (l) { return "<p>" + (esc(l.text) || "♪") + "</p>"; }).join("") + "</div>";
      else right.innerHTML = now ? '<div class="note"><b>No lyrics for this song</b>To see them here, put a file named<br>“' + esc((now.artist ? now.artist + " - " : "") + now.title) +
        '.lrc”<br>in the bridge/data/lyrics folder on the computer.</div>' : "";
    }
    paintButtons();
    tick();
  }
  function tick() {
    if (!open) return;
    var p = position();
    $("np-at").textContent = now ? clock(p) : "";
    $("np-len").textContent = now && now.duration ? "-" + clock(now.duration - p) : "";
    $("np-bar").style.transform = "scaleX(" + (now && now.duration ? p / now.duration : 0) + ")";
    var lyr = $("np-lyr");
    if (!lyr || !now) return;
    var cur = -1;
    for (var i = 0; i < now.lyrics.length; i++) if (now.lyrics[i].t <= p + 0.3) cur = i;
    if (cur === lyricAt) return;
    lyricAt = cur;
    for (var j = 0; j < lyr.children.length; j++) lyr.children[j].className = j === cur ? "cur" : Math.abs(j - cur) === 1 ? "near" : "";
    var line = lyr.children[Math.max(0, cur)];
    lyr.style.transform = "translateY(" + -(line.offsetTop) + "px)";
  }

  function poll() {
    clearTimeout(pollT);
    if (!on() || document.hidden) { if (!on() && now) { now = null; changed(false); } pollT = setTimeout(poll, 8000); return; }
    if (busy) return;
    busy = true;
    H.api("GET", "/api/nowplaying", null, 15000).then(function (j) {
      var was = !!now;
      now = j.now; at = Date.now();
      changed(was);
    }, function () {}).then(function () { busy = false; clearTimeout(pollT); pollT = setTimeout(poll, open ? 3000 : 6000); });
  }
  function changed(was) {
    build(); paintPill(); paintSong();
    if (was !== !!now && H.renderQuick) H.renderQuick();   // the music button comes and goes with the music
  }
  function openScreen() {
    if (!H || open) return;
    build();
    open = true; bi = 1; root._k = null;
    root.classList.add("on");
    paintPill(); paintSong();
    tickT = setInterval(tick, 500);
    poll();
  }
  function close() {
    open = false;
    clearInterval(tickT);
    root.classList.remove("on");
    paintPill();
  }
  function press() {
    if (!now) return;
    var cmd = CMDS[bi];
    if (cmd === "play_pause") { now.position = position(); at = Date.now(); now.playing = !now.playing; paintButtons(); }
    H.api("POST", "/api/key", { key: cmd }).catch(function () {});
    clearTimeout(pollT); pollT = setTimeout(poll, 2300);
  }
  function covered() { return !!document.querySelector(".msg-ov.on") || !!(window.TVSS && window.TVSS.isOn()); }
  function key(e) {
    if (!open || covered()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type !== "keydown") return;
    var a = H.arrowOf(e);
    if (a) { bi = Math.max(0, Math.min(2, bi + a[0])); paintButtons(); return; }
    if (H.isBack(e)) { close(); return; }
    if (H.isOk(e) && !e.repeat) press();
  }
  ["keydown", "keyup", "keypress"].forEach(function (t) { window.addEventListener(t, key, true); });

  window.TVOS_MUSIC = { open: openScreen, icon: IC.note, now: function () { return now; }, isOpen: function () { return open; } };

  function wrapTv(n) {
    var T = window.tv;
    if (!T || !T.back) { if (n < 50) setTimeout(function () { wrapTv(n + 1); }, 200); return; }
    var ob = T.back;
    T.back = function () { if (open && !covered()) { close(); return; } return ob.apply(this, arguments); };
  }
  function start() {
    if (!window.TVOS_HOME) { setTimeout(start, 200); return; }
    H = window.TVOS_HOME;
    wrapTv(0);
    document.addEventListener("visibilitychange", function () { if (document.hidden) { if (open) close(); } else poll(); });
    pollT = setTimeout(poll, 2500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
