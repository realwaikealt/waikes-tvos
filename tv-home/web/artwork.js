/* Artwork: the full screen page where the pictures for the artwork screen saver are chosen ("New extras").
   Rows like Apple TV: Around the World, then a row per country, each with Everything, Ancient, Paintings & Prints and
   so on. Pick as many as you like; they shuffle together. "All Countries" opens every country by name. The computer
   finds and fetches the pictures (bridge/gallery.py) and this page fills in as they arrive, without losing your place.
   Only transform and opacity move. window.TVOS_ART {open, close, isOpen}. Needs window.TVOS_HOME. */
(function () {
  "use strict";
  var H = null, root = null, open = false, data = null, rows = [], ri = 1, ci = 0, rowId = "", cardId = "", cols = {};
  var picks = [], saving = null, unsaved = false, pollT = null, askedAt = 0, grid = false, gi = 0, jumpTo = "", flashT = null, flashText = "", openedAt = 0, reach = 3;
  var COLS = 6, ROW_H = 16.9, PILL_H = 7.4, CARD_W = 21.6, VIEW_W = 120, LEFT = 6;   // rem (the screen is 120 by 67.5)
  var EASE = "cubic-bezier(.32,.72,.18,1)";
  var CSS =
    "#artm{position:fixed;inset:0;z-index:68;overflow:hidden;color:#fff;background:linear-gradient(180deg,#15131c,#08070b 70%);opacity:0;visibility:hidden;transform:translate3d(0,3rem,0);will-change:transform,opacity;" +
    "transition:opacity 380ms ease,transform 500ms " + EASE + ",visibility 0s linear 500ms;text-shadow:none}" +
    "#artm.on{opacity:1;visibility:visible;transform:translate3d(0,0,0);transition:opacity 380ms ease,transform 500ms " + EASE + "}" +
    "#artm h1{position:absolute;left:6rem;top:3.4rem;margin:0;font-size:4.4rem;line-height:1.1;font-weight:700;letter-spacing:-.03em}" +
    "#artm .sub{position:absolute;left:6rem;top:8.9rem;font-size:1.75rem;color:rgba(255,255,255,.62)}" +
    "#artm .about{position:absolute;right:6rem;top:5.2rem;max-width:50rem;text-align:right;font-size:1.65rem;line-height:1.5;color:rgba(255,255,255,.62)}" +
    "#artm .vp{position:absolute;left:0;right:0;top:12.4rem;bottom:0;overflow:hidden}" +
    "#artm .col{position:absolute;left:0;top:0;width:100%;will-change:transform;transition:transform 480ms " + EASE + "}" +
    "#artm .row{position:absolute;left:0;top:0;width:100%;height:16.9rem;transition:transform 480ms " + EASE + ",opacity 350ms ease}" +
    "#artm .row.pills{height:7.4rem}#artm .row.gone{opacity:0}" +
    "#artm .row h2{position:absolute;left:6rem;top:.2rem;margin:0;font-size:2.15rem;line-height:3rem;font-weight:700;opacity:.5;transition:opacity 300ms ease}" +
    "#artm .row h2 small{margin-left:1.1rem;font-size:1.5rem;font-weight:500;opacity:.65}" +
    "#artm .row.cur h2{opacity:1}" +
    "#artm .track{position:absolute;left:6rem;top:4rem;display:flex;gap:1.6rem;will-change:transform;transition:transform 480ms " + EASE + "}" +
    "#artm .row.pills .track{top:1.1rem}" +
    "#artm .card{position:relative;flex:none;width:20rem;height:11.25rem;border-radius:1.25rem;background:#211f29;transition:transform 300ms var(--spring,cubic-bezier(.2,.9,.25,1.15)),opacity 300ms ease}" +
    "#artm .card .pic{position:absolute;inset:0;border-radius:inherit;overflow:hidden}" +
    "#artm .card img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity 500ms ease}#artm .card img.in{opacity:1}" +
    "#artm .card .pic:after{content:'';position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,0) 40%,rgba(0,0,0,.78))}" +
    "#artm .card b{position:absolute;left:1.25rem;right:1.25rem;bottom:.95rem;z-index:1;font-size:1.75rem;line-height:1.25;font-weight:700;text-shadow:0 .1rem .6rem rgba(0,0,0,.7)}" +
    "#artm .card:after{content:'';position:absolute;inset:-.4rem;border:.28rem solid #fff;border-radius:1.6rem;opacity:0;transition:opacity 200ms ease}" +
    "#artm .card.focus{transform:scale(1.1);z-index:2}#artm .card.focus:after{opacity:1}" +
    "#artm .card .ck{position:absolute;right:.8rem;top:.8rem;z-index:1;width:3rem;height:3rem;border-radius:50%;background:#fff;opacity:0;transform:scale(.4);transition:opacity 220ms ease,transform 320ms var(--spring,cubic-bezier(.2,.9,.25,1.4))}" +
    "#artm .card .ck:after{content:'';position:absolute;left:1.12rem;top:.62rem;width:.6rem;height:1.3rem;border:solid #0a0a0f;border-width:0 .32rem .32rem 0;transform:rotate(43deg)}" +
    "#artm .card.picked .ck{opacity:1;transform:none}" +
    "#artm .card.wait{background:rgba(255,255,255,.07)}#artm .card.wait b{opacity:.65;font-weight:500;animation:artm-wait 1.800s ease-in-out infinite}" +
    "@keyframes artm-wait{50%{opacity:.25}}" +
    "#artm .card.all{background:linear-gradient(135deg,#3a4a86,#6a3d80)}" +
    "#artm .pill{flex:none;display:flex;align-items:center;height:4.8rem;padding:0 2.4rem;border-radius:2.4rem;background:rgba(255,255,255,.13);font-size:1.75rem;font-weight:600;white-space:nowrap;transition:transform 300ms var(--spring,ease-out),background-color 200ms ease,color 200ms ease}" +
    "#artm .pill.focus{background:#fff;color:#111;transform:scale(1.07)}" +
    "#artm .grid{position:absolute;left:0;right:0;top:12.4rem;bottom:0;overflow:hidden;opacity:0;visibility:hidden;transform:translateX(12rem);transition:opacity 320ms ease,transform 460ms " + EASE + ",visibility 0s linear 460ms}" +
    "#artm .grid.on{opacity:1;visibility:visible;transform:none;transition:opacity 320ms ease,transform 460ms " + EASE + "}" +
    "#artm .gcol{position:absolute;left:6rem;top:1rem;width:108rem;display:flex;flex-wrap:wrap;gap:1.2rem;will-change:transform;transition:transform 420ms " + EASE + "}" +
    "#artm .chip{width:17rem;height:5.6rem;padding:0 1.3rem;display:flex;flex-direction:column;justify-content:center;border-radius:1.2rem;background:rgba(255,255,255,.1);font-size:1.55rem;font-weight:600;line-height:1.25;transition:transform 240ms var(--spring,ease-out),background-color 160ms ease,color 160ms ease}" +
    "#artm .chip small{font-size:1.2rem;font-weight:500;opacity:.55}#artm .chip.none{opacity:.45}#artm .chip.focus{background:#fff;color:#111;transform:scale(1.08);opacity:1}" +
    "#artm .vp{transition:opacity 320ms ease,transform 460ms " + EASE + "}#artm.in-grid .vp{opacity:0;transform:translateX(-8rem)}";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }

  function build() {
    if (root) return;
    var st = el("style"); st.textContent = CSS; document.head.appendChild(st);
    root = el("div"); root.id = "artm"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Artwork");
    root.innerHTML = '<h1>Artwork</h1><p class="sub"></p><div class="about"></div><div class="vp"><div class="col"></div></div><div class="grid"><div class="gcol"></div></div>';
    document.body.appendChild(root);
  }
  function q(s) { return root.querySelector(s); }

  // ---------------- what the rows hold ----------------
  function model() {
    var saverOn = window.TVSS && TVSS.chosen() === "gallery";
    var pills = [{ id: "@play", pill: true, title: "Play Now" },
      { id: "@use", pill: true, title: saverOn ? "✓ Your Screen Saver" : "Use as Screen Saver" }];
    if (picks.length) pills.push({ id: "@clear", pill: true, title: "Clear My Mix" });
    if (data && data.hidden) pills.push({ id: "@unhide", pill: true, title: "Show Hidden Pictures (" + data.hidden + ")" });
    var out = [{ id: "@actions", title: "", pills: true, cards: pills }];
    if (!data) return out.concat([{ id: "@loading", title: "Around the World", cards: [{ id: "@wait", wait: true, title: "Opening…" }] }]);
    data.rows.forEach(function (r) {
      var cards = r.cards.slice();
      if (!cards.length) {
        if (r.state === "ready") return;   // nothing good enough: the country is not shown
        cards = [{ id: r.id + ":@wait", wait: true, title: "Looking for pictures…" }];
      }
      out.push({ id: r.id, title: r.title, group: r.group || "", cards: cards });
    });
    out.push({ id: "@more", title: "More", cards: [{ id: "@all", title: "All Countries", all: true }] });
    return out;
  }

  // ---------------- drawing (what is already there is only moved or updated) ----------------
  function paint() {
    if (!open) return;
    rows = model();
    keepPlace();
    var col = q(".col"), seen = {}, y = 0, tops = [];
    rows.forEach(function (r, i) {
      var h = r.pills ? PILL_H : ROW_H, box = cols[r.id], fresh = !box;
      if (fresh) {
        box = cols[r.id] = el("div", "row" + (r.pills ? " pills" : "") + " gone");
        box.innerHTML = (r.pills ? "" : "<h2></h2>") + '<div class="track"></div>';
        box._cards = {};
        box.style.transition = "none";
        box.style.transform = "translateY(" + y + "rem)";
        col.appendChild(box);
        void box.offsetWidth;
        box.style.transition = "";
      }
      seen[r.id] = 1; tops[i] = y;
      box.style.transform = "translateY(" + y + "rem)";
      box.classList.remove("gone");
      box.classList.toggle("cur", i === ri);
      if (!r.pills) {
        var head = esc(r.title) + (r.group && r.group !== r.title ? "<small>" + esc(r.group) + "</small>" : "");
        if (box._head !== head) { box.firstChild.innerHTML = head; box._head = head; }
      }
      paintCards(box, r, i);
      y += h;
    });
    Object.keys(cols).forEach(function (id) {
      if (seen[id]) return;
      var gone = cols[id]; delete cols[id];
      gone.classList.add("gone");
      setTimeout(function () { if (gone.parentNode) gone.parentNode.removeChild(gone); }, 400);
    });
    // the row in use sits just under the heading; the top row of buttons stays in view while the first rows are used
    var lift = ri <= 1 ? 0 : tops[ri];
    col.style.transform = "translateY(" + -lift + "rem)";
    header();
    if (grid) paintGrid();
  }
  function paintCards(box, r, i) {
    var track = box.lastChild, seen = {}, near = Math.abs(i - ri) <= reach;
    // a row far down the list gets its cards only when you come close: building them all at once stalls a weak TV
    if (!near && !box._built) return;
    box._built = true;
    r.cards.forEach(function (c, k) {
      var e = box._cards[c.id];
      if (!e) {
        e = box._cards[c.id] = el("div", c.pill ? "pill" : "card" + (c.wait ? " wait" : "") + (c.all ? " all" : ""));
        if (!c.pill) e.innerHTML = '<div class="pic"></div><b></b><i class="ck"></i>';
      }
      seen[c.id] = 1;
      if (track.children[k] !== e) track.insertBefore(e, track.children[k] || null);
      var label = c.pill ? e : e.children[1];
      if (label.textContent !== c.title) label.textContent = c.title;
      e.classList.toggle("focus", i === ri && k === ci && !grid);
      e.classList.toggle("picked", picks.indexOf(c.id) >= 0);
      if (!c.pill && c.cover && near && e._cover !== c.cover) {
        e._cover = c.cover;
        var img = new Image();
        img.alt = "";
        img.onload = function () {
          var pic = e.firstChild, old = pic.firstChild;
          pic.appendChild(img); void img.offsetWidth; img.classList.add("in");
          if (old) setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 600);
        };
        img.onerror = function () { e._cover = ""; };
        img.src = H.base() + "/api/gallery/cover/" + c.cover + ".jpg";
      }
    });
    Object.keys(box._cards).forEach(function (id) {
      if (seen[id]) return;
      var gone = box._cards[id]; delete box._cards[id];
      if (gone.parentNode) gone.parentNode.removeChild(gone);
    });
    // slide the row so the chosen card is always fully on screen
    var at = i === ri ? ci : (box._at || 0);
    box._at = Math.min(at, r.cards.length - 1);
    var over = r.pills ? 0 : Math.max(0, Math.min(box._at - 1, r.cards.length - Math.floor((VIEW_W - 2 * LEFT) / CARD_W)));
    track.style.transform = "translateX(" + -over * CARD_W + "rem)";
  }
  function header() {
    var sub, about = [], card = !grid && rows[ri] && rows[ri].cards[ci];
    if (flashText) sub = flashText;
    else if (grid) sub = "Pick a country to see its pictures.";
    else if (picks.length) sub = "Your mix: " + picks.length + " picked. They shuffle together.";
    else sub = "Pick as many as you like. With nothing picked, you get everything around the world.";
    q(".sub").textContent = sub;
    if (card && card.count) about.push(card.count + " pictures");
    if (card && card.note) about.push(card.note);
    var work = [];
    if (data && data.looking) work.push("Looking through " + data.looking + (data.waiting ? " (" + data.waiting + " more after it)" : ""));
    if (data && data.pictures.have < data.pictures.want) work.push("Getting pictures: " + data.pictures.have + " of " + data.pictures.want);
    q(".about").innerHTML = esc(about.join(" · ")) + (work.length ? "<br>" + esc(work.join(" · ")) : "");
  }
  function say(text) { flashText = text; clearTimeout(flashT); flashT = setTimeout(function () { flashText = ""; if (open) header(); }, 3500); header(); }

  // the row and card in use are remembered by name, so rows arriving above them do not move you
  function keepPlace() {
    if (jumpTo) {
      for (var j = 0; j < rows.length; j++) if (rows[j].id === jumpTo) { ri = j; ci = 0; rowId = jumpTo; cardId = ""; jumpTo = ""; break; }
    } else if (rowId) {
      for (var i = 0; i < rows.length; i++) if (rows[i].id === rowId) ri = i;
    }
    ri = Math.max(0, Math.min(rows.length - 1, ri));
    var cards = rows[ri].cards;
    if (cardId) for (var k = 0; k < cards.length; k++) if (cards[k].id === cardId) ci = k;
    ci = Math.max(0, Math.min(cards.length - 1, ci));
    rowId = data ? rows[ri].id : "";
    cardId = data ? cards[ci].id : "";
  }

  // ---------------- all countries ----------------
  function paintGrid() {
    var box = q(".gcol"), list = (data && data.countries) || [];
    if (box.children.length !== list.length) box.innerHTML = list.map(function () { return '<div class="chip"><span></span><small></small></div>'; }).join("");
    gi = Math.max(0, Math.min(list.length - 1, gi));
    list.forEach(function (c, i) {
      var e = box.children[i];
      if (e.firstChild.textContent !== c.name) e.firstChild.textContent = c.name;
      var note = c.state === "none" ? "No good pictures yet" : "";
      if (e.lastChild.textContent !== note) e.lastChild.textContent = note;
      e.className = "chip" + (c.state === "none" ? " none" : "") + (i === gi ? " focus" : "");
    });
    box.style.transform = "translateY(" + -Math.max(0, Math.floor(gi / COLS) - 3) * 6.8 + "rem)";
  }
  function showGrid(on) {
    grid = on;
    q(".grid").classList.toggle("on", on);
    root.classList.toggle("in-grid", on);
    paint();
  }
  function chooseCountry(c) {
    if (c.state === "none") { say("There aren't enough good pictures of " + c.name + " yet."); return; }
    var there = data.rows.some(function (r) { return r.id === c.id; });
    jumpTo = c.id;
    if (!there) {
      say("Looking for pictures of " + c.name + ". This takes a few minutes.");
      H.api("POST", "/api/gallery/open", { id: c.id }, 15000).then(load, function (e) { say("Couldn't do that: " + e.message); });
    }
    showGrid(false);
  }

  // ---------------- choosing ----------------
  function toggle(id) {
    var at = picks.indexOf(id);
    if (at >= 0) picks.splice(at, 1); else picks.push(id);
    save();
    paint();
  }
  function save(now) {
    unsaved = true;
    clearTimeout(saving);
    saving = setTimeout(send, now ? 0 : 600);
  }
  function send() {
    saving = null;
    var sent = picks.slice();
    H.api("POST", "/api/gallery/picks", { picks: sent }, 15000).then(function () {
      if (sent.join() === picks.join()) unsaved = false;
      if (open) load();
    }, function (e) { if (open) say("Couldn't save that: " + e.message); });
  }
  function press() {
    if (grid) { var c = data && data.countries[gi]; if (c) chooseCountry(c); return; }
    var card = rows[ri] && rows[ri].cards[ci];
    if (!card || card.wait) return;
    if (card.id === "@all") { gi = 0; showGrid(true); return; }
    if (card.id === "@clear") { picks = []; save(true); say("Your mix is empty."); cardId = "@play"; paint(); return; }
    if (card.id === "@unhide") {
      H.api("POST", "/api/gallery/unhide", {}, 15000).then(function () { say("Hidden pictures can show again."); cardId = "@play"; load(); }, function (e) { say("Couldn't do that: " + e.message); });
      return;
    }
    if (card.id === "@use") {
      var using = window.TVSS && TVSS.chosen() === "gallery";
      H.set("saverStyle", using ? "classic" : "gallery");
      say(using ? "The screen saver is back to Classic." : "Artwork is now your screen saver.");
      paint(); return;
    }
    if (card.id === "@play") {
      if (saving) { clearTimeout(saving); send(); }
      close();   // this page and Settings sit above the screen saver, so both make way first
      H.closeSettings();
      setTimeout(function () { if (window.TVSS) TVSS.start("gallery"); }, 450);
      return;
    }
    toggle(card.id);
  }
  function move(dx, dy) {
    if (grid) {
      var n = (data && data.countries.length) || 0, to = gi + dx + dy * COLS;
      if (dy < 0 && to < 0) return;
      if (to >= n) to = dy > 0 && Math.floor(gi / COLS) < Math.floor((n - 1) / COLS) ? n - 1 : gi;
      gi = Math.max(0, to);
      paintGrid();
      return;
    }
    if (dy) {
      var ni = Math.max(0, Math.min(rows.length - 1, ri + dy));
      if (ni === ri) return;
      var next = cols[rows[ni].id];
      ci = Math.min((next && next._at) || 0, rows[ni].cards.length - 1);
      ri = ni;
    } else ci = Math.max(0, Math.min(rows[ri].cards.length - 1, ci + dx));
    rowId = data ? rows[ri].id : "";
    cardId = data ? rows[ri].cards[ci].id : "";
    paint();
  }

  // ---------------- opening, closing, keeping up to date ----------------
  function load() {
    if (!open) return;
    askedAt = Date.now();
    H.api("GET", "/api/gallery/menu", null, 20000).then(function (j) {
      if (!open) return;
      var first = !data;
      function show() {
        if (!open) return;
        data = j;
        if (!unsaved) picks = j.picks.slice();
        if (first) { ri = 1; ci = 0; rowId = ""; cardId = ""; }
        if (first) { reach = 1; setTimeout(function () { reach = 3; paint(); }, 450); }   // two small batches
        paint();
      }
      // the rows are built once the page has finished sliding in, so the slide itself stays smooth
      setTimeout(show, Math.max(0, openedAt + 520 - Date.now()));
    }, function (e) { if (open && !data) say("Can't reach your computer, so there are no pictures to pick right now."); });
  }
  function tick() {
    if (!open || (window.TVSS && TVSS.isOn())) return;
    var busy = !data || data.looking || data.waiting || data.pictures.have < data.pictures.want;
    if (Date.now() - askedAt >= (busy ? 4000 : 20000)) load();
  }
  function openScreen() {
    if (open || !H) return;
    build();
    openedAt = Date.now();
    open = true; grid = false; data = null; ri = 1; ci = 0; rowId = ""; cardId = ""; jumpTo = ""; flashText = ""; unsaved = false;
    cols = {}; q(".col").innerHTML = ""; q(".gcol").innerHTML = ""; q(".grid").classList.remove("on"); root.classList.remove("in-grid");
    var sp = document.getElementById("settings"); if (sp) sp.classList.add("behind");
    paint();
    void root.offsetWidth;
    root.classList.add("on");
    load();
    pollT = setInterval(tick, 1000);
  }
  function close() {
    if (!open) return;
    if (saving) { clearTimeout(saving); send(); }
    open = false;
    clearInterval(pollT);
    root.classList.remove("on");
    var sp = document.getElementById("settings"); if (sp) sp.classList.remove("behind");
    H.settings();
  }
  function back() { if (grid) { showGrid(false); return; } close(); }
  function key(e) {
    if (!open || document.querySelector(".msg-ov.on") || (window.TVSS && window.TVSS.isOn())) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type !== "keydown") return;
    var a = H.arrowOf(e);
    if (a) { move(a[0], a[1]); return; }
    if (H.isBack(e)) { back(); return; }
    if (H.isOk(e) && !e.repeat) press();
  }
  ["keydown", "keyup", "keypress"].forEach(function (t) { window.addEventListener(t, key, true); });

  window.TVOS_ART = { open: openScreen, close: close, isOpen: function () { return open; } };

  function wrapTv(n) {   // the TV's Back and Home keys reach the page through window.tv, not as key presses
    var T = window.tv;
    if (!T || !T.back) { if (n < 50) setTimeout(function () { wrapTv(n + 1); }, 200); return; }
    var ob = T.back, oh = T.home;
    T.back = function () { if (open) { back(); return; } return ob.apply(this, arguments); };
    if (oh) T.home = function () { if (open) close(); return oh.apply(this, arguments); };
  }
  function start() {
    if (!window.TVOS_HOME) { setTimeout(start, 200); return; }
    H = window.TVOS_HOME;
    wrapTv(0);
    // set the page up while nothing is moving: adding its styles on first opening makes a weak TV stop for a moment
    setTimeout(function () { if (H.featOn("extras")) build(); }, 9000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
