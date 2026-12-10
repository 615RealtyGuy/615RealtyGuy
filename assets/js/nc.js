/* New Construction section: filters, sorting and the price-history chart.
   Tables are rendered server-side (they work without JavaScript and for search engines);
   this only hides/reorders rows and draws charts. No libraries. */
(function () {
  'use strict';

  // ---------- filters ----------
  // <form data-filters="#tableId"> with controls named after row data-* attributes:
  //   select[name=city]       row.dataset.city must equal (blank = any)
  //   input[name=maxprice]    row.dataset.price <= value (rows without a price stay visible)
  //   input[name=ready]       checkbox: row.dataset.ready === "1"
  //   input[name=local]       checkbox: row.dataset.local === "1" (builder tagged local)
  // Initial values can come from the URL (?city=Gallatin&ready=1), so other pages can link to
  // a pre-filtered list.
  document.querySelectorAll('form[data-filters]').forEach(function (form) {
    var table = document.querySelector(form.getAttribute('data-filters'));
    if (!table) return;
    var rows = Array.prototype.slice.call(table.querySelectorAll('tbody tr[data-row]'));
    var count = form.querySelector('[data-count]');
    var empty = table.parentNode.querySelector('.empty');
    var params = new URLSearchParams(location.search);
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || !params.has(el.name)) return;
      if (el.type === 'checkbox') el.checked = params.get(el.name) === '1';
      else el.value = params.get(el.name);
    });
    function apply() {
      var f = {};
      Array.prototype.forEach.call(form.elements, function (el) {
        if (!el.name) return;
        f[el.name] = el.type === 'checkbox' ? el.checked : el.value;
      });
      var shown = 0;
      rows.forEach(function (tr) {
        var d = tr.dataset, ok = true;
        if (f.city && d.city !== f.city) ok = false;
        if (f.builder && d.builder !== f.builder) ok = false;
        if (f.maxprice && d.price && +d.price > +f.maxprice) ok = false;
        if (f.ready && d.ready !== '1') ok = false;
        if (f.listed && d.listed !== '1') ok = false;
        if (f.local && d.local !== '1') ok = false;
        tr.hidden = !ok;
        if (ok) shown++;
      });
      if (count) count.textContent = shown;
      if (empty) empty.hidden = shown > 0;
      // Keep the URL shareable without adding history entries.
      var q = new URLSearchParams();
      Object.keys(f).forEach(function (k) { if (f[k] === true) q.set(k, '1'); else if (f[k]) q.set(k, f[k]); });
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
      document.querySelectorAll('[data-city-chip]').forEach(function (c) { c.classList.toggle('on', c.getAttribute('data-city-chip') === (f.city || '')); });
    }
    form.addEventListener('input', apply);
    form.addEventListener('change', apply);
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    document.querySelectorAll('[data-city-chip]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var sel = form.elements.city;
        if (!sel) return;
        sel.value = chip.getAttribute('data-city-chip');
        apply();
      });
    });
    apply();
  });

  // ---------- sortable columns ----------
  // <th><button data-sort="price" data-type="num">Price</button></th>; rows carry data-price.
  document.querySelectorAll('table[data-sortable]').forEach(function (table) {
    var tbody = table.querySelector('tbody');
    table.querySelectorAll('th button[data-sort]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-sort'), num = btn.getAttribute('data-type') === 'num';
        var dir = btn.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
        table.querySelectorAll('th button[data-sort]').forEach(function (b) { b.removeAttribute('aria-sort'); });
        btn.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
        var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr[data-row]'));
        rows.sort(function (a, b) {
          var x = a.dataset[key] || '', y = b.dataset[key] || '';
          if (num) {
            // Blank values always sort last.
            if (x === '' && y === '') return 0; if (x === '') return 1; if (y === '') return -1;
            return (+x - +y) * dir;
          }
          return x.localeCompare(y) * dir;
        });
        rows.forEach(function (r) { tbody.appendChild(r); });
      });
    });
  });

  // ---------- price-history chart ----------
  // <div class="chart" data-steps='[["2026-06-15",299990],...]' data-end="2026-12-09">
  // Starting prices change in steps, so the line is drawn as a step chart.
  var NS = 'http://www.w3.org/2000/svg';
  var MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var day = function (s) { return new Date(s + 'T12:00:00Z').getTime(); };
  var fmtD = function (t) { var d = new Date(t); return MON[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear(); };
  var usd = function (v) { return '$' + Math.round(v).toLocaleString('en-US'); };
  function el(name, attrs, parent) { var n = document.createElementNS(NS, name); for (var k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; }
  function txt(parent, x, y, s, anchor) { var t = el('text', { x: x, y: y, 'text-anchor': anchor || 'start' }, parent); t.textContent = s; return t; }
  function ticks(lo, hi, n) {
    var span = hi - lo || 1, step = Math.pow(10, Math.floor(Math.log10(span / n))), err = span / n / step;
    step *= err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
    var out = []; for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
    return { t: out, lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step };
  }
  function stepChart(box) {
    var pts = JSON.parse(box.getAttribute('data-steps') || '[]').map(function (p) { return [day(p[0]), p[1]]; });
    if (!pts.length) return;
    box.replaceChildren();
    var end = day(box.getAttribute('data-end')), X0 = pts[0][0], X1 = Math.max(end, X0 + 864e5);
    var W = box.clientWidth, H = 180;
    var vals = pts.map(function (p) { return p[1]; }), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var pad = (hi - lo) * 0.15 || hi * 0.03;
    var nt = ticks(lo - pad, hi + pad, 3);
    var svg = el('svg', { width: W, height: H }, box);
    var M = { t: 8, r: 10, b: 22, l: 64 };
    var x = function (t) { return M.l + (t - X0) / (X1 - X0) * (W - M.l - M.r); };
    var y = function (v) { return H - M.b - (v - nt.lo) / (nt.hi - nt.lo) * (H - M.t - M.b); };
    nt.t.forEach(function (t) { el('line', { x1: M.l, x2: W - M.r, y1: y(t), y2: y(t), stroke: '#2C2718' }, svg); txt(svg, M.l - 8, y(t) + 3.5, usd(t), 'end'); });
    for (var m = new Date(X0); m.getTime() <= X1; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
      var mt = Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), 1); if (mt < X0) continue;
      if (W < 480 && m.getUTCMonth() % 2) continue;
      txt(svg, x(mt), H - 6, MON[m.getUTCMonth()], 'middle');
    }
    var d = 'M' + x(pts[0][0]) + ',' + y(pts[0][1]);
    for (var i = 1; i < pts.length; i++) d += 'H' + x(pts[i][0]) + 'V' + y(pts[i][1]);
    d += 'H' + x(X1);
    el('path', { d: d, fill: 'none', stroke: '#d2b56c', 'stroke-width': 2 }, svg);
    pts.forEach(function (p, i) { if (i) el('circle', { cx: x(p[0]), cy: y(p[1]), r: 3.5, fill: '#d2b56c' }, svg); });
    var tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; box.appendChild(tip);
    var hit = el('rect', { x: M.l, y: 0, width: W - M.l - M.r, height: H, fill: 'transparent' }, svg);
    function move(ev) {
      var r = svg.getBoundingClientRect(), cx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      var tv = X0 + (cx - M.l) / (W - M.l - M.r) * (X1 - X0), k = 0;
      for (var i = 0; i < pts.length; i++) if (pts[i][0] <= tv) k = i;
      tip.replaceChildren();
      var a = document.createElement('div'); a.className = 'muted'; a.textContent = k === pts.length - 1 ? 'Since ' + fmtD(pts[k][0]) : fmtD(pts[k][0]) + ' – ' + fmtD(pts[k + 1][0]); tip.appendChild(a);
      var b = document.createElement('div'); b.textContent = 'From ' + usd(pts[k][1]); tip.appendChild(b);
      tip.hidden = false;
      var left = cx + 12; if (left + tip.offsetWidth > W) left = cx - tip.offsetWidth - 12; if (left < 0) left = 0;
      tip.style.left = left + 'px'; tip.style.top = '4px';
    }
    hit.addEventListener('mousemove', move); hit.addEventListener('touchstart', move, { passive: true });
    hit.addEventListener('mouseleave', function () { tip.hidden = true; });
  }
  function drawCharts() { document.querySelectorAll('.chart[data-steps]').forEach(stepChart); }
  drawCharts();
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(drawCharts, 150); });
})();
