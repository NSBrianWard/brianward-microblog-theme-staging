(function () {
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function photos(g) {
    return Array.prototype.filter.call(g.children, function (c) {
      return !c.classList.contains('dnui-gallery-ui') && c.tagName !== 'TEMPLATE' && !c.hasAttribute('hidden') &&
        !c.hasAttribute('data-dnui-state') && (c.tagName === 'IMG' || !!c.querySelector('img'));
    });
  }
  function imageOf(item) { return item.tagName === 'IMG' ? item : item.querySelector('img'); }
  // The photo at full size, where the page shows a smaller copy: one it
  // names (data-dnui-full), the picture its link goes to, or the one a
  // copy from Micro.blog's photo service is of.
  function fullOf(img, item) {
    var own = img.getAttribute('data-dnui-full');
    if (own) return new URL(own, location.href).href;
    var a = item.tagName === 'A' ? item : img.closest && img.closest('a[href]');
    if (a && /\.(jpe?g|png|gif|webp|avif|heic)(\?|$)/i.test(a.getAttribute('href') || '')) return a.href;
    var m = /^https:\/\/cdn\.micro\.blog\/photos\/[^\/]+\/(https?%3A.+)$/i.exec(img.currentSrc || img.src);
    if (m) try { return decodeURIComponent(m[1]); } catch (_) {}
    return '';
  }
  // The link a photo is in, when it goes to a page (not to the picture itself).
  function pageLinkOf(item) {
    var a = item.tagName === 'A' ? item : (item.querySelector && item.querySelector('a[href]'));
    if (!a && item.closest) a = item.closest('a[href]');
    return a && !/\.(jpe?g|png|gif|webp|avif|heic)(\?|$)/i.test(a.getAttribute('href') || '') ? a : null;
  }
  function captionOf(item) {
    var c = item.querySelector && item.querySelector('figcaption');
    return (c ? c.textContent : (imageOf(item).getAttribute('alt') || '')).trim();
  }
  function setting(g, name, fallback) { var v = g.getAttribute('data-dnui-' + name); return v === null ? fallback : v; }
  function button(className, label, text) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'dnui-gallery-ui ' + className; b.setAttribute('aria-label', label); b.textContent = text;
    return b;
  }
  // The full-screen viewer's controls are drawn, not characters.
  var line = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var solid = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">';
  var icons = {
    close: line + '<path d="M6 6l12 12M18 6L6 18"/></svg>',
    prev: line + '<path d="M15 5l-7 7 7 7"/></svg>',
    next: line + '<path d="M9 5l7 7-7 7"/></svg>',
    play: solid + '<path d="M8 5.6v12.8a1 1 0 0 0 1.53.85l10.1-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6z"/></svg>',
    pause: solid + '<rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>'
  };
  function iconButton(className, label, icon) {
    var b = button(className, label, '');
    b.innerHTML = icons[icon];
    return b;
  }

  // One photo giving way to the next, as Keynote's transitions do. Asked
  // for again on the way, each photo in view carries on from just how it
  // looks then (how faint, how far across), never from the start.
  function move(from, to, kind, direction, seconds) {
    var going = Array.prototype.filter.call(to.parentNode.children, function (c) { return c !== to && (c === from || c.dnuiMove); });
    function look(el) {
      if (!el.dnuiMove) return null;
      var c = getComputedStyle(el), x = 0;
      try { x = new DOMMatrix(c.transform === 'none' ? '' : c.transform).m41 / (el.offsetWidth || 1) * 100; } catch (_) {}
      return { opacity: +c.opacity, transform: c.transform === 'none' ? 'none' : c.transform, x: x };
    }
    // (All looked at before any is stopped.)
    var was = going.map(look), came = look(to), midway = !!came || was.some(function (w) { return w; });
    going.concat([to]).forEach(function (el) { if (el.dnuiMove) { el.dnuiMove.cancel(); el.dnuiMove = null; } });
    function gone(el) {
      el.dnuiMove = null;
      el.style.visibility = '';
      // Its zoom is over: let it leave the GPU (a long slideshow would
      // otherwise keep a layer per photo).
      var image = imageOf(el);
      if (image) image.style.willChange = '';
      then(el);
    }
    // What waited for it to come to rest (its sharper picture).
    function then(el) { var f = el.dnuiThen; el.dnuiThen = null; if (f) f(); }
    going.forEach(function (el) { el.classList.remove('dnui-current'); el.style.zIndex = 0; });
    to.classList.add('dnui-current');
    to.style.zIndex = 1;
    to.style.visibility = '';
    if (!going.length || reduce || kind === 'none' || !to.animate) { going.forEach(gone); return; }
    // (Already moving, it only slows to a stop: no second slow start.)
    var time = { duration: kind === 'flip' ? 900 : midway ? 550 : 700, easing: midway ? 'cubic-bezier(.2,.6,.35,1)' : 'ease-in-out', fill: 'none' };
    var d = direction < 0 ? -1 : 1, across = function (x) { return 'translateX(' + x + '%)'; };
    var ahead = going.indexOf(from), led = ahead >= 0 && was[ahead] ? was[ahead].x : 0;
    function incoming() {
      if (kind === 'push' || kind === 'movein') return [{ transform: across(came ? came.x : (kind === 'push' ? led : 0) + d * 100) }, { transform: across(0) }];
      if (kind === 'flip') return came ? [{ transform: came.transform, opacity: came.opacity }, { transform: 'rotateY(0deg)', opacity: 1 }]
        : [{ transform: 'rotateY(' + -d * 90 + 'deg)', opacity: 0, offset: 0 }, { transform: 'rotateY(' + -d * 90 + 'deg)', opacity: 0, offset: 0.5 }, { transform: 'rotateY(0)', opacity: 1, offset: 1 }];
      return [{ opacity: came ? came.opacity : 0 }, { opacity: 1 }];
    }
    function outgoing(w) {
      if (kind === 'push') return [{ transform: across(w ? w.x : 0) }, { transform: across((w ? w.x : 0) - (came ? came.x : led + d * 100)) }];
      if (kind === 'movein') return [{ transform: across(w ? w.x : 0) }, { transform: across(w ? w.x : 0) }];
      if (kind === 'flip') return [{ transform: w ? w.transform : 'rotateY(0deg)', opacity: w ? w.opacity : 1, offset: 0 }, { transform: 'rotateY(' + d * 90 + 'deg)', opacity: 0, offset: 0.5 }, { transform: 'rotateY(' + d * 90 + 'deg)', opacity: 0, offset: 1 }];
      return [{ opacity: w ? w.opacity : 1 }, { opacity: 0 }];
    }
    going.forEach(function (el, i) {
      el.style.visibility = 'visible';
      var a = el.dnuiMove = el.animate(outgoing(was[i]), time);
      a.onfinish = function () { if (el.dnuiMove === a) gone(el); };
    });
    var coming = to.dnuiMove = to.animate(incoming(), time);
    coming.onfinish = function () { if (to.dnuiMove === coming) { to.dnuiMove = null; then(to); } };
    if (kind === 'kenburns') {
      var image = imageOf(to);
      if (image && image.animate) {
        // A slow zoom has to move by fractions of a pixel each frame: on
        // the GPU (will-change, a 3D transform) it does; drawn on the CPU
        // it snaps to whole pixels and wobbles. The same transform
        // functions at both ends keep the motion even.
        var x = (Math.random() * 6 - 3).toFixed(2), y = (Math.random() * 6 - 3).toFixed(2);
        image.style.willChange = 'transform';
        image.style.backfaceVisibility = 'hidden';
        image.style.transformOrigin = '50% 50%';
        image.animate([
          { transform: 'translate3d(0%, 0%, 0) scale(1)' },
          { transform: 'translate3d(' + x + '%, ' + y + '%, 0) scale(1.12)' }
        ], { duration: (seconds || 5) * 1000 + 800, easing: 'linear', fill: 'forwards' });
      }
    }
  }

  // Once a photo's picture can be drawn at once (loaded and decoded), so it
  // never comes in empty and then pops; one that takes too long comes anyway.
  function drawable(item, fn) {
    var im = imageOf(item);
    if (!im || !im.decode || im.dnuiDecoded === im.src) { fn(); return; }
    var over = false, src = im.src;
    function end() { if (!over) { over = true; fn(); } }
    im.loading = 'eager';
    im.decode().then(function () { im.dnuiDecoded = src; end(); }, end);
    setTimeout(end, 1500);
  }

  // A run of photos: steps, plays, and keeps its controls up to date. The
  // photo asked for last (`index`) is the one it goes to; the one in view
  // (`shown`) stays until that one can be drawn.
  function player(g, slides, show) {
    var p = { index: -1, shown: null, asked: 0, timer: null, playing: false };
    var seconds = parseFloat(setting(g, 'interval', '5')) || 5;
    var kind = setting(g, 'transition', 'dissolve');
    p.go = function (n, direction) {
      var list = slides();
      if (!list.length) return;
      n = (n + list.length) % list.length;
      if (n === p.index && p.shown === list[n]) return;
      var to = list[n], mine = ++p.asked, way = direction === undefined ? (n >= p.index ? 1 : -1) : direction;
      function arrive() {
        if (mine !== p.asked || !to.parentNode) return;
        var from = p.shown && p.shown.parentNode === to.parentNode ? p.shown : null;
        p.shown = to;
        if (from !== to) move(from, to, kind, way, seconds);
      }
      p.index = n;
      if (p.fill) p.fill(n);
      if (p.shown) drawable(to, arrive); else arrive();
      if (show) show(n, list);
      if (p.playing) p.schedule();
    };
    p.schedule = function () {
      clearTimeout(p.timer);
      if (p.playing) p.timer = setTimeout(function () { p.go(p.index + 1, 1); }, seconds * 1000);
    };
    p.play = function (on) {
      p.playing = on && !reduce;
      running = running.filter(function (r) { return r.p !== p; });
      if (p.playing) running.push({ p: p, g: g });
      p.schedule();
      if (show) show(p.index, slides());
    };
    return p;
  }
  // A view or page going away stops its slideshows. (One listener for them
  // all, and only those playing kept: one each, never taken off, kept every
  // gallery, and the whole page it was on, for good.)
  var running = [];
  document.addEventListener('dnui:viewhide', function (e) {
    running.slice().forEach(function (r) { if (!r.g.isConnected || (e.target.contains && e.target.contains(r.g))) r.p.play(false); });
  });

  // Full screen, like Keynote's Play.
  function openViewer(g, start, playing, list) {
    var items = list || everything(g);
    if (!items.length) return;
    var viewer = document.createElement('div');
    viewer.className = 'dnui-viewer';
    viewer.setAttribute('role', 'dialog'); viewer.setAttribute('aria-modal', 'true'); viewer.setAttribute('aria-label', 'Photos');
    var stage = document.createElement('div'); stage.className = 'dnui-viewer-stage';
    // Each photo's picture is there only while it's showing or near: all of
    // them at once (every photo on the site, in a grid of them) is more
    // than a browser has room for.
    var sources = [];
    var slides = items.map(function (item) {
      var f = document.createElement('figure');
      var image = document.createElement('img');
      var original = imageOf(item);
      var src = original.currentSrc || original.src, source = { src: src, full: '' };
      image.alt = original.alt || '';
      sources.push(source);
      // (Shown at once as the page has it; the full-size one swapped in
      // once it's read, for the photo showing and the ones beside it.)
      var full = fullOf(original, item);
      if (full && full !== src) {
        source.full = full;
        // (At the size the full one will be, so it doesn't grow then. A
        // copy narrower than the width asked of the photo service is the
        // whole picture already: by more than the pixel or two a wide one's
        // is rounded down by.)
        var asked = /^https:\/\/cdn\.micro\.blog\/photos\/(\d+)x?\//.exec(src);
        if (asked && original.complete && original.naturalWidth && original.naturalWidth < +asked[1] * .98) source.full = '';
        else f.className = 'dnui-fit';
      }
      f.appendChild(image);
      stage.appendChild(f);
      return f;
    });
    // Close at the top; previous, play and next together at the bottom,
    // clear of the photo, the same on a phone as on a desktop.
    var close = iconButton('dnui-viewer-close', 'Close', 'close');
    var prev = iconButton('dnui-viewer-prev', 'Previous photo', 'prev');
    var next = iconButton('dnui-viewer-next', 'Next photo', 'next');
    var play = iconButton('dnui-viewer-play', 'Play', 'play');
    var bar = document.createElement('div'); bar.className = 'dnui-viewer-bar';
    var count = document.createElement('span'); count.className = 'dnui-viewer-count';
    var caption = document.createElement('span'); caption.className = 'dnui-viewer-caption';
    var controls = document.createElement('div'); controls.className = 'dnui-viewer-controls';
    controls.appendChild(prev); controls.appendChild(play); controls.appendChild(next);
    // A photo that links to its page (a post's, in a grid of every photo):
    // the way there, closing the viewer first.
    var open = document.createElement('a'); open.className = 'dnui-viewer-open'; open.hidden = true;
    open.innerHTML = 'Open <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M6 3.5h6.5V10M12.2 3.8 3.5 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    bar.appendChild(count); bar.appendChild(caption); bar.appendChild(controls); bar.appendChild(open);
    if (slides.length < 2) controls.style.visibility = 'hidden';
    viewer.appendChild(stage); viewer.appendChild(bar); viewer.appendChild(close);
    document.body.appendChild(viewer);
    // The page goes black behind it too: Safari colours the strips under
    // its bars from the page, and the page behind doesn't scroll.
    document.documentElement.classList.add('dnui-viewing');
    var before = document.activeElement;
    function fill(k) {
      var im = slides[k] && slides[k].querySelector('img');
      if (im && !im.getAttribute('src')) im.src = sources[k].src;
    }
    // Far from the one showing: an empty picture in its place again.
    function empty(k) {
      var f = slides[k], im = f.querySelector('img');
      if (!im || !im.getAttribute('src') || f.dnuiMove || f === p.shown) return;
      var bare = document.createElement('img');
      bare.alt = im.alt;
      f.replaceChild(bare, im);
      sources[k].sharp = false;
    }
    function sharpen(k) {
      if (!slides[k] || !sources[k].full || sources[k].sharp) return;
      fill(k);
      var im = slides[k].querySelector('img'), url = sources[k].full, big = new Image();
      sources[k].sharp = true;
      // Put in its place already decoded, the same size, and never while
      // the photo's coming in: it only gets sharper.
      function swap() {
        var f = im.parentNode;
        if (!f) return;
        if (f.dnuiMove) { f.dnuiThen = swap; return; }
        // (Not from under a finger: its touch would end there.)
        if (down().length) { waiting.push(swap); return; }
        if (im.getAnimations && im.getAnimations().length) { im.src = url; return; }
        big.alt = im.alt; big.className = im.className; big.style.cssText = im.style.cssText; big.dnuiDecoded = big.src;
        f.replaceChild(big, im);
      }
      big.onload = function () { (big.decode ? big.decode() : Promise.resolve()).then(swap, swap); };
      big.src = url;
    }
    var zoom = { s: 1, x: 0, y: 0 }, waiting = [], at = -1;
    var p = player(g, function () { return slides; }, function (n) {
      var many = slides.length;
      // On to another: the one zoomed goes back to its size as it leaves.
      if (n !== at) {
        var old = zoom.s !== 1 && slides[at] && slides[at].querySelector('img');
        zoom = { s: 1, x: 0, y: 0 };
        hold = null;
        if (old) place(old, true);
        at = n;
      }
      sharpen(n); sharpen(n + 1); sharpen(n - 1);
      [n + 1, n - 1].forEach(function (k) { k = (k + many) % many; if (k !== n) { fill(k); drawable(slides[k], function () {}); } });
      for (var k = 0; k < many; k++) { var off = Math.abs(k - n); if (Math.min(off, many - off) > 2) empty(k); }
      count.textContent = (n + 1) + ' / ' + slides.length;
      caption.textContent = captionOf(items[n]);
      var to = pageLinkOf(items[n]);
      open.hidden = !to;
      if (to) { open.href = to.href; open.setAttribute('aria-label', 'Open ' + (captionOf(items[n]) || 'its page')); }
      play.innerHTML = icons[p.playing ? 'pause' : 'play'];
      play.setAttribute('aria-label', p.playing ? 'Pause' : 'Play');
    });
    // Back closes it, as on a phone, and leaves the page where it was: it
    // has a place in the history of its own, taken back off when it's
    // closed another way.
    var marked = false;
    try { history.pushState(Object.assign({}, history.state, { dnuiViewer: true }), ''); marked = true; } catch (_) {}
    function popped() { marked = false; shut(); }
    window.addEventListener('popstate', popped);
    function shut() {
      if (!viewer.isConnected) return;
      window.removeEventListener('popstate', popped);
      window.removeEventListener('resize', turned);
      if (coarse) { view.removeEventListener('resize', fit); view.removeEventListener('scroll', fit); }
      if (marked) { marked = false; history.back(); }
      p.playing = false;
      running = running.filter(function (r) { return r.p !== p; });
      clearTimeout(p.timer);
      document.removeEventListener('keydown', keys, true);
      if (document.fullscreenElement === viewer && document.exitFullscreen) document.exitFullscreen().catch(function () {});
      viewer.remove();
      document.documentElement.classList.remove('dnui-viewing');
      if (before && before.focus) before.focus({ preventScroll: true });
    }
    function keys(e) {
      if (e.key === 'Escape') { e.preventDefault(); shut(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); p.go(p.index + 1, 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); p.go(p.index - 1, -1); }
      else if (e.key === ' ') { e.preventDefault(); p.play(!p.playing); }
    }
    document.addEventListener('keydown', keys, true);
    close.onclick = shut;
    // To the photo's page as its own link goes (the site's card swap), once
    // the viewer's place in history is taken back off.
    open.onclick = function (e) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var link = pageLinkOf(items[p.index]);
      if (!link) return;
      e.preventDefault();
      var wasMarked = marked;
      // (Not in the page yet, one further on than it has come: in, then.)
      function follow() { if (!link.isConnected) more(g, p.index + 1 - photos(g).length); link.click(); }
      if (wasMarked) {
        window.addEventListener('popstate', function once() { window.removeEventListener('popstate', once); setTimeout(follow, 0); });
        shut();
      } else { shut(); follow(); }
    };
    prev.onclick = function () { p.go(p.index - 1, -1); };
    next.onclick = function () { p.go(p.index + 1, 1); };
    play.onclick = function () { p.play(!p.playing); };
    p.fill = fill;
    // Fingers: a swipe steps; two zoom the photo, the place between them
    // staying under them, as a phone's own photos do; one moves it about
    // once it's zoomed, and two quick taps zoom to a place and back. (A
    // mouse swipes only.)
    // A page already pinched in, on a phone: the viewer is fitted to what's
    // on screen, its buttons with it. With a mouse or trackpad the browser's
    // own zoom is left alone: it's the way back out.
    var view = window.visualViewport, coarse = !!view && matchMedia('(pointer: coarse)').matches;
    function fit() {
      if (!viewer.isConnected) return;
      // (Safari's scale is an old one at times, just after a pinch; its width
      // is right.)
      var st = viewer.style, by = view.scale, wide = document.documentElement.clientWidth / (view.width || 1);
      if (Math.abs(by / wide - 1) > .02) by = wide;
      var near = by > 1.02;
      st.right = st.bottom = near ? 'auto' : '';
      st.left = near ? view.offsetLeft + 'px' : ''; st.top = near ? view.offsetTop + 'px' : '';
      st.width = near ? view.width * by + 'px' : ''; st.height = near ? view.height * by + 'px' : '';
      st.transformOrigin = near ? '0 0' : ''; st.transform = near ? 'scale(' + 1 / by + ')' : '';
      // (Black past its edges too, under the browser's see-through bars.)
      st.boxShadow = near ? '0 0 0 100vmax #000' : '';
    }
    if (coarse) { fit(); setTimeout(fit, 400); view.addEventListener('resize', fit); view.addEventListener('scroll', fit); }
    if (!view || coarse || view.scale < 1.02) viewer.classList.add('dnui-zooms');
    // How large the viewer's pixel is on the page (smaller, fitted so).
    function unit() { return stage.getBoundingClientRect().width / (stage.clientWidth || 1) || 1; }
    // The photo's zoom: its scale, and how far its middle is from the stage's.
    var fingers = {}, hold = null, used = false, lastTap = null;
    function down() { return Object.keys(fingers).map(function (k) { return fingers[k]; }); }
    function shownPicture() { return p.shown && p.shown.querySelector('img'); }
    // Where it is at this moment, gliding or zooming slowly by itself: it's
    // caught there.
    function grab(im) {
      var m = null;
      try { m = new DOMMatrix(getComputedStyle(im).transform); } catch (_) {}
      if (im.getAnimations) im.getAnimations().forEach(function (a) { a.cancel(); });
      if (m) zoom = { s: m.a || 1, x: m.e, y: m.f };
      place(im, false);
    }
    function place(im, ease) {
      im.style.transition = ease && !reduce ? 'transform .42s cubic-bezier(.2,.8,.3,1)' : 'none';
      im.style.transformOrigin = '50% 50%';
      // (Under a finger it's on the GPU, to keep up. At rest it isn't: Safari
      // would go on enlarging what it drew at the size of the screen, not
      // draw the detail there is to see.)
      var to = zoom.x + 'px,' + zoom.y + 'px';
      im.style.transform = zoom.s === 1 && !zoom.x && !zoom.y ? '' : (ease ? 'translate(' + to + ')' : 'translate3d(' + to + ',0)') + ' scale(' + zoom.s + ')';
    }
    // The picture's own size on the stage (fitted inside its element).
    function sizeOf(im) {
      var w = im.offsetWidth, h = im.offsetHeight, ratio = im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : w / (h || 1);
      return w > h * ratio ? { w: h * ratio, h: h } : { w: w, h: w / ratio };
    }
    // How far it may be moved each way at a scale: to its edges, no further.
    function roomOf(im, s) {
      var size = sizeOf(im);
      return { x: Math.max(0, (size.w * s - stage.clientWidth) / 2), y: Math.max(0, (size.h * s - stage.clientHeight) / 2) };
    }
    // As far in as four times, or its own pixels if it has more.
    function mostOf(im) { return Math.min(10, Math.max(4, im.naturalWidth / (sizeOf(im).w || 1))); }
    function within(v, most) { return Math.max(-most, Math.min(most, v)); }
    // Past its edge it follows more and more reluctantly.
    function stretch(v, most) { var over = Math.abs(v) - most; return over <= 0 ? v : (v < 0 ? -1 : 1) * (most + over * .35); }
    // At scale s, what was at `from` (from the stage's middle) now at `to`.
    function about(was, s, from, to) { var k = s / was.s; return { s: s, x: to.x - (from.x - was.x) * k, y: to.y - (from.y - was.y) * k }; }
    function middle(list) {
      var box = stage.getBoundingClientRect(), n = list.length, x = 0, y = 0;
      list.forEach(function (f) { x += f.x / n; y += f.y / n; });
      return { x: (x - box.left - box.width / 2) / unit(), y: (y - box.top - box.height / 2) / unit() };
    }
    function apart(list) { return Math.max(1, Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y)); }
    // What the fingers now down start from.
    function begin() {
      var list = down().slice(0, 2), im = shownPicture();
      hold = null;
      if (!im || !list.length) return;
      var at = middle(list), room = roomOf(im, zoom.s);
      hold = { im: im, n: list.length, at: at, now: at, gap: list.length > 1 ? apart(list) : 0, was: zoom,
               left: zoom.x >= room.x - 1, right: zoom.x <= 1 - room.x, vx: 0, vy: 0, t: performance.now() };
    }
    // Let go: back inside its limits, gliding on a little from a flick.
    function settle(glide) {
      var im = shownPicture();
      if (!im) return;
      var s = Math.max(1, Math.min(mostOf(im), zoom.s)), at = hold ? hold.now : { x: 0, y: 0 };
      if (s < 1.05) s = 1;
      if (s !== zoom.s) zoom = about(zoom, s, at, at);
      var room = roomOf(im, s), on = glide && hold ? 160 : 0;
      zoom = { s: s, x: within(zoom.x + (on && hold.vx * on), room.x), y: within(zoom.y + (on && hold.vy * on), room.y) };
      place(im, true);
    }
    stage.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var touch = e.pointerType !== 'mouse' && viewer.classList.contains('dnui-zooms'), im = shownPicture();
      // (A new touch: any it never heard the end of are over.)
      if (e.isPrimary) { fingers = {}; used = false; }
      fingers[e.pointerId] = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), touch: touch };
      if (!touch || !im) return;
      if (down().length === 2) {
        used = true;
        if (p.playing) p.play(false);
        grab(im);
        im.style.willChange = 'transform';
      } else if (zoom.s > 1) grab(im);
      begin();
    });
    stage.addEventListener('pointermove', function (e) {
      var f = fingers[e.pointerId];
      if (!f) return;
      f.x = e.clientX; f.y = e.clientY;
      if (!f.touch || !hold || !hold.im.isConnected) return;
      var list = down().slice(0, 2), at = middle(list), t = performance.now();
      if (hold.n === 2) {
        var most = mostOf(hold.im), s = hold.was.s * apart(list) / hold.gap;
        s = s < 1 ? Math.sqrt(s) : s > most ? most * Math.pow(s / most, .3) : s;
        zoom = about(hold.was, s, hold.at, at);
      } else if (zoom.s > 1) {
        var room = roomOf(hold.im, zoom.s), dt = Math.max(1, t - hold.t);
        hold.vx = hold.vx * .4 + (at.x - hold.now.x) / dt * .6;
        hold.vy = hold.vy * .4 + (at.y - hold.now.y) / dt * .6;
        zoom = { s: zoom.s, x: stretch(hold.was.x + at.x - hold.at.x, room.x), y: stretch(hold.was.y + at.y - hold.at.y, room.y) };
      } else { hold.now = at; return; }
      hold.now = at; hold.t = t;
      place(hold.im, false);
    });
    function lift(e) {
      var f = fingers[e.pointerId];
      if (!f) return;
      delete fingers[e.pointerId];
      if (down().length) {
        // (One of two lifted: the other carries on from here.)
        if (hold) begin();
        return;
      }
      var t = performance.now(), dx = (e.clientX - f.x0) / unit(), dy = (e.clientY - f.y0) / unit(), over = e.type === 'pointercancel', h = hold, im = shownPicture();
      var tap = f.touch && !over && !used && t - f.t < 300 && Math.hypot(dx, dy) < 12, near = lastTap;
      lastTap = tap ? { x: e.clientX, y: e.clientY, t: t } : null;
      if (im) im.style.willChange = '';
      if (tap && near && im && t - near.t < 350 && Math.hypot(near.x - e.clientX, near.y - e.clientY) / unit() < 40) {
        lastTap = null;
        if (p.playing) p.play(false);
        grab(im);
        var at = middle([{ x: e.clientX, y: e.clientY }]);
        zoom = zoom.s > 1.05 ? { s: 1, x: 0, y: 0 } : about(zoom, Math.min(mostOf(im), 2.5), at, at);
        hold = null;
        settle(false);
      } else if (zoom.s !== 1 || used) {
        // Zoomed, a swipe goes on to the next photo only from its edge.
        if (h && !used && !over && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && (dx < 0 ? h.right : h.left)) p.go(p.index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
        else settle(!used && !over && h && t - h.t < 80);
      } else if (!over && Math.abs(dx) > 40) p.go(p.index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
      hold = null;
      // (Sharper pictures that waited for the fingers.)
      waiting.splice(0).forEach(function (fn) { fn(); });
    }
    stage.addEventListener('pointerup', lift);
    stage.addEventListener('pointercancel', lift);
    function turned() {
      if (!viewer.isConnected) { window.removeEventListener('resize', turned); return; }
      if (zoom.s > 1 && !hold) settle(false);
    }
    window.addEventListener('resize', turned);
    p.go(start, 1);
    p.play(playing);
    // The viewer takes focus (Tab reaches its controls), so opening it with
    // a click or a tap shows no focus ring on a button.
    viewer.tabIndex = -1;
    viewer.focus({ preventScroll: true });
    if (playing && viewer.requestFullscreen) viewer.requestFullscreen().catch(function () {});
    viewer.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && !viewer.isConnected) shut(); });
  }

  function slideshow(g) {
    g.classList.add('dnui-ready');
    var dots = document.createElement('div');
    dots.className = 'dnui-gallery-ui dnui-gallery-dots';
    var p = player(g, function () { return photos(g); }, function (n, list) {
      if (g.hasAttribute('data-dnui-controls')) {
        if (dots.children.length !== list.length) {
          dots.textContent = '';
          list.forEach(function (_, i) {
            var d = document.createElement('button');
            d.type = 'button'; d.setAttribute('aria-label', 'Photo ' + (i + 1));
            d.onclick = function () { p.go(i); };
            dots.appendChild(d);
          });
        }
        each(dots.children, function (d, i) { d.setAttribute('aria-current', i === n ? 'true' : 'false'); });
      }
    });
    if (g.hasAttribute('data-dnui-controls')) {
      var prev = button('dnui-gallery-arrow dnui-prev', 'Previous photo', '‹');
      var next = button('dnui-gallery-arrow dnui-next', 'Next photo', '›');
      prev.onclick = function () { p.go(p.index - 1, -1); };
      next.onclick = function () { p.go(p.index + 1, 1); };
      g.appendChild(prev); g.appendChild(next); g.appendChild(dots);
    }
    // Hovering or focusing pauses; leaving carries on.
    var auto = g.hasAttribute('data-dnui-autoplay');
    g.addEventListener('mouseenter', function () { if (p.playing) { clearTimeout(p.timer); } });
    g.addEventListener('mouseleave', function () { if (p.playing) p.schedule(); });
    function begin() { if (p.index < 0 && photos(g).length) { p.go(0, 1); p.play(auto); } }
    begin();
    // Photos filled in later (live data) start it then.
    if (window.MutationObserver) new MutationObserver(function () { begin(); if (p.index >= photos(g).length) p.go(0, 1); })
      .observe(g, { childList: true });
  }

  // A box around a gallery that scrolls, for controls that shouldn't.
  function holderOf(g) {
    var holder = document.createElement('div');
    holder.style.position = 'relative';
    g.parentNode.insertBefore(holder, g);
    holder.appendChild(g);
    return holder;
  }

  function carousel(g) {
    if (!g.hasAttribute('data-dnui-controls')) return;
    var prev = button('dnui-gallery-arrow dnui-prev', 'Previous photos', '‹');
    var next = button('dnui-gallery-arrow dnui-next', 'Next photos', '›');
    var holder = holderOf(g);
    prev.onclick = function () { g.scrollBy({ left: -g.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); };
    next.onclick = function () { g.scrollBy({ left: g.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); };
    holder.appendChild(prev); holder.appendChild(next);
  }

  // A flow: the photo in the middle is the current one. The CSS turns the
  // others as the row scrolls (or, without scroll-linked animations, as
  // the classes here change); this steps it with the keys, the wheel, a
  // drag or a click on a neighbour, and can play it.
  function flow(g) {
    var turning = !reduce && !(window.CSS && CSS.supports && CSS.supports('animation-timeline', 'view()'));
    g.classList.add('dnui-flow-ready');
    if (turning) g.classList.add('dnui-flow-3d');
    if (!g.hasAttribute('tabindex')) g.tabIndex = 0;
    if (!g.hasAttribute('aria-roledescription')) g.setAttribute('aria-roledescription', 'carousel');
    var holder = holderOf(g);
    var f = { index: -1, holder: holder };
    function nearest() {
      var list = photos(g), middle = g.scrollLeft + g.clientWidth / 2, best = 0, distance = Infinity;
      list.forEach(function (item, i) {
        var d = Math.abs(item.offsetLeft + item.offsetWidth / 2 - middle);
        if (d < distance) { distance = d; best = i; }
      });
      return best;
    }
    function mark(n) {
      var list = photos(g);
      if (!list.length) { f.index = -1; return; }
      f.index = n = Math.max(0, Math.min(n, list.length - 1));
      list.forEach(function (item, i) {
        item.classList.toggle('dnui-current', i === n);
        item.classList.toggle('dnui-before', i < n);
        item.classList.toggle('dnui-after', i > n);
        if (i === n) item.setAttribute('aria-current', 'true'); else item.removeAttribute('aria-current');
        if (turning) item.style.zIndex = String(1000 - Math.abs(i - n));
      });
    }
    f.go = function (n, instant) {
      var list = photos(g);
      if (!list.length) return;
      n = Math.max(0, Math.min(n, list.length - 1));
      var item = list[n];
      // Until it gets there, the photos it passes don't become current.
      target = n;
      clearTimeout(targetTimer);
      targetTimer = setTimeout(function () { target = -1; mark(nearest()); }, 1000);
      g.scrollTo({ left: item.offsetLeft + item.offsetWidth / 2 - g.clientWidth / 2, behavior: instant || reduce ? 'auto' : 'smooth' });
      mark(n);
    };
    var frame = 0, target = -1, targetTimer = null;
    g.addEventListener('scroll', function () {
      if (frame || drag) return;
      frame = requestAnimationFrame(function () {
        frame = 0;
        var n = nearest();
        if (target >= 0) { if (n !== target) return; target = -1; }
        mark(n);
      });
    }, { passive: true });
    g.addEventListener('touchstart', function () { target = -1; }, { passive: true });
    g.addEventListener('keydown', function (e) {
      if (e.target !== g) return;
      var n = { ArrowRight: f.index + 1, ArrowLeft: f.index - 1, Home: 0, End: photos(g).length - 1 }[e.key];
      if (n !== undefined) { e.preventDefault(); f.go(n); }
      else if ((e.key === 'Enter' || e.key === ' ') && g.hasAttribute('data-dnui-lightbox') && f.index >= 0) {
        e.preventDefault(); openViewer(g, f.index, false);
      }
    });
    // An up-and-down wheel turns it a photo at a time, as Cover Flow's did;
    // sideways (a trackpad) scrolls it as is. At either end the page scrolls.
    var wheel = 0, wheelAt = 0;
    g.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY) || e.ctrlKey) return;
      var step = e.deltaY > 0 ? 1 : -1, n = f.index + step;
      if (n < 0 || n >= photos(g).length) return;
      e.preventDefault();
      wheel += e.deltaY * (e.deltaMode === 1 ? 30 : 1);
      var now = Date.now();
      if (Math.abs(wheel) >= 40 && now - wheelAt > 120) { wheel = 0; wheelAt = now; f.go(n); }
    }, { passive: false });
    // A finger scrolls it already; a mouse drags it.
    var drag = null, dragged = false;
    g.addEventListener('dragstart', function (e) { e.preventDefault(); });
    g.addEventListener('pointerdown', function (e) {
      dragged = false;
      target = -1;
      if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, left: g.scrollLeft, id: e.pointerId };
    });
    g.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (!dragged && Math.abs(dx) > 5) {
        dragged = true;
        g.classList.add('dnui-dragging');
        try { g.setPointerCapture(drag.id); } catch (_) {}
      }
      if (dragged) { g.scrollLeft = drag.left - dx; mark(nearest()); }
    });
    function release() {
      if (!drag) return;
      drag = null;
      if (dragged) { g.classList.remove('dnui-dragging'); f.go(nearest()); }
    }
    g.addEventListener('pointerup', release);
    g.addEventListener('pointercancel', release);
    // A click on a neighbour turns it to the front (a click on the front
    // one opens it, if the gallery opens full screen).
    g.addEventListener('click', function (e) {
      if (dragged) { dragged = false; e.preventDefault(); e.stopImmediatePropagation(); return; }
      var list = photos(g);
      for (var i = 0; i < list.length; i++) {
        if (list[i].contains(e.target)) {
          if (i !== f.index) { e.preventDefault(); e.stopImmediatePropagation(); f.go(i); }
          return;
        }
      }
    });
    if (g.hasAttribute('data-dnui-controls')) {
      var prev = button('dnui-gallery-arrow dnui-prev', 'Previous photo', '‹');
      var next = button('dnui-gallery-arrow dnui-next', 'Next photo', '›');
      prev.onclick = function () { f.go(f.index - 1); };
      next.onclick = function () { f.go(f.index + 1); };
      holder.appendChild(prev); holder.appendChild(next);
    }
    // Playing steps along by itself, back to the start after the last;
    // hovering or focusing pauses it.
    if (g.hasAttribute('data-dnui-autoplay') && !reduce) {
      var seconds = parseFloat(setting(g, 'interval', '5')) || 5, timer = null, paused = false;
      var tick = function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          // (Its page gone: over.)
          if (!g.isConnected) return;
          if (!paused) { var count = photos(g).length; if (count) f.go(f.index + 1 >= count ? 0 : f.index + 1); }
          tick();
        }, seconds * 1000);
      };
      holder.addEventListener('mouseenter', function () { paused = true; });
      holder.addEventListener('mouseleave', function () { paused = false; });
      g.addEventListener('focus', function () { paused = true; });
      g.addEventListener('blur', function () { paused = false; });
      tick();
    }
    mark(nearest());
    // Photos filled in later (live data) take their places.
    if (window.MutationObserver) new MutationObserver(function () { mark(nearest()); }).observe(g, { childList: true });
    return f;
  }

  function setUp(g) {
    var layout = g.getAttribute('data-dnui-gallery');
    var ui = g;
    if (layout === 'slideshow') slideshow(g);
    else if (layout === 'carousel') carousel(g);
    else if (layout === 'flow') ui = flow(g).holder;
    else if (layout === 'justified') justify(g);
    arrivals(g);
    if (g.hasAttribute('data-dnui-play')) {
      var play = button('dnui-gallery-play', 'Play the photos full screen', '▶ Play');
      play.onclick = function () { openViewer(g, 0, true); };
      ui.appendChild(play);
    }
    if (g.hasAttribute('data-dnui-lightbox')) {
      // (A photo that links to its page opens full screen too; with a
      // modifier key, or the middle button, its link goes as links do.)
      g.addEventListener('click', function (e) {
        var image = e.target.closest && e.target.closest('img');
        if (!image || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var items = photos(g);
        for (var i = 0; i < items.length; i++) if (items[i] === image || items[i].contains(image)) { e.preventDefault(); openViewer(g, i, false); return; }
      });
    }
  }
  // Pictures in writing (a post's photos): on a block with the lightbox
  // attribute that isn't a gallery, a click on a picture shows it full
  // screen, with the others in the same part (the attribute's value, a
  // selector such as "li" for each post in a list, or the whole block).
  // Not small pictures (icons, avatars), and not ones that link elsewhere.
  function pictures(scope) {
    return Array.prototype.filter.call(scope.querySelectorAll('img'), function (img) {
      if (img.closest('.dnui-lite,[data-dnui-gallery]')) return false;
      var a = img.closest('a');
      if (a && !/\.(jpe?g|png|gif|webp|avif|heic)(\?|$)/i.test(a.getAttribute('href') || '')) return false;
      return (img.naturalWidth || img.width) >= 160 || !img.complete;
    });
  }
  document.addEventListener('click', function (e) {
    var img = e.target.closest && e.target.closest('img');
    var block = img && img.closest('[data-dnui-lightbox]:not([data-dnui-gallery])');
    if (!block) return;
    var part = block.getAttribute('data-dnui-lightbox'), scope = (part && img.closest(part)) || block;
    if (!block.contains(scope)) scope = block;
    var list = pictures(scope), n = list.indexOf(img);
    if (n < 0) return;
    e.preventDefault();
    openViewer(scope, n, false, list);
  });

  // Photos coming in: those in a grid or rows, as they're reached.
  var turn = 0, scrolledTo = window.scrollY, scrolledAt = 0, rushUntil = 0;
  window.addEventListener('scroll', function () {
    var t = Date.now(), y = window.scrollY;
    if (scrolledAt && t > scrolledAt && Math.abs(y - scrolledTo) / (t - scrolledAt) > 1.2) rushUntil = t + 300;
    scrolledTo = y; scrolledAt = t;
  }, { passive: true });
  function appear(tile) {
    var im = imageOf(tile);
    function show() {
      if (!im.classList.contains('dnui-unseen')) return;
      if (Date.now() < rushUntil) { im.classList.remove('dnui-unseen', 'dnui-settling'); tile.classList.remove('dnui-tile-waiting'); return; }
      // (Those that come together follow one another, only just.)
      var now = Date.now(), wait = Math.max(0, Math.min(turn - now, 240));
      turn = Math.max(turn, now) + 40;
      im.style.animationDelay = wait ? wait + 'ms' : '';
      im.classList.remove('dnui-unseen');
      im.classList.add('dnui-appearing');
      setTimeout(function () { im.classList.remove('dnui-appearing'); im.style.animationDelay = ''; tile.classList.remove('dnui-tile-waiting'); }, wait + 800);
    }
    function there() { return im.complete && im.naturalWidth > 0; }
    (function go() {
      if (!there()) {
        // (Failed before it was asked after: there's no more to wait for.)
        if (im.complete && im.getAttribute('src')) { show(); return; }
        im.addEventListener('load', go, { once: true });
        im.addEventListener('error', show, { once: true });
        return;
      }
      if (Date.now() < rushUntil) { show(); return; }
      // (A browser that never says it's decoded doesn't keep it.)
      setTimeout(function () { if (there()) show(); }, 1500);
      // (Not decoded after all: a sharper copy took its place meanwhile.)
      (im.decode ? im.decode() : Promise.resolve()).then(show, function () { if (there()) show(); else go(); });
    })();
  }
  function arrivals(g) {
    if (!window.IntersectionObserver || g.hasAttribute('data-dnui-reveal') || !/^(grid|justified)$/.test(g.getAttribute('data-dnui-gallery'))) return;
    if (!g.dnuiSeen) {
      g.dnuiSeen = new IntersectionObserver(function (list, seen) {
        list.forEach(function (e) { if (e.isIntersecting) { seen.unobserve(e.target); appear(e.target); } });
      }, { rootMargin: '0px 0px 6% 0px' });
      // Read ahead of the scroll, and the sharper copies where they're
      // needed; the last of them near, more.
      g.dnuiNear = new IntersectionObserver(function (list) {
        list.forEach(function (e) {
          var tile = e.target, im = imageOf(tile);
          tile.dnuiClose = e.isIntersecting;
          if (!e.isIntersecting || !im) return;
          if (im.loading === 'lazy' && !im.complete) im.loading = 'eager';
          if (!g.dnuiMorph && g.getAttribute('data-dnui-gallery') === 'justified') sharpen(tile);
          if (tile === g.dnuiLast) more(g);
        });
      }, { rootMargin: '150% 0px 150% 0px' });
    }
    var all = photos(g);
    g.dnuiLast = all[all.length - 1];
    all.forEach(function (tile) {
      var im = imageOf(tile);
      if (tile.dnuiTile || !im) return;
      tile.dnuiTile = true;
      // (One that's there already is simply there.)
      if (!(im.complete && im.naturalWidth)) { im.classList.add('dnui-unseen'); tile.classList.add('dnui-tile-waiting'); g.dnuiSeen.observe(tile); }
      g.dnuiNear.observe(tile);
    });
  }

  // The photos still to come.
  function rest(g) {
    var t = Array.prototype.filter.call(g.children, function (c) { return c.tagName === 'TEMPLATE' && c.hasAttribute('data-dnui-more'); })[0];
    return t && t.content ? t : null;
  }
  function everything(g) { var t = rest(g); return photos(g).concat(t ? photos(t.content) : []); }
  // Some more of them (`count`: that many, at once). In rows their shapes
  // are found first, so the rows they make are the ones that stay.
  function more(g, count) {
    var t = rest(g);
    if (!t || (g.dnuiAdding && !count)) return;
    var list = photos(t.content), some = list.slice(0, count || 40), ready = false;
    g.dnuiAdding = true;
    function put() {
      if (ready) return;
      ready = true;
      g.dnuiAdding = false;
      if (g.dnuiMorph) { g.dnuiMorph.after.push(function () { more(g, count); }); return; }
      some.forEach(function (tile) { if (tile.parentNode === t.content) g.insertBefore(tile, t); });
      if (!photos(t.content).length) t.remove();
      if (g.dnuiShape && g.getAttribute('data-dnui-gallery') === 'justified') g.dnuiShape();
      arrivals(g);
      try { history.replaceState(Object.assign({}, history.state, { dnuiPhotos: photos(g).length }), ''); } catch (_) {}
      if (g.getAttribute('data-dnui-gallery') === 'justified') unshaped(list.slice(some.length, some.length + 40), null);
    }
    var left = count || g.getAttribute('data-dnui-gallery') !== 'justified' ? 0 : unshaped(some, function () { if (!--left) put(); });
    if (!left) put(); else setTimeout(put, 1500);
  }
  // Asks for the shapes of photos that aren't in the page yet; how many.
  function unshaped(list, found) {
    var ask = list.map(imageOf).filter(function (im) { return im && service.test(im.getAttribute('src') || '') && !shapeOf(im); });
    if (ask.length) probe(ask, found, true);
    return ask.length;
  }
  // Back (or reloaded): as many as there were, so many at a time as they
  // came, for the same rows.
  function restore(g) {
    var n = (history.state || {}).dnuiPhotos, have = n && rest(g) ? photos(g).length : 0;
    for (; have && have < n && rest(g); have = photos(g).length) more(g, Math.min(40, n - have));
  }
  // Justified rows: each photo's shape, as --dnui-shape on it.
  var shapes = {}, service = /^(https:\/\/(?:cdn\.)?micro\.blog\/photos\/)(\d+)(x?\/)/;
  function shapeOf(im) {
    var w = +im.getAttribute('width'), h = +im.getAttribute('height');
    if (w > 0 && h > 0) return w / h;
    if (im.complete && im.naturalWidth && im.naturalHeight) return im.naturalWidth / im.naturalHeight;
    return shapes[im.getAttribute('src')] || 0;
  }
  // The ones that don't say: from a copy 60 pixels wide, a couple of
  // kilobytes each, not the photos themselves (hundreds, on a page of them).
  // Once the page has loaded, a few at a time, and not waited for long: the
  // service makes a copy when it's first asked for, and now and then stalls.
  var asking = [], busy = 0;
  // (`ahead`: of photos not in the page yet, about to be.)
  function probe(list, found, ahead) {
    list.forEach(function (im) {
      var src = im.getAttribute('src') || '';
      if (service.test(src) && !shapeOf(im)) asking.push({ im: im, src: src, found: found, ahead: ahead });
    });
    if (document.readyState === 'complete') ask(); else window.addEventListener('load', ask, { once: true });
  }
  function ask() {
    while (busy < 8 && asking.length) (function (one) {
      // (Its page gone, or known by now: the photo itself came first.)
      if ((!one.im.isConnected && !one.ahead) || shapes[one.src]) { if (one.found) one.found(); return; }
      var small = new Image(), late = setTimeout(done, 6000);
      busy++;
      function done() {
        if (!small) return;
        if (small.naturalHeight) shapes[one.src] = small.naturalWidth / small.naturalHeight;
        small.onload = small.onerror = null;
        if (!small.complete) small.src = '';
        small = null;
        clearTimeout(late);
        busy--;
        if (one.found) one.found();
        ask();
      }
      small.onload = small.onerror = done;
      small.src = one.src.replace(service, '$160$3');
    })(asking.shift());
  }
  function justify(g) {
    if (g.getAttribute('data-dnui-gallery') !== 'justified') return;
    var due = 0;
    // The shapes known by now; the photos still without one.
    function put() {
      due = 0;
      if (!g.isConnected) return [];
      var items = photos(g), unknown = [], first = -1, held = null, was = 0, had = g.dnuiRows ? g.dnuiLaid : 0;
      var now = items.map(function (item, i) {
        var im = imageOf(item), r = im ? shapeOf(im) : 0;
        if (im && !r) unknown.push(im);
        // (A panorama or a long screenshot, within reason.)
        r = r ? String(Math.round(Math.max(.4, Math.min(5, r)) * 1000) / 1000) : '';
        if (first < 0 && r !== item.style.getPropertyValue('--dnui-shape')) first = i;
        return r;
      });
      if (had < items.length && (first < 0 || first > had)) first = had;
      if (first < 0 && g.dnuiRows) return unknown;
      g.dnuiLaid = items.length;
      // (The photo at the top of the window stays there as those above it
      // take their shapes. Not as the view is first laid out: whoever opens
      // the page, or comes back to it, says where it's scrolled to.)
      if (scrollY > 0 && g.dnuiRows) items.some(function (i) { was = i.getBoundingClientRect().top; if (was >= 0) held = i; return !!held; });
      now.forEach(function (r, i) { if (r) items[i].style.setProperty('--dnui-shape', r); });
      rows(g, items, first);
      if (held) {
        var moved = held.getBoundingClientRect().top - was;
        if (Math.abs(moved) > 1) scrollBy({ top: moved, left: 0, behavior: 'instant' });
      }
      sharper(g, items);
      return unknown;
    }
    // (Several together, not a shuffle for each.)
    function soon() { if (!due) due = setTimeout(put, 350); }
    g.dnuiShape = function () { var still = put(); if (still.length) probe(still, soon); };
    g.dnuiRows = null;
    var unknown = put();
    if (unknown.length) {
      probe(unknown, soon);
      // Or the picture itself says, once it's there.
      if (!g.dnuiShapes) {
        g.dnuiShapes = true;
        g.addEventListener('load', function () { if (g.getAttribute('data-dnui-gallery') === 'justified') soon(); }, true);
      }
    }
    if (!g.dnuiSized && window.ResizeObserver) {
      var wide = g.clientWidth, still = 0;
      (g.dnuiSized = new ResizeObserver(function () {
        if (g.clientWidth === wide || g.getAttribute('data-dnui-gallery') !== 'justified') return;
        wide = g.clientWidth;
        requestAnimationFrame(function () { rows(g, photos(g)); });
        clearTimeout(still);
        still = setTimeout(function () { if (g.isConnected && g.getAttribute('data-dnui-gallery') === 'justified') sharper(g, photos(g)); }, 200);
      })).observe(g);
    }
  }
  // Where the rows break: of all the ways, the one whose rows are nearest
  // the height asked for, all together. Each photo's share of its row is
  // then its width (a hair under, for the rest to grow into), so they scale
  // with the window between one set of breaks and the next. (`from`: the
  // first photo whose shape is new; the rows before its own stay.)
  var lastRows = null;
  function rows(g, items, from) {
    var css = getComputedStyle(g), across = parseFloat(css.getPropertyValue('--dnui-columns')) || 3, gap = parseFloat(css.columnGap) || 0;
    var wide = g.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight), tall = (wide - (across - 1) * gap) / across / 1.5;
    var r = items.map(function (i) { return parseFloat(i.style.getPropertyValue('--dnui-shape')) || 1.5; }), n = r.length;
    if (!(tall > 0) || !n) return;
    function height(sum, count) { return (wide - (count - 1) * gap) / sum; }
    var starts = from > 0 && g.dnuiRows ? g.dnuiRows.filter(function (k) { return k <= from; }) : [], start = starts.length ? starts.pop() : 0;
    // (Come back to, it has the rows it had when it was left, which it may
    // have settled on before every shape was known: so the same photos are
    // in the window.)
    var kept = !g.dnuiRows && lastRows && lastRows.page === location.pathname && lastRows.wide === wide ? lastRows : g.dnuiKept;
    g.dnuiKept = kept && kept.wide === wide && n < kept.count ? kept : null;
    if (kept && kept.wide === wide && n <= kept.count) {
      starts = []; start = n;
      for (var f = 0; f < kept.starts.length && kept.starts[f] < n; f++) {
        var first = kept.starts[f], end = Math.min(n, f + 1 < kept.starts.length ? kept.starts[f + 1] : kept.count), all = 0;
        for (var o = first; o < end; o++) all += r[o];
        starts.push(first);
        put(first, end, all, height(all, end - first));
      }
    }
    // best[i]: the photos from i on, and the first of the row after theirs.
    var best = [];
    best[n] = { cost: 0 };
    for (var i = n - 1; i >= start; i--) {
      best[i] = { cost: Infinity };
      for (var j = i, sum = 0; j < n; j++) {
        sum += r[j];
        var h = height(sum, j - i + 1), off = Math.log(h / tall), cost = off * off + best[j + 1].cost;
        // (The last row may be part empty: better fuller.)
        if (j === n - 1 && off > .25) cost = .06 + .3 * (1 - tall / h);
        if (cost < best[i].cost) best[i] = { cost: cost, next: j + 1, sum: sum, height: h };
        if (h < tall * .5) break;
      }
    }
    for (var at = start; at < n;) {
      starts.push(at);
      put(at, best[at].next, best[at].sum, best[at].height);
      at = best[at].next;
    }
    function put(first, end, sum, h) {
      var count = end - first, part = end === n && Math.log(h / tall) > .25;
      for (var k = first; k < end; k++) {
        var st = items[k].style;
        st.setProperty('--dnui-basis', part ? (tall * r[k] / wide * 100).toFixed(3) + '%' : 'calc((100% - ' + (count - 1) * gap + 'px)*' + (r[k] / sum * .998).toFixed(5) + ')');
        if (part) st.setProperty('--dnui-grow', '0'); else st.removeProperty('--dnui-grow');
      }
    }
    g.dnuiRows = starts;
    if (!g.dnuiKept) lastRows = { page: location.pathname, wide: wide, starts: starts.slice(), count: n };
  }
  // A tile wider than its copy is sharp for has a larger one: in the
  // first place if it hasn't been read yet; otherwise, once the tile is
  // near, read and decoded apart and then put in, so nothing blinks. 800
  // pixels and no more: at 1,000 a few hundred of them take half as much
  // memory again in Safari, for sharpness that's hard to see at this size.
  function sharpen(tile) {
    if (navigator.connection && navigator.connection.saveData) return;
    var im = imageOf(tile), src = im && im.getAttribute('src') || '', m = service.exec(src);
    if (!m || +m[2] >= 800 || im.clientWidth * (window.devicePixelRatio || 1) <= +m[2] * 1.1) return;
    var large = src.replace(service, '$1800$3');
    shapes[large] = shapes[src] || 0;
    if (!im.complete || !im.naturalWidth) { im.src = large; return; }
    if (!tile.dnuiClose || im.dnuiLarger === large) return;
    im.dnuiLarger = large;
    var big = new Image();
    big.src = large;
    (big.decode ? big.decode() : new Promise(function (done, not) { big.onload = done; big.onerror = not; })).then(function () {
      if (im.isConnected && im.getAttribute('src') === src) { im.src = large; setTimeout(function () { big = null; }, 1000); }
    }, function () { im.dnuiLarger = null; });
  }
  function sharper(g, items) { if (!g.dnuiMorph) items.forEach(sharpen); }

  // From a grid to rows and back, the photos themselves going from one
  // place to the other: each opens out from its square to its whole shape
  // as it moves, undistorted (scaled evenly and uncovered, not stretched).
  // It's played in the rows' layout both ways, so a choice made again
  // midway turns it round where it is.
  function morph(g, layout) {
    var from = g.getAttribute('data-dnui-gallery'), long = 620;
    if (g.dnuiMorph) { if (g.dnuiMorph.to !== layout) g.dnuiMorph.turn(); return true; }
    if (reduce || !g.animate || !g.isConnected || [from, layout].sort().join() !== 'grid,justified') return false;
    var items = photos(g);
    if (!items.length) return false;
    function measure() {
      return { at: items.map(function (i) { return i.getBoundingClientRect(); }), round: parseFloat(getComputedStyle(items[0]).borderTopLeftRadius) || 0 };
    }
    var square, whole;
    if (layout === 'justified') {
      square = measure();
      g.setAttribute('data-dnui-gallery', layout);
      justify(g);
      whole = measure();
    } else {
      whole = measure();
      g.setAttribute('data-dnui-gallery', layout);
      square = measure();
      g.setAttribute('data-dnui-gallery', from);
    }
    var over = innerHeight * 1.2, under = -innerHeight * .2, moves = [];
    items.forEach(function (item, i) {
      var a = square.at[i], b = whole.at[i];
      if (!(a.width && b.width) || !((a.bottom > under && a.top < over) || (b.bottom > under && b.top < over))) return;
      var s = Math.max(a.width / b.width, a.height / b.height), x = Math.max(0, (b.width - a.width / s) / 2), y = Math.max(0, (b.height - a.height / s) / 2);
      var dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top + a.height / 2 - b.top - b.height / 2;
      moves.push(item.animate([
        { transform: 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px) scale(' + s.toFixed(5) + ')',
          clipPath: 'inset(' + y.toFixed(2) + 'px ' + x.toFixed(2) + 'px round ' + (square.round / s).toFixed(2) + 'px)' },
        { transform: 'translate(0px,0px) scale(1)', clipPath: 'inset(0px 0px round ' + whole.round + 'px)' }
      ], { duration: long, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'both' }));
      // (One that goes to another row passes under the rest, dissolving on
      // the way, not across them.)
      if (Math.abs(dx) > g.clientWidth * .4) moves.push(item.animate([{ opacity: 1 }, { opacity: .15, offset: .5 }, { opacity: 1 }], { duration: long, easing: 'ease-in-out', fill: 'both' }));
      else item.style.zIndex = 1;
    });
    var m = g.dnuiMorph = { to: layout, after: [], turn: function () {
      m.to = m.to === 'grid' ? 'justified' : 'grid';
      moves.forEach(function (a) { a.reverse(); });
    } };
    if (layout === 'grid') moves.forEach(function (a) { a.currentTime = long; a.playbackRate = -1; });
    g.classList.add('dnui-morphing');
    function end() {
      if (g.dnuiMorph !== m) return;
      g.dnuiMorph = null;
      g.setAttribute('data-dnui-gallery', m.to);
      moves.forEach(function (a) { a.cancel(); });
      items.forEach(function (i) { i.style.zIndex = ''; });
      g.classList.remove('dnui-morphing');
      if (m.to === 'justified') sharper(g, photos(g));
      m.after.forEach(function (f) { f(); });
    }
    Promise.all(moves.map(function (a) { return a.finished; })).then(end, end);
    setTimeout(end, long * 2 + 600);
    return true;
  }

  // The choice of view.
  window.__dnuiViews = true;
  function viewed(control) {
    var sel = control.getAttribute('data-dnui-gallery-views'), g = null;
    try { g = sel ? document.querySelector(sel) : null; } catch (_) {}
    return g || (control.closest('[data-dnui-main]') || document).querySelector('[data-dnui-gallery]');
  }
  // The one the page's own address shows: the first, or a phone's own.
  var phone = window.matchMedia ? matchMedia('(max-width:600px),(max-height:500px) and (pointer:coarse)') : null;
  function ownView(control) {
    return (phone && phone.matches && control.querySelector('[data-dnui-gallery-phone]')) || control.querySelector('[data-dnui-gallery-view]');
  }
  function viewName(b) { return b.textContent.trim().toLowerCase().replace(/\s+/g, '-'); }
  // (`picked`: the one just pressed, where the address can't say, as in a
  // page opened from a file.)
  function showView(control, gently, picked) {
    var g = viewed(control), buttons = control.querySelectorAll('[data-dnui-gallery-view]'), asked = new URLSearchParams(location.search).get('view'), to = ownView(control);
    if (!g || !to) return;
    each(buttons, function (b) { if (asked && viewName(b) === asked) to = b; });
    if (picked) to = picked;
    each(buttons, function (b) { b.setAttribute('aria-pressed', b === to ? 'true' : 'false'); });
    var layout = to.getAttribute('data-dnui-gallery-view');
    if ((gently || g.dnuiMorph) && morph(g, layout)) return;
    if (g.getAttribute('data-dnui-gallery') === layout) return;
    g.setAttribute('data-dnui-gallery', layout);
    justify(g);
  }
  function showViews(gently) {
    each(document.querySelectorAll('[data-dnui-gallery-views]'), function (c) { showView(c, gently === true); });
    each(document.querySelectorAll('[data-dnui-gallery]'), function (g) { restore(g); arrivals(g); });
    document.documentElement.classList.remove('dnui-view-asked');
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-dnui-gallery-views] [data-dnui-gallery-view]');
    if (!b || b.getAttribute('aria-pressed') === 'true') return;
    var control = b.closest('[data-dnui-gallery-views]'), at = new URL(location.href);
    at.hash = '';
    if (b === ownView(control)) at.searchParams.delete('view'); else at.searchParams.set('view', viewName(b));
    // (First, while it's still where it was: the address is followed too.)
    showView(control, true, b);
    if (window.__dnuiListAt) window.__dnuiListAt(at.href);
    else try { history.replaceState(history.state, '', at.href); } catch (_) {}
  });
  // (Over the choice, about to choose: the shapes not known yet.)
  document.addEventListener('pointerover', function (e) {
    var b = e.target.closest && e.target.closest('[data-dnui-gallery-view=justified]');
    if (!b || b.dnuiAsked) return;
    b.dnuiAsked = true;
    var g = viewed(b.closest('[data-dnui-gallery-views]'));
    if (g) probe(photos(g).map(imageOf).filter(Boolean), null);
  });
  // (A window made as narrow as a phone's, or wide again.)
  if (phone && phone.addEventListener) phone.addEventListener('change', function () { if (document.querySelector('[data-dnui-gallery-phone]')) showViews(); });
  document.addEventListener('dnui:viewswap', showViews);
  document.addEventListener('dnui:address', showViews);
  window.addEventListener('popstate', function () { if (!window.__dnuiListAt) showViews(); });
  // Each gallery once (a page group's router brings in more views). By a
  // mark of its own: an entrance's script (Interactions) marks what it
  // watches too, and one with both was never set up.
  function start(root) {
    each((root || document).querySelectorAll('[data-dnui-gallery]'), function (g) {
      if (!g.dnuiGallery) { g.dnuiGallery = true; setUp(g); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { showViews(); start(); }); else { showViews(); start(); }
  document.addEventListener('dnui:viewadded', function (e) { start(e.target); });
})();