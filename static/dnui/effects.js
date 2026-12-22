(function () {
  var fx = window.dnuiEffects = window.dnuiEffects || {};
  if (fx.ready) return;
  fx.ready = true;
  var order = ['translateX', 'translateY', 'translateZ', 'rotateX', 'rotateY', 'rotate', 'scale'];
  var deep = { translateZ: 1, rotateX: 1, rotateY: 1 };
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function reduced() {
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function round(v) { return Math.round(v * 1000) / 1000; }
  // The saved form: "range: 0% 60%; translateY: 0% 80px, 100% 0px".
  function parse(spec) {
    var m = { start: 0, end: 100, tracks: {}, deep: false, moves: false };
    (spec || '').split(';').forEach(function (part) {
      var i = part.indexOf(':');
      if (i < 0) return;
      var name = part.slice(0, i).trim(), rest = part.slice(i + 1).trim();
      if (name === 'range') {
        var r = rest.split(/\s+/).map(parseFloat);
        if (r.length === 2 && !isNaN(r[0]) && !isNaN(r[1])) { m.start = r[0]; m.end = r[1]; }
        return;
      }
      if (order.indexOf(name) < 0 && name !== 'opacity') return;
      var keys = [], unit = null;
      rest.split(',').forEach(function (k) {
        var w = k.trim().split(/\s+/);
        if (w.length !== 2) return;
        var at = parseFloat(w[0]), v = parseFloat(w[1]);
        if (isNaN(at) || isNaN(v)) return;
        if (unit === null) unit = w[1].replace(/^[-+0-9.]+/, '');
        keys.push([at, v]);
      });
      keys.sort(function (a, b) { return a[0] - b[0]; });
      if (!keys.length) return;
      m.tracks[name] = { unit: unit || '', keys: keys };
      if (deep[name]) m.deep = true;
      if (name !== 'opacity') m.moves = true;
    });
    return m;
  }
  function value(t, p) {
    var k = t.keys, last = k[k.length - 1];
    if (p <= k[0][0]) return k[0][1];
    if (p >= last[0]) return last[1];
    for (var i = 1; i < k.length; i++) {
      if (p <= k[i][0]) {
        var a = k[i - 1], b = k[i], s = b[0] - a[0];
        return s <= 0 ? b[1] : a[1] + (b[1] - a[1]) * (p - a[0]) / s;
      }
    }
    return last[1];
  }
  // The motion at a point of its timeline (0 to 1).
  function sample(m, progress, o) {
    var p = progress * 100;
    p = m.end > m.start ? (p - m.start) / (m.end - m.start) * 100 : (p >= m.end ? 100 : 0);
    p = Math.max(0, Math.min(100, p));
    var parts = [];
    if (!o.fadesOnly) {
      if (o.perspective && m.deep) parts.push('perspective(1000px)');
      order.forEach(function (n) { var t = m.tracks[n]; if (t) parts.push(n + '(' + round(value(t, p)) + t.unit + ')'); });
      if (o.tilts) parts.push('rotateX(var(--dnui-rx,0deg)) rotateY(var(--dnui-ry,0deg))');
    }
    var op = m.tracks.opacity;
    return { transform: parts.join(' '), opacity: op ? String(round(value(op, p))) : null };
  }
  fx.parse = parse;
  fx.sample = sample;

  // Duotone filters, named after their colours.
  function duotone(id) {
    var c = id.slice(13).split('-'), rows = '', names = ['R', 'G', 'B'];
    function ch(hex, i) { return round(parseInt(hex.substr(i * 2, 2), 16) / 255); }
    for (var i = 0; i < 3; i++) rows += '<feFunc' + names[i] + ' type="table" tableValues="' + ch(c[0], i) + ' ' + ch(c[1], i) + '"/>';
    return '<filter id="' + id + '" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".2126 .7152 .0722 0 0 .2126 .7152 .0722 0 0 .2126 .7152 .0722 0 0 0 0 0 1 0"/><feComponentTransfer>' + rows + '</feComponentTransfer></filter>';
  }
  function defs() {
    var text = '';
    each(document.querySelectorAll('style'), function (s) { text += s.textContent; });
    each(document.querySelectorAll('[style*="dnui-duotone"]'), function (el) { text += el.getAttribute('style'); });
    var ids = text.match(/dnui-duotone-[0-9a-f]{6}-[0-9a-f]{6}/g);
    if (!ids) return;
    var svg = document.getElementById('dnui-fx-defs');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'dnui-fx-defs';
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.position = 'absolute';
      document.documentElement.appendChild(svg);
    }
    var html = '';
    ids.forEach(function (id) { if (!document.getElementById(id) && html.indexOf(id) < 0) html += duotone(id); });
    if (html) svg.insertAdjacentHTML('beforeend', html);
  }

  // The editor's preview: every motion shown at one point, or as it is.
  if (window.dnuiEffectsEditor) {
    fx.editor = function (scrub) {
      defs();
      each(document.querySelectorAll('[data-dnui-motion]'), function (el) {
        if (scrub === null || scrub === undefined) {
          if (el.__dnuiKept) {
            el.style.transform = el.__dnuiKept.t;
            el.style.opacity = el.__dnuiKept.o;
            el.__dnuiKept = null;
          }
          return;
        }
        if (!el.__dnuiKept) el.__dnuiKept = { t: el.style.transform, o: el.style.opacity };
        var scene = el.parentElement && el.parentElement.closest('[data-dnui-scene]');
        var s = sample(parse(el.getAttribute('data-dnui-motion')), scrub, { perspective: !scene });
        el.style.transform = s.transform || el.__dnuiKept.t;
        el.style.opacity = s.opacity === null ? el.__dnuiKept.o : s.opacity;
      });
    };
    return;
  }

  // Tilting toward the pointer, and the sheen that follows it.
  var current = null, pending = null, tiltWaiting = false;
  function untilt(el) {
    el.classList.remove('dnui-tilting', 'dnui-lit');
    el.style.removeProperty('--dnui-rx');
    el.style.removeProperty('--dnui-ry');
  }
  function tilt() {
    if (!tiltWaiting) return;
    tiltWaiting = false;
    var p = pending;
    if (!p || p.el !== current) return;
    // Where the pointer is from the element's centre as drawn, against its
    // size as laid out: its own turning and zooming change neither much, so
    // the tilt holds steady while it moves with the scroll.
    if (!over(p.el, p.x, p.y)) { untilt(p.el); current = null; return; }
    var r = p.el.getBoundingClientRect();
    var w = p.el.offsetWidth || r.width || 1, h = p.el.offsetHeight || r.height || 1;
    var x = Math.max(0, Math.min(1, 0.5 + (p.x - (r.left + r.width / 2)) / w));
    var y = Math.max(0, Math.min(1, 0.5 + (p.y - (r.top + r.height / 2)) / h));
    var max = parseFloat(p.el.getAttribute('data-dnui-tilt'));
    if (max > 0 && !reduced()) {
      p.el.style.setProperty('--dnui-rx', ((0.5 - y) * 2 * max).toFixed(2) + 'deg');
      p.el.style.setProperty('--dnui-ry', ((x - 0.5) * 2 * max).toFixed(2) + 'deg');
      p.el.classList.add('dnui-tilting');
    }
    if (p.el.hasAttribute('data-dnui-sheen')) {
      p.el.style.setProperty('--dnui-sx', (x * 100).toFixed(1) + '%');
      p.el.style.setProperty('--dnui-sy', (y * 100).toFixed(1) + '%');
      p.el.classList.add('dnui-lit');
    }
  }
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var el = e.target.closest ? e.target.closest('[data-dnui-tilt], [data-dnui-sheen]') : null;
    // A tilted edge can turn away from under the pointer: it still counts as
    // over the element, or the tilt would flicker off and on.
    if (!el && current && over(current, e.clientX, e.clientY)) el = current;
    if (el !== current) { if (current) untilt(current); current = el; }
    if (!el) return;
    pending = { el: el, x: e.clientX, y: e.clientY };
    retilt();
  }, { passive: true });
  document.addEventListener('pointerout', function (e) {
    if (!e.relatedTarget && current) { untilt(current); current = null; }
  });
  // Scrolling moves the element under a still pointer: tilt again.
  window.addEventListener('scroll', function () { if (current && pending) retilt(); }, { passive: true });
  function over(el, x, y) {
    var r = el.getBoundingClientRect(), m = 12;
    return x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m;
  }
  // Once a frame; a page that isn't drawing has no frames, so a timer too.
  function retilt() {
    if (tiltWaiting) return;
    tiltWaiting = true;
    requestAnimationFrame(tilt);
    setTimeout(tilt, 50);
  }

  // Scroll motion, where CSS can't play it.
  if (!window.dnuiEffectsFallback && window.CSS && CSS.supports && CSS.supports('animation-timeline: view()')) return;
  var items = [], sideways = [], waiting = false;
  function top(el) { var y = 0; while (el) { y += el.offsetTop; el = el.offsetParent; } return y; }
  // How far through its pass (cover) or its pinned stretch (contain).
  function progress(el, contain) {
    var t = top(el), h = el.offsetHeight, vh = window.innerHeight, y = window.scrollY || window.pageYOffset || 0, a, b;
    if (contain) { a = Math.min(t, t + h - vh); b = Math.max(t, t + h - vh); } else { a = t - vh; b = t + h; }
    return b > a ? Math.max(0, Math.min(1, (y - a) / (b - a))) : (y >= b ? 1 : 0);
  }
  function collect(root) {
    // What's been taken out of the page (a page loaded in place) goes.
    var page = document.documentElement;
    items = items.filter(function (it) { return page.contains(it.el); });
    sideways = sideways.filter(function (h) { return page.contains(h.scene); });
    each(root.querySelectorAll('[data-dnui-motion]'), function (el) {
      if (el.__dnuiMotion) return;
      el.__dnuiMotion = true;
      var scene = el.parentElement && el.parentElement.closest('[data-dnui-scene]');
      items.push({ el: el, m: parse(el.getAttribute('data-dnui-motion')), scene: scene,
        contain: !!scene && !/^free/.test(scene.getAttribute('data-dnui-scene')), tilts: el.hasAttribute('data-dnui-tilt') });
    });
    each(root.querySelectorAll('[data-dnui-scene^=horizontal]'), function (s) {
      var track = s.querySelector('.dnui-track');
      if (s.__dnuiScene || !track) return;
      s.__dnuiScene = true;
      sideways.push({ scene: s, track: track });
    });
  }
  function frame() {
    waiting = false;
    var less = reduced();
    // Read everything, then write.
    var looks = items.map(function (it) {
      return sample(it.m, progress(it.scene || it.el, it.contain), { perspective: !it.scene, tilts: it.tilts, fadesOnly: less });
    });
    var shifts = sideways.map(function (h) {
      return less ? null : -(h.track.scrollWidth - h.track.parentNode.clientWidth) * progress(h.scene, true);
    });
    items.forEach(function (it, i) {
      var s = looks[i];
      if (s.transform || it.el.style.transform) it.el.style.transform = s.transform;
      if (s.opacity !== null) it.el.style.opacity = s.opacity;
    });
    sideways.forEach(function (h, i) {
      h.track.style.transform = shifts[i] === null ? '' : 'translateX(' + shifts[i].toFixed(1) + 'px)';
    });
  }
  // Once a frame; a page that isn't drawing has no frames, so a timer too.
  function later() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(function () { if (waiting) frame(); });
    setTimeout(function () { if (waiting) frame(); }, 100);
  }
  collect(document);
  window.addEventListener('scroll', later, { passive: true });
  window.addEventListener('resize', later);
  window.addEventListener('load', later);
  document.addEventListener('dnui:viewadded', function (e) { collect(e.target); later(); });
  document.addEventListener('dnui:viewshow', later);
  frame();
})();