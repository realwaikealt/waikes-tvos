/* The glass look ("New extras"): keeps each glass panel's piece of the blurred wallpaper lined up with the screen,
   and holds the filled icons. Loaded before app.js. The TV can't blur live, so glass.css draws a pre-blurred
   picture (--glass-img, set by wallpaper.js) shifted by each panel's own place on screen. */
(function () {
  "use strict";
  var queued = false;
  function svg(d) { return '<svg class="fi" viewBox="0 0 24 24">' + d + "</svg>"; }
  var I = {
    bulb: svg('<path d="M12 2.5a6.8 6.8 0 0 0-4 12.3c.8.6 1.2 1.4 1.2 2.3v.4h5.6v-.4c0-.9.4-1.7 1.2-2.3a6.8 6.8 0 0 0-4-12.3z"/><rect x="9.2" y="18.700" width="5.600" height="1.500" rx=".75"/><rect x="10" y="21" width="4" height="1.400" rx=".7"/>'),
    sliders: svg('<path d="M3 6h4.200a3 3 0 0 1 5.600 0H21v2h-8.200a3 3 0 0 1-5.600 0H3zM3 16h8.200a3 3 0 0 1 5.600 0H21v2h-4.200a3 3 0 0 1-5.600 0H3z"/>'),
    gear: svg('<path fill-rule="evenodd" d="M10.300 2h3.400l.5 2.700 1.700.7 2.300-1.600 2.400 2.400-1.600 2.300.7 1.700 2.700.5v3.400l-2.700.5-.7 1.700 1.600 2.300-2.400 2.400-2.300-1.600-1.700.7-.5 2.700h-3.400l-.5-2.700-1.700-.7-2.300 1.600-2.400-2.400 1.600-2.300-.7-1.700-2.700-.5v-3.400l2.700-.5.7-1.700-1.600-2.300 2.400-2.400 2.300 1.600 1.700-.7zM12 8.300a3.700 3.700 0 1 0 0 7.400 3.700 3.700 0 0 0 0-7.400z"/>'),
    moon: svg('<path d="M20.5 15.2A8.8 8.8 0 1 1 8.8 3.5a7.2 7.2 0 0 0 11.700 11.700z"/>'),
    note: svg('<path d="M20 2.800v13.700a3.2 3 0 1 1-1.800-2.700V7.2L10 9v9.500a3.2 3 0 1 1-1.800-2.7V5.4z"/>')
  };
  function align() {
    queued = false;
    var list = document.querySelectorAll("html.extras .qbtn, html.extras .apps .grid");
    for (var i = 0; i < list.length; i++) {
      // offsets, not the on-screen box: a focus zoom must not move the picture
      var el = list[i], x = 0, y = 0, n = el;
      while (n) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
      var box = el.closest(".apps");
      if (box) x -= box.offsetWidth / 2;   // the dock is centred with translateX(-50%)
      el.style.setProperty("--gx", -x + "px");
      el.style.setProperty("--gy", -y + "px");
    }
  }
  function later() { if (!queued) { queued = true; setTimeout(align, 60); } }
  window.TVOS_GLASS = { align: later, icons: { lights: I.bulb, cc: I.sliders, settings: I.gear, sleep: I.moon, music: I.note }, svg: I };
  window.addEventListener("resize", later);
  window.addEventListener("load", function () { later(); setTimeout(align, 1500); setInterval(align, 10000); });
})();
