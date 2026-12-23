(function () {
  if (!document.querySelector('[data-dnui-main]') || window.__dnuiPictures) return;
  window.__dnuiPictures = true;
  document.documentElement.classList.add('dnui-pictures');
  // A picture already there shows at once; one that loads settles in.
  function drawn(img) {
    if (img.classList.contains('dnui-drawn') || img.dnuiWaiting) return;
    if (img.complete) return img.classList.add('dnui-drawn');
    img.dnuiWaiting = true;
    var show = function () {
      img.classList.add('dnui-drawn', 'dnui-settling');
      setTimeout(function () { img.classList.remove('dnui-settling'); }, 800);
    };
    img.addEventListener('load', function () { (img.decode ? img.decode() : Promise.resolve()).then(show, show); }, { once: true });
    img.addEventListener('error', function () { img.classList.add('dnui-drawn'); }, { once: true });
  }
  function scan(el) {
    var list = el.tagName === 'IMG' ? [el] : el.querySelectorAll('img');
    Array.prototype.forEach.call(list, function (img) { if (img.closest('[data-dnui-main]')) drawn(img); });
  }
  scan(document);
  if (window.MutationObserver) new MutationObserver(function (changes) {
    changes.forEach(function (c) { Array.prototype.forEach.call(c.addedNodes, function (n) { if (n.nodeType === 1) scan(n); }); });
  }).observe(document.body, { childList: true, subtree: true });
  // Read ahead: once the page has loaded and the browser is idle, the
  // pictures waiting their turn (loading=lazy) are fetched in the
  // background, a few at a time, in order, at low priority, into the
  // browser's cache, so they're there when scrolled to (a copy fetches
  // them: switching the picture itself to eager doesn't start it
  // everywhere). Not for visitors saving data or on a slow connection.
  var round = 0;
  function frugal() {
    var c = navigator.connection;
    return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')));
  }
  function readAhead() {
    if (frugal()) return;
    var mine = ++round, main = document.querySelector('[data-dnui-main]');
    if (!main) return;
    var waiting = Array.prototype.filter.call(main.querySelectorAll('img[loading=lazy]'), function (img) { return !img.complete; });
    function next() {
      if (mine !== round) return;
      var img = waiting.shift();
      if (!img) return;
      if (!img.isConnected || img.complete) return next();
      var copy = new Image(), settled = false;
      var go = function () { if (!settled) { settled = true; next(); } };
      copy.onload = copy.onerror = go;
      setTimeout(go, 15000);
      try { copy.fetchPriority = 'low'; } catch (_) {}
      copy.decoding = 'async';
      if (img.sizes) copy.sizes = img.sizes;
      if (img.srcset) copy.srcset = img.srcset;
      copy.src = img.currentSrc || img.src;
    }
    for (var i = 0; i < 3; i++) next();
  }
  function later() {
    var go = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 200); })(readAhead, { timeout: 3000 }); };
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
  }
  later();
  document.addEventListener('dnui:viewshow', function (e) { if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-dnui-main')) later(); });
})();(function () {
  var root = document.documentElement, memo = {};
  function first() { return document.querySelector('[data-dnui-main][data-dnui-tint]'); }
  if (!first() || window.__dnuiTint) return;
  window.__dnuiTint = true;
  function load(src) {
    return new Promise(function (done) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { done(img); };
      img.onerror = function () { done(null); };
      setTimeout(function () { done(null); }, 2500);
      img.src = src;
    });
  }
  // The colour that stands out: pixels grouped by hue, each counting for
  // how colourful it is (greys and near-black or near-white count little).
  function colour(img) {
    try {
      var c = document.createElement('canvas'), n = 32;
      c.width = c.height = n;
      var g = c.getContext('2d');
      g.drawImage(img, 0, 0, n, n);
      var d = g.getImageData(0, 0, n, n).data, bins = [];
      for (var i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        var r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255;
        var max = Math.max(r, gr, b), min = Math.min(r, gr, b), ch = max - min, l = (max + min) / 2;
        if (ch < 0.08) continue;
        var h = max === r ? ((gr - b) / ch + 6) % 6 : max === gr ? (b - r) / ch + 2 : (r - gr) / ch + 4;
        // Area counts most: a big soft background over a small loud logo.
        var w = Math.min(1, ch * 2.5) * (1 - Math.abs(l - 0.5) * 1.4), k = Math.floor(h * 4) % 24;
        var bin = bins[k] || (bins[k] = { w: 0, r: 0, g: 0, b: 0 });
        bin.w += w; bin.r += d[i] * w; bin.g += d[i + 1] * w; bin.b += d[i + 2] * w;
      }
      var best = null, total = 0;
      bins.forEach(function (bin, k) {
        if (!bin) return;
        // Neighbouring hues count with it.
        var near = bin.w + 0.5 * ((bins[(k + 23) % 24] || { w: 0 }).w + (bins[(k + 1) % 24] || { w: 0 }).w);
        total += bin.w;
        if (!best || near > best.near) best = { near: near, bin: bin };
      });
      if (!best || total < n * n * 0.03) return null;
      var bn = best.bin;
      return [Math.round(bn.r / bn.w), Math.round(bn.g / bn.w), Math.round(bn.b / bn.w)];
    } catch (_) { return null; }
  }
  function pictures(main) {
    var list = [];
    Array.prototype.forEach.call(main.querySelectorAll('img[src]'), function (img) {
      if (list.length >= 4 || img.closest('[data-dnui-shared]')) return;
      var box = img.getBoundingClientRect();
      if ((box.width || img.naturalWidth || 200) >= 120 && (box.height || img.naturalHeight || 200) >= 90) list.push(img.currentSrc || img.src);
    });
    return list;
  }
  function choose(main) {
    var own = main.getAttribute('data-dnui-tint');
    var marked = main.querySelector('[data-dnui-tint]:not([data-dnui-tint=auto])');
    if (marked) return Promise.resolve({ tint: marked.getAttribute('data-dnui-tint') });
    if (own && own !== 'auto') return Promise.resolve({ tint: own });
    var srcs = pictures(main);
    return srcs.reduce(function (chain, src) {
      return chain.then(function (found) { return found || load(src).then(function (img) { return img && colour(img); }); });
    }, Promise.resolve(null)).then(function (rgb) {
      return { tint: rgb ? 'rgb(' + rgb.join(' ') + ')' : null, picture: srcs[0] || null };
    });
  }
  // Two layers, so one picture fades into the next, once it has fully
  // loaded: until then the last page's glow and colour stay.
  var ambient = null, layer = 0, asked = 0;
  function ready(src) {
    if (!src) return Promise.resolve(null);
    return new Promise(function (done) {
      var img = new Image(), over = false, end = function (ok) { if (!over) { over = true; done(ok ? img : null); } };
      img.onload = function () { (img.decode ? img.decode() : Promise.resolve()).then(function () { end(true); }, function () { end(true); }); };
      img.onerror = function () { end(false); };
      setTimeout(function () { end(false); }, 8000);
      img.src = src;
    });
  }
  // The picture far out of focus: shrunk to a few pixels across, then
  // brought back up in smooth steps (drawing only, so a picture from
  // another site needn't allow it).
  function blurred(canvas, img) {
    var w = 16, h = Math.max(6, Math.round(w * innerHeight / Math.max(1, innerWidth)));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d'); if (!x || !img.naturalWidth) return false;
    x.imageSmoothingQuality = 'high';
    var r = Math.max(w / img.naturalWidth, h / img.naturalHeight), dw = img.naturalWidth * r, dh = img.naturalHeight * r;
    x.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    for (var k = 0; k < 3; k++) {
      var n = document.createElement('canvas'); n.width = c.width * 4; n.height = c.height * 4;
      var y = n.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, n.width, n.height); c = n;
    }
    canvas.width = c.width; canvas.height = c.height;
    canvas.getContext('2d').drawImage(c, 0, 0);
    return true;
  }
  function glow(src, img) {
    if (!ambient) {
      if (!src || !img) return;
      ambient = document.createElement('div');
      ambient.className = 'dnui-ambient';
      ambient.setAttribute('aria-hidden', 'true');
      ambient.innerHTML = '<canvas></canvas><canvas></canvas>';
      document.body.insertBefore(ambient, document.body.firstChild);
    }
    var layers = ambient.children, now = layers[layer];
    if (src && now.getAttribute('data-src') === src && now.classList.contains('dnui-on')) return;
    now.classList.remove('dnui-on');
    if (!src || !img) return;
    layer = 1 - layer;
    var next = layers[layer];
    try { if (!blurred(next, img)) return; } catch (_) { return; }
    next.setAttribute('data-src', src);
    next.classList.add('dnui-on');
  }
  function apply(found) {
    var mine = ++asked, value = found && found.tint, picture = found && found.picture;
    ready(picture).then(function (img) {
      if (mine !== asked) return;
      if (value) { root.style.setProperty('--dnui-tint', value); root.setAttribute('data-dnui-tinted', ''); }
      else { root.style.removeProperty('--dnui-tint'); root.removeAttribute('data-dnui-tinted'); }
      try { root.dispatchEvent(new CustomEvent('dnui:tinted')); } catch (_) {}
      glow(picture, img);
    });
  }
  function tint() {
    var main = first();
    if (!main) return apply(null);
    var key = location.pathname + location.search;
    if (key in memo) return apply(memo[key]);
    choose(main).then(function (found) {
      memo[key] = found;
      if (location.pathname + location.search === key) apply(found);
    });
  }
  document.addEventListener('dnui:viewshow', function (e) { if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-dnui-main')) tint(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tint); else tint();
})();(function () {
  var key = 'dnui-page-motion';
  function on() { try { return localStorage.getItem(key) !== 'off'; } catch (_) { return true; } }
  function mark() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-dnui-motion-switch]'), function (b) {
      b.setAttribute('aria-checked', on() ? 'true' : 'false');
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-dnui-motion-switch]');
    if (!b) return;
    try { localStorage.setItem(key, on() ? 'off' : 'on'); } catch (_) {}
    mark();
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mark); else mark();
  document.addEventListener('dnui:viewshow', mark);
})();(function () {
  var main = document.querySelector('[data-dnui-main]');
  if (!main || !window.history || !history.pushState || !window.fetch || !window.DOMParser || !window.Promise
      || location.protocol === 'file:' || window.__dnuiNavigation) return;
  // A page group's own router runs its pages.
  if (document.querySelector('.dnui-view[data-dnui-views]')) return;
  window.__dnuiNavigation = true;
  var root = document.documentElement, cache = {}, order = [], loading = null, step = 0, steering = 0, from = null, fromLink = null, moment = null, momentLeft = null, reversing = null;
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function bare(href) { var u = new URL(href, location.href); u.hash = ''; return u.href; }
  function reduced() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  // Cards go along the site's navigation: its links in the shared blocks
  // (the header's first), in order. A page further along comes in from
  // the right; one before it, from the left. A page that isn't in it
  // goes by history (Back comes from the left).
  function path(u) { return u.pathname.replace(/index\.html?$/i, ''); }
  var shown = path(location), query = location.search;
  // A list changing what it shows under its own address (PostKinds:
  // `/blog/?show=articles`): the address is set, in its place in history,
  // and whoever follows it is told.
  window.__dnuiListAt = function (href) {
    var state = {};
    for (var k in (history.state || {})) state[k] = history.state[k];
    steer();
    dropHold();
    try { history.replaceState(state, '', href); } catch (_) {}
    shown = path(location);
    query = location.search;
    markCurrent();
    signal(document, 'dnui:address');
  };
  function along(url, back, from) {
    var at = {}, n = 0;
    each(document.querySelectorAll('[data-dnui-shared] a[href]'), function (a) {
      var u = new URL(a.href, location.href);
      if (u.origin !== location.origin) return;
      var p = path(u);
      if (!(p in at)) at[p] = n++;
    });
    from = at[from || shown]; var to = at[path(url)];
    if (from === undefined || to === undefined || from === to) return back;
    return to < from;
  }
  // A section's lists: the page a link in the site's navigation goes to,
  // and its numbered pages after it (page/2/). Anything else (a post) is
  // an item, opened from wherever the visitor was.
  // A page with two addresses (a landing with the blog below it, also at
  // /blog/) says so in a template of links: each address, and the section
  // it opens at.
  function places(el) {
    var t = (el || main).querySelector('template[data-dnui-places]'), out = {};
    if (!t || !t.content) return out;
    each(t.content.querySelectorAll('a[href]'), function (a) {
      var u = new URL(a.getAttribute('href'), location.href);
      out[path(u)] = u.hash ? decodeURIComponent(u.hash.slice(1)) : '';
    });
    return out;
  }
  // One page's addresses count as one place.
  function same(p) {
    var here = places(), keys = Object.keys(here);
    return keys.length && keys.indexOf(p) >= 0 ? keys[0] : p;
  }
  // Between them: the page scrolls (smoothly, to the section or the top,
  // or back to where it was), and only the address changes.
  function within(url, push, y) {
    steer();
    dropHold();
    if (keeping) keeping();
    unfold(true);
    var section = places()[path(url)];
    if (push) {
      save();
      history.pushState({ dnuiPage: true, n: ++step, y: 0 }, '', url.href);
    }
    lastHash = location.hash;
    shown = path(url);
    markCurrent();
    // (Another page of the list, or kind of post: there at once, not glided
    // to past what's changed.)
    var turned = url.search !== query;
    query = url.search;
    if (turned) signal(document, 'dnui:address');
    var later = root.classList.contains('dnui-later-page');
    if (later) section = '';
    var spot = url.hash ? document.getElementById(decodeURIComponent(url.hash.slice(1))) : section ? document.getElementById(section) : null;
    var how = turned ? 'instant' : reduced() ? 'auto' : 'smooth';
    if (turned && !push && y) hold(y);
    if (!push && y !== undefined) window.scrollTo({ top: y, left: 0, behavior: how });
    else if (spot) { spot.scrollIntoView({ behavior: how, block: 'start' }); if (turned) holdAt(spot); }
    else window.scrollTo({ top: 0, left: 0, behavior: how });
  }
  function listOf(p) {
    var found = null;
    each(document.querySelectorAll('[data-dnui-shared] a[href]'), function (a) {
      var u = new URL(a.href, location.href), s = path(u);
      if (found || u.origin !== location.origin) return;
      if (p === s || (p.indexOf(s) === 0 && s.charAt(s.length - 1) === '/' && /^page\/\d+\/?$/.test(p.slice(s.length)))) found = s;
    });
    return found && same(found);
  }
  // An item opened from a list stands in front of it, as a stack of
  // cards: the list drawn back behind (as it was, where it was) while the
  // item is read. Back, or the list's own link, puts it away again. An
  // item opened at its own address has nothing behind it.
  var stack = null;
  function pageColour() {
    var none = /^(transparent|rgba\(0, 0, 0, 0\))$/, c = getComputedStyle(document.body).backgroundColor;
    if (none.test(c)) c = getComputedStyle(root).backgroundColor;
    return none.test(c) ? '' : c;
  }
  // The site's styles for a copy in a shadow: each rule as written, but
  // starting from the stand-ins where it started from html, :root or body.
  // Sheets from another server (that can't be read) come as links.
  var sheetText = null, sheetKey = '';
  function sheetsFor() {
    var frag = document.createDocumentFragment(), key = '', text = [];
    function swap(sel) {
      return sel.replace(/(^|[\s,>+~(])(html|:root)(?=$|[\s.:\[#>+~,)])/g, '$1.dnui-html')
                .replace(/(^|[\s,>+~(])body(?=$|[\s.:\[#>+~,)])/g, '$1.dnui-body');
    }
    function write(rules) {
      var out = '';
      each(rules, function (r) {
        if (r.selectorText !== undefined && r.style) {
          out += swap(r.selectorText) + '{' + r.style.cssText + (r.cssRules && r.cssRules.length ? write(r.cssRules) : '') + '}';
        } else if (r.cssRules && r.conditionText !== undefined) {
          out += '@' + (r.constructor.name === 'CSSSupportsRule' ? 'supports ' : r.constructor.name === 'CSSContainerRule' ? 'container ' : 'media ') + r.conditionText + '{' + write(r.cssRules) + '}';
        } else if (r.cssRules && r.constructor.name === 'CSSLayerBlockRule') {
          out += '@layer ' + r.name + '{' + write(r.cssRules) + '}';
        } else out += r.cssText;
      });
      return out;
    }
    each(document.styleSheets, function (sheet) {
      var node = sheet.ownerNode;
      if (!node || node.closest('.dnui-behind') || sheet.disabled) return;
      var rules = null;
      try { rules = sheet.cssRules; } catch (_) {}
      if (!rules) { frag.appendChild(node.cloneNode(true)); return; }
      key += (sheet.href || 'inline') + rules.length + ';';
      text.push(sheet);
    });
    if (key !== sheetKey) { sheetKey = key; sheetText = text.map(function (sh) { return write(sh.cssRules); }).join('\n'); }
    var style = document.createElement('style');
    style.textContent = sheetText;
    frag.appendChild(style);
    return frag;
  }
  // Below a bar fixed at the top of the window, if there is one.
  function topOf() {
    var top = 10;
    each(document.querySelectorAll('[data-dnui-shared]'), function (el) {
      var r = el.getBoundingClientRect();
      if (r.top <= 1 && r.bottom > 0 && r.bottom < innerHeight / 3) top = Math.max(top, Math.round(r.bottom) + 10);
    });
    return top;
  }
  // The stacks of items left for other pages, by their place in history.
  var parked = {}, refreshing = false, entering = null;
  // When the latest run of wheel events began. A trackpad's flick and its
  // coasting are one run: it dwindles, with no long gap. A fresh push
  // (a step up in speed) or a pause of most of a second starts another.
  // By when each event happened, not when it's handled: a page being
  // swapped in keeps them waiting, and they then come all at once.
  var wheelAt = -1e9, wheelRun = -1e9, wheelSpeed = 0, steeredAt = 0;
  function now() { return window.performance ? performance.now() : Date.now(); }
  window.addEventListener('wheel', function (e) {
    var at = e.timeStamp || now(), speed = Math.abs(e.deltaY) + Math.abs(e.deltaX);
    if (at - wheelAt > 800 || speed > wheelSpeed * 1.5 + 4) wheelRun = at;
    wheelAt = at; wheelSpeed = speed;
  }, { passive: true, capture: true });
  // The page listing every category (/categories/): the stack of items
  // instead, every post, newest in front, All chosen.
  function termIndexOf(u) {
    return u && u.origin === location.origin && /\/(?:categories|category|tags?)\/$/.test(path(u));
  }
  // The section whose list steps through its items (the blog), by the
  // site's navigation: its list, its items, its address.
  function mainList() {
    var tried = {}, lists = [];
    each(document.querySelectorAll('[data-dnui-shared] a[href]'), function (a) {
      var u = new URL(a.href, location.href), p = path(u);
      if (u.origin !== location.origin || tried[p] || termIndexOf(u)) return;
      tried[p] = true;
      lists.push(u);
    });
    // (On a site with a blog's choice of kind, the list with the choice:
    // the blog, not another list before it.)
    var first = null, choosing = kindsSite();
    function next(i) {
      if (i >= lists.length) return first ? Promise.resolve(first) : Promise.reject(new Error('no list'));
      return get(lists[i].href).then(function (page) {
        var doc = new DOMParser().parseFromString(page.text, 'text/html'), list = doc.querySelector('[data-dnui-main][data-dnui-timeline]');
        var q = list && queueOf(list, page.url, null, null, '');
        if (!q || !(q.items.length || choosing && doc.querySelector('[data-dnui-kinds]'))) return next(i + 1);
        var found = { list: list, q: q, path: path(lists[i]) };
        if (choosing && !doc.querySelector('[data-dnui-kinds]')) { first = first || found; return next(i + 1); }
        return found;
      }, function () { return next(i + 1); });
    }
    return next(0);
  }
  // A category's own page (its first): the stack of its items instead,
  // newest in front, it chosen.
  function termHome(u) {
    var t = termOf(u);
    return t && termListOf(t.path) === t.path ? t : null;
  }
  function timeMachineTerm(push, url) {
    var t = termHome(url);
    if (cardsOff() || !t) { root.classList.remove('dnui-tm-opening'); return false; }
    get(url.href).then(function (page) {
      var doc = new DOMParser().parseFromString(page.text, 'text/html'), list = doc.querySelector('[data-dnui-main][data-dnui-timeline]');
      var q = list && queueOf(list, page.url, null, null, '');
      if (!q || !q.items.length) throw new Error('no items');
      var title = list.querySelector('h1') || doc.querySelector('h1');
      t.name = (title ? title.textContent : '').replace(/\s+/g, ' ').trim() || decodeURIComponent(t.path.split('/').slice(-2)[0]);
      entering = { item: q.items[0].path, list: t.path, places: [], y: 0, entered: true,
                   items: q.items, at: 0, next: q.next, prev: q.prev, key: q.key, picked: [t], filter: t.path, all: null };
      from = null; fromLink = null;
      go(new URL(q.items[0].url), push, 0, false);
    }).catch(function () {
      // (No items to stand: the page itself.)
      root.classList.remove('dnui-tm-opening');
      if (push === true) go(url, true, 0, false);
    });
    return true;
  }
  function timeMachineAll(push, url) {
    if (cardsOff()) { root.classList.remove('dnui-tm-opening'); return false; }
    mainList().then(function (found) {
      var q = found.q;
      // (The list's own address: the blog's, of a page that has a second.)
      var at = places(found.list), listPath = found.path;
      Object.keys(at).forEach(function (p) { if (at[p]) listPath = p; });
      entering = { item: q.items[0].path, list: listPath, places: Object.keys(at), y: 0, entered: true,
                   items: q.items, at: 0, next: q.next, prev: q.prev, key: q.key, picked: [], filter: '', all: null };
      from = null; fromLink = null;
      go(new URL(q.items[0].url), push, 0, false);
    }, function () {
      // (No such list: the page itself.)
      root.classList.remove('dnui-tm-opening');
      if (push === true) go(url, true, 0, false);
    });
    return true;
  }
  function park() {
    var tm = stack.tm;
    if (tm.n == null || tm.at < 0) return;
    parked[tm.n] = { item: shown, list: stack.path, places: stack.places, y: stack.y,
                     items: tm.items, at: tm.at, next: tm.next, prev: tm.prev, key: tm.key,
                     picked: tm.picked, filter: tm.filter, all: tm.all, entered: stack.entered, first: tm.first };
  }
  // A stack of items with nothing drawn behind (as stepping has it), for
  // one come back to.
  function lightStack(snap) {
    var top = topOf(), none = document.createElement('div');
    none.className = 'dnui-behind';
    none.setAttribute('aria-hidden', 'true');
    look(top);
    return { path: snap.list, places: snap.places, el: none, top: top, y: snap.y, entered: snap.entered, settle: function () {} };
  }
  function stackUp(old, lifted, light) {
    var top = topOf();
    // Where it was: its top on the page, and how far down it was read.
    var y = window.scrollY, first = old.firstElementChild, at = first ? Math.round(first.getBoundingClientRect().top + y) : 0;
    // Stepping through its items, the list itself isn't shown behind them:
    // no copy (a whole page, styled again, is the costliest part of opening).
    if (light) {
      var none = document.createElement('div');
      none.className = 'dnui-behind';
      none.setAttribute('aria-hidden', 'true');
      look(top);
      return { path: shown, places: Object.keys(places(old)), el: none, top: top, y: y, settle: function () {} };
    }
    var copy = old.cloneNode(true);
    // The card that lifted off to become the item isn't in the list behind it.
    if (lifted && old.contains(lifted)) {
      var twin = copy.getElementsByTagName('*')[Array.prototype.indexOf.call(old.getElementsByTagName('*'), lifted)];
      if (twin) twin.style.visibility = 'hidden';
    }
    copy.removeAttribute('data-dnui-main');
    copy.removeAttribute('data-dnui-tint');
    // The copy takes the room the page did: each picture at the size it
    // was drawn (a lazy one wouldn't load out of sight, and the copy
    // would be too short to reach where the visitor was), and each player
    // or embed a still box of its size.
    var media = 'img, iframe, video, audio, object, embed, canvas';
    var was = Array.prototype.slice.call(old.querySelectorAll(media)), now = Array.prototype.slice.call(copy.querySelectorAll(media));
    was.forEach(function (el, i) {
      var c = now[i], r = el.getBoundingClientRect();
      if (!c) return;
      if (c.tagName === 'IMG') {
        c.loading = 'eager';
        c.style.width = r.width + 'px'; c.style.height = r.height + 'px';
        return;
      }
      var box = document.createElement('div'), cs = getComputedStyle(el);
      box.style.cssText = 'display:' + (cs.display === 'inline' ? 'inline-block' : cs.display) + ';width:' + r.width + 'px;height:' + r.height + 'px;'
        + 'border-radius:' + cs.borderRadius + ';background:' + (el.poster ? 'center/cover url("' + el.poster.replace(/"/g, '%22') + '")' : 'rgb(128 128 128/.18)');
      c.parentNode.replaceChild(box, c);
    });
    each(copy.querySelectorAll('[id]'), function (el) { el.removeAttribute('id'); });
    each(copy.querySelectorAll('script'), function (el) { el.remove(); });
    // A landmark: the first of the page's own elements at the top of the
    // window, found again in the copy to line it up exactly.
    var all = old.getElementsByTagName('*'), mark = -1, markTop = 0;
    for (var k = 0; k < all.length; k++) {
      var b = all[k].getBoundingClientRect();
      if (b.height > 0 && b.bottom > top && b.top <= top + 40) { mark = k; markTop = b.top; }
      if (b.top > top + 40 && mark >= 0) break;
    }
    var behind = document.createElement('div');
    behind.className = 'dnui-behind';
    behind.setAttribute('aria-hidden', 'true');
    behind.inert = true;
    // In a shadow of its own, with the site's styles: the page's own rules
    // can't see it (one that asks whether the page has a landing, say).
    var inside = behind.attachShadow ? behind.attachShadow({ mode: 'open' }) : behind;
    // Stand-ins for the page's html and body, with their classes and
    // attributes, so the site's rules that start from them (a colour
    // scheme, whether the page has a landing) still reach the copy.
    function standIn(el, name) {
      var d = document.createElement('div');
      each(el.attributes, function (a) { if (a.name !== 'style' && a.name !== 'id') d.setAttribute(a.name, a.value); });
      d.classList.add(name);
      d.classList.remove('dnui-stacked');
      // Its colour as it was: a background that follows the page's scroll
      // would follow the item's instead.
      d.style.backgroundColor = getComputedStyle(el).backgroundColor;
      return d;
    }
    var fakeRoot = standIn(root, 'dnui-html'), fakeBody = standIn(document.body, 'dnui-body');
    function settle() {
      behind.scrollTop = y;
      var twin = mark >= 0 ? copy.getElementsByTagName('*')[mark] : null;
      if (!twin || !behind.offsetHeight) return;
      // Measured in the card's own size: it's drawn scaled down.
      var box = behind.getBoundingClientRect(), scale = box.height / behind.offsetHeight;
      behind.scrollTop += Math.round((twin.getBoundingClientRect().top - box.top) / scale - markTop);
    }
    if (inside !== behind) inside.appendChild(sheetsFor());
    var own = document.createElement('style');
    own.textContent = '.dnui-html,.dnui-body{min-height:100%;margin:0;animation:none!important;transition:none!important}.dnui-behind-page{padding-top:' + at + 'px}.dnui-behind-page>div{display:block}';
    inside.appendChild(own);
    each(copy.querySelectorAll('img'), function (im) { if (!im.complete) im.addEventListener('load', settle); });
    var page = document.createElement('div');
    page.className = 'dnui-behind-page';
    page.appendChild(copy);
    fakeBody.appendChild(page);
    fakeRoot.appendChild(fakeBody);
    inside.appendChild(fakeRoot);
    look(top);
    return { path: shown, places: Object.keys(places(old)), el: behind, top: top, y: y, settle: settle };
  }
  // (Whether the page looked dark when last read, for the arrows' ink.)
  var looksDark = false;
  function look(top) {
    // The page's own colours, whether it's opening or already stacked, in
    // light or dark: the same every time (read with the field off, and
    // without its easing or a scroll-driven change).
    // (Settings, open over it, draws the page on a sheet, the window's own
    // background put aside for it meanwhile: read past that too.)
    var aside = drawnBack() ? [root, document.body].map(function (el) {
      var k = [el, el.style.getPropertyValue('background'), el.style.getPropertyPriority('background')];
      el.style.removeProperty('background');
      return k;
    }) : [];
    root.setAttribute('data-dnui-own-colour', '');
    var dark = looksDark = cardGlow() !== '';
    var own = getComputedStyle(root).getPropertyValue('--color-bg').trim(), was = pageColour(), field = cardField();
    root.removeAttribute('data-dnui-own-colour');
    aside.forEach(function (k) { if (k[1]) k[0].style.setProperty('background', k[1], k[2]); });
    root.style.setProperty('--dnui-behind-bg', was || 'Canvas');
    // (On a dark page the card is the colour the item's page is when it's
    // opened on its own, a little lighter than the darkest background.)
    root.style.setProperty('--dnui-page', (dark ? was || own : own || was) || 'Canvas');
    root.style.setProperty('--dnui-behind-top', top + 'px');
    root.style.setProperty('--dnui-behind-sy', Math.max(.86, Math.min(.98, (innerHeight - top + 1) / innerHeight)).toFixed(4));
    root.style.setProperty('--dnui-behind-filter', dark ? 'brightness(.62)' : 'brightness(.86)');
    root.style.setProperty('--dnui-stack-field', field || 'color-mix(in oklab,Canvas 86%,CanvasText)');
    // (Dark, as macOS has its dark windows: a fine light edge and a soft
    // dark shadow on what's behind, no glow.)
    root.style.setProperty('--dnui-stack-shadow', dark ? '0 0 0 1px rgb(255 255 255/.14),0 -14px 44px -14px rgb(0 0 0/.65)' : '0 -10px 40px -12px rgb(0 0 0/.3),0 -2px 10px rgb(0 0 0/.08)');
  }
  // The item's card starts a little below the list's, whether the header
  // above them is in the page's flow or fixed over it.
  function placeFront() {
    root.style.setProperty('--dnui-front-gap', '0px');
    var first = main.getBoundingClientRect().top + window.scrollY;
    root.style.setProperty('--dnui-front-gap', Math.max(0, Math.round(stack.top + (stack.tm ? lead() + stack.tm.depth : 22) - first)) + 'px');
    if (stack.tm) {
      root.style.setProperty('--dnui-front-h', 'calc(100dvh - ' + Math.round(main.getBoundingClientRect().top + window.scrollY) + 'px)');
      // (The categories beside it: level with its top, or between Back and
      // the arrows.)
      root.style.setProperty('--dnui-tm-cats-top', Math.round(main.getBoundingClientRect().top + window.scrollY) + 'px');
      if (stack.tm.back) {
        root.style.setProperty('--dnui-tm-back-w', stack.tm.back.offsetWidth + 'px');
        root.style.setProperty('--dnui-tm-back-h', stack.tm.back.offsetHeight + 'px');
        root.style.setProperty('--dnui-tm-back-top', (topOf() + (narrow() ? 0 : 8)) + 'px');
      }
      if (stack.tm.link) root.style.setProperty('--dnui-tm-link-w', (stack.tm.link.offsetWidth + 8) + 'px');
      if (stack.tm.arrows) root.style.setProperty('--dnui-tm-arrows-w', stack.tm.arrows.offsetWidth + 'px');
      // (The column its full height now: the category it opened to in view,
      // until it's scrolled by hand.)
      if (stack.tm.reveal) showPicked(stack.tm);
      railMore(stack.tm);
      pin();
    } else root.style.removeProperty('--dnui-front-h');
  }
  // Whether nothing that shows follows it in the card.
  function ends(p) {
    for (var el = p; el && el !== main; el = el.parentElement)
      for (var n = el.nextElementSibling; n; n = n.nextElementSibling) if (n.offsetHeight > 0 && !/^(absolute|fixed)$/.test(getComputedStyle(n).position)) return false;
    return true;
  }
  // How far its foot is above the card's, as laid out: the page may be drawn
  // smaller just now (Settings open over it), and what's on screen with it.
  function toFoot(p) {
    var box = main.getBoundingClientRect(), k = main.offsetHeight ? box.height / main.offsetHeight : 1;
    return main.clientTop + main.clientHeight - (p.getBoundingClientRect().bottom - box.top) / (k || 1);
  }
  // Drawn back, it's put at the card's foot by hand: Safari sticks things in
  // a page drawn smaller too high, by as much as the window lost. (The card
  // doesn't scroll meanwhile.)
  function holdPinned() {
    var p = main && main.querySelector('[data-dnui-tm-pin]');
    if (!p) return;
    p.style.removeProperty('position');
    p.style.removeProperty('top');
    p.style.removeProperty('bottom');
    if (!drawnBack() || !stack || !stack.tm) return;
    p.style.position = 'static';
    var up = Math.min(0, toFoot(p));
    p.style.position = 'relative';
    p.style.top = up + 'px';
    p.style.bottom = 'auto';
  }
  // A short item's pinned part at the card's foot all the same (a long
  // one's sticks there as it scrolls).
  var pinWatch = null;
  function pin() {
    var p = main.querySelector('[data-dnui-tm-pin]');
    if (pinWatch) { pinWatch.disconnect(); pinWatch = null; }
    if (!p) return;
    p.style.removeProperty('margin-top');
    p.style.removeProperty('margin-bottom');
    if (!stack || !stack.tm) return;
    var below = function () { return toFoot(p); };
    // The room left below it in the card (the card is at least its own
    // height, so its content's height says nothing): taken up above it,
    // its foot at the card's, as a long one's sticks (the room after it,
    // a wrapper's padding, drawn over).
    if (main.scrollHeight <= main.clientHeight + 1) {
      var base = parseFloat(getComputedStyle(p).marginTop) || 0, room = below();
      if (room > 1) {
        p.style.marginTop = base + room + 'px';
        var over = main.scrollHeight - main.clientHeight;
        if (over > 0) p.style.marginBottom = (parseFloat(getComputedStyle(p).marginBottom) || 0) - over + 'px';
        // (Measured again: margins that met and merged leave a little.)
        var left = below();
        if (left > .5) {
          p.style.marginTop = parseFloat(p.style.marginTop) + left + 'px';
          p.style.marginBottom = (parseFloat(getComputedStyle(p).marginBottom) || 0) - left + 'px';
        }
      }
    } else if (ends(p)) {
      // A long one's: the card ends with it. Any room after it (the same
      // padding) would draw it up from the foot as the end is reached.
      p.style.position = 'static';
      var tail = main.scrollHeight - main.scrollTop - main.clientHeight + below();
      p.style.removeProperty('position');
      if (tail > .5) p.style.marginBottom = (parseFloat(getComputedStyle(p).marginBottom) || 0) - tail + 'px';
    }
    if (window.ResizeObserver && main.firstElementChild) {
      // (Again when what's in it grows or shrinks: a picture loaded.)
      var at = main, kid = main.firstElementChild, last = kid.offsetHeight;
      pinWatch = new ResizeObserver(function () {
        if (main !== at || root.hasAttribute('data-dnui-vt') || drawnBack() || Math.abs(kid.offsetHeight - last) <= 1) return;
        pin();
      });
      pinWatch.observe(kid);
    }
  }
  // (Its look stays while the list comes forward: the transition draws
  // it from there.)
  function unstack(keepLook) {
    if (!stack) return;
    if (stack.tm) dropTimeline();
    stack.el.remove();
    stack = null;
    root.classList.remove('dnui-stacked');
    if (!keepLook) unlook();
  }
  function unlook() {
    ['--dnui-page', '--dnui-behind-bg', '--dnui-front-gap', '--dnui-front-h', '--dnui-behind-top', '--dnui-behind-sy', '--dnui-behind-filter', '--dnui-stack-field', '--dnui-stack-shadow'].forEach(function (k) { root.style.removeProperty(k); });
  }
  // The field behind cards: a shade below the page's own colour.
  function cardField() {
    var none = /^(transparent|rgba\(0, 0, 0, 0\))$/, c = getComputedStyle(document.body).backgroundColor;
    if (none.test(c)) c = getComputedStyle(document.documentElement).backgroundColor;
    return none.test(c) ? '' : 'color-mix(in oklab,' + c + ' 88%,black)';
  }
  // On a dark page (by the same colour) cards glow faintly instead. The
  // colour is read through a canvas: browsers give it in any space
  // (oklab, display-p3), and the canvas hands back plain red, green, blue.
  function cardGlow() {
    var none = /^(transparent|rgba\(0, 0, 0, 0\))$/, c = getComputedStyle(document.body).backgroundColor;
    if (none.test(c)) c = getComputedStyle(document.documentElement).backgroundColor;
    if (none.test(c)) return '';
    var v;
    try {
      var x = document.createElement('canvas').getContext('2d');
      x.canvas.width = x.canvas.height = 1;
      x.fillStyle = c; x.fillRect(0, 0, 1, 1);
      v = x.getImageData(0, 0, 1, 1).data;
    } catch (_) { return ''; }
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] < 90 ? '0 0 0 1px rgb(255 255 255/.1),0 0 56px 6px color-mix(in oklab,var(--dnui-tint,#8a7cff) 42%,transparent),0 30px 70px -16px rgb(0 0 0/.55)' : '';
  }
  function cardsOff() { try { return localStorage.getItem('dnui-page-motion') === 'off'; } catch (_) { return false; } }
  function signal(el, name) {
    var e;
    try { e = new CustomEvent(name, { bubbles: true }); } catch (_) { e = document.createEvent('Event'); e.initEvent(name, true, false); }
    el.dispatchEvent(e);
  }

  // Pages fetched, the last dozen kept.
  function get(href) {
    var k = bare(href);
    if (cache[k]) return cache[k];
    var p = cache[k] = fetch(k, { credentials: 'same-origin', cache: 'no-cache' }).then(function (r) {
      var type = r.headers.get('content-type') || '';
      if (!r.ok || type.indexOf('html') < 0) throw new Error(r.status);
      return r.text().then(function (text) { return { text: text, url: r.url || k }; });
    });
    p.catch(function () { if (cache[k] === p) delete cache[k]; });
    order.push(k);
    while (order.length > 12) delete cache[order.shift()];
    return p;
  }

  // Which links load in place: the site's own pages, not files, new
  // windows, downloads or a place on this page.
  function target(a) {
    if (!a || a.hasAttribute('download') || a.hasAttribute('data-dnui-do') || a.hasAttribute('data-dnui-reload')
        || (a.target && a.target !== '_self') || /(^|\s)external(\s|$)/.test(a.getAttribute('rel') || '')) return null;
    var url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return null;
    if (/\.[a-z0-9]{1,5}$/i.test(url.pathname) && !/\.html?$/i.test(url.pathname)) return null;
    if (url.pathname === location.pathname && url.search === location.search && (url.hash || a.getAttribute('href').charAt(0) === '#')) return null;
    if (a.closest('[contenteditable]')) return null;
    return url;
  }

  // The page's own head: its title, tags and styles.
  function styleKey(el, base) {
    return el.tagName === 'STYLE' ? 's ' + el.textContent : 'l ' + new URL(el.getAttribute('href'), base).href;
  }
  function headStyles(doc) { return doc.head.querySelectorAll('style, link[rel="stylesheet"]'); }
  var owned = {};
  each(headStyles(document), function (el) { owned[styleKey(el, location.href)] = el; });
  function metas(doc) {
    var list = [];
    each(doc.head.querySelectorAll('meta[name], meta[property]'), function (m) {
      var attr = m.hasAttribute('name') ? 'name' : 'property', name = m.getAttribute(attr);
      if (name !== 'viewport') list.push([attr, name, m.getAttribute('content') || '']);
    });
    return list;
  }
  function findMeta(attr, name) {
    var found = null;
    each(document.head.querySelectorAll('meta[' + attr + ']'), function (m) { if (m.getAttribute(attr) === name) found = m; });
    return found;
  }
  var shownMetas = metas(document);
  // New stylesheets go in before the swap (and are waited for, briefly),
  // so the page never shows unstyled; the old page's go after it.
  function addStyles(doc, base) {
    var wanted = {}, waits = [];
    each(headStyles(doc), function (s) {
      var k = styleKey(s, base);
      wanted[k] = true;
      if (owned[k]) return;
      var n;
      if (s.tagName === 'STYLE') { n = document.createElement('style'); n.textContent = s.textContent; }
      else {
        n = document.createElement('link');
        n.rel = 'stylesheet';
        n.href = new URL(s.getAttribute('href'), base).href;
        if (s.media) n.media = s.media;
        waits.push(new Promise(function (done) { n.onload = n.onerror = done; setTimeout(done, 1500); }));
      }
      document.head.appendChild(n);
      owned[k] = n;
    });
    return { wanted: wanted, ready: Promise.all(waits) };
  }
  function dropStyles(wanted) {
    Object.keys(owned).forEach(function (k) {
      if (wanted[k]) return;
      var el = owned[k];
      if (el.parentNode) el.parentNode.removeChild(el);
      delete owned[k];
    });
  }
  function applyHead(doc, url) {
    document.title = doc.title;
    var next = metas(doc), keep = {};
    next.forEach(function (m) {
      keep[m[0] + ' ' + m[1]] = true;
      var el = findMeta(m[0], m[1]);
      if (!el) { el = document.createElement('meta'); el.setAttribute(m[0], m[1]); document.head.appendChild(el); }
      el.setAttribute('content', m[2]);
    });
    shownMetas.forEach(function (m) {
      var el = !keep[m[0] + ' ' + m[1]] && findMeta(m[0], m[1]);
      if (el) el.parentNode.removeChild(el);
    });
    shownMetas = next;
    var c = doc.head.querySelector('link[rel="canonical"]'), live = document.head.querySelector('link[rel="canonical"]');
    if (c) {
      if (!live) { live = document.createElement('link'); live.rel = 'canonical'; document.head.appendChild(live); }
      live.href = new URL(c.getAttribute('href'), url.href).href;
    } else if (live) live.parentNode.removeChild(live);
    var lang = doc.documentElement.getAttribute('lang');
    if (lang) root.setAttribute('lang', lang);
  }

  // The page's class and values on the body.
  var bodyClass = document.body.className, bodyStyle = document.body.getAttribute('style') || '';
  function applyBody(doc) {
    var b = document.body;
    bodyClass.split(/\s+/).forEach(function (c) { if (c) b.classList.remove(c); });
    bodyStyle.split(';').forEach(function (p) { var n = p.split(':')[0].trim(); if (n) b.style.removeProperty(n); });
    bodyClass = doc.body.className;
    bodyStyle = doc.body.getAttribute('style') || '';
    bodyClass.split(/\s+/).forEach(function (c) { if (c) b.classList.add(c); });
    bodyStyle.split(';').forEach(function (p) {
      var i = p.indexOf(':');
      if (i > 0) b.style.setProperty(p.slice(0, i).trim(), p.slice(i + 1).trim());
    });
  }

  // Shared blocks: each stays unless the next page has it otherwise (not
  // there, or with other content), compared as the server sent them.
  function sharedIn(doc) {
    var list = [];
    each(doc.body.querySelectorAll('[data-dnui-shared]'), function (el) {
      if (el.parentElement.closest('[data-dnui-shared]') || el.closest('[data-dnui-main]')) return;
      list.push(el);
    });
    return list;
  }
  function plain(el) {
    var c = el.cloneNode(true);
    each(c.querySelectorAll('[aria-current]'), function (x) { x.removeAttribute('aria-current'); });
    return c.outerHTML;
  }
  var sent = null;
  function remember(doc) {
    sent = {};
    sharedIn(doc).forEach(function (el) { sent[el.getAttribute('data-dnui-shared')] = plain(el); });
  }
  // During a transition each shared block is a layer of its own, held
  // still while the page moves (sharedStillCSS).
  // One hidden on a page (a header that waits for the landing to scroll
  // away) isn't held there: it fades out going to that page, and in
  // leaving it, rather than staying until the end and then going at once.
  function still(on) {
    sharedIn(document).forEach(function (el) {
      el.style.viewTransitionName = on && shows(el) ? 'dnui-shared-' + el.getAttribute('data-dnui-shared') : '';
    });
  }
  function shows(el) {
    var how = { opacityProperty: true, visibilityProperty: true };
    if (!el.checkVisibility) return true;
    if (!el.checkVisibility(how)) return false;
    var kids = el.children;
    if (!kids.length) return true;
    for (var i = 0; i < kids.length; i++) if (kids[i].checkVisibility(how)) return true;
    return false;
  }
  function applyShared(doc, nextMain) {
    var live = {}, keep = {}, added = [];
    sharedIn(document).forEach(function (el) { live[el.getAttribute('data-dnui-shared')] = el; });
    var lastAfter = main;
    sharedIn(doc).forEach(function (n) {
      var k = n.getAttribute('data-dnui-shared'), el = live[k];
      var before = !!(n.compareDocumentPosition(nextMain) & 4);
      keep[k] = true;
      if (el && (sent ? sent[k] === plain(n) : true)) { if (!before) lastAfter = el; return; }
      var fresh = document.importNode(n, true);
      if (el) el.parentNode.replaceChild(fresh, el);
      else if (before) main.parentNode.insertBefore(fresh, main);
      else lastAfter.parentNode.insertBefore(fresh, lastAfter.nextSibling);
      if (!before) lastAfter = fresh;
      added.push(fresh);
    });
    Object.keys(live).forEach(function (k) {
      if (keep[k]) return;
      signal(live[k], 'dnui:viewhide');
      live[k].parentNode.removeChild(live[k]);
    });
    remember(doc);
    return added;
  }

  // Scripts: the runtimes and libraries run once; a page's own scripts run
  // when it comes in, in order, each after the one before has loaded.
  var ran = {};
  // The page's own, including those after this one (which aren't parsed
  // yet as it runs): run again, a runtime would act twice on each click.
  function ranAlready() { each(document.scripts, function (s) { ran[s.src ? s.src : 't ' + s.textContent] = true; }); }
  ranAlready();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ranAlready);
  function runnable(s) { return !s.type || /^(text|application)\/javascript$|^module$/i.test(s.type); }
  // One of the site's own scripts already run with other parameters
  // can't run again in the same page. (Another site's, in the page's own
  // part, is an embed for this page, as Micro.blog's conversation.js or a
  // gist: it runs each time, see embed().)
  function clashes(doc, base) {
    var clash = false;
    each(doc.querySelectorAll('[data-dnui-main] script[src]'), function (s) {
      var u = new URL(s.getAttribute('src'), base), here = u.origin + u.pathname;
      if (ran[u.href] || u.origin !== new URL(base).origin) return;
      Object.keys(ran).forEach(function (k) {
        if (k.charAt(0) === 't' && k.charAt(1) === ' ') return;
        try { var o = new URL(k); if (o.origin + o.pathname === here) clash = true; } catch (_) {}
      });
    });
    return clash;
  }
  // Another site's script in the page's own part: an embed for this page.
  function embed(s, key, base) {
    return !!s.closest && !!s.closest('[data-dnui-main]') && new URL(key).origin !== new URL(base).origin;
  }
  function run(list, base) {
    return list.reduce(function (chain, s) {
      return chain.then(function () {
        if (!runnable(s)) return;
        // In the page (the new part, a shared block), or the next page's
        // own, to add at the end.
        var placed = document.documentElement.contains(s);
        var src = s.getAttribute('src'), key = src ? new URL(src, base).href : 't ' + s.textContent;
        if (ran[key] && (src || !placed) && !embed(s, key, base)) { if (placed) s.parentNode.removeChild(s); return; }
        ran[key] = true;
        var n = document.createElement('script');
        each(s.attributes, function (a) { n.setAttribute(a.name, a.value); });
        function put() { if (placed) s.parentNode.replaceChild(n, s); else document.body.appendChild(n); }
        if (!src) { n.textContent = s.textContent; put(); return; }
        n.src = key;
        n.async = false;
        // Scripts written for a loading page write into it where they are,
        // all they wrote at once (an element opened in one write may close
        // in another).
        var write = document.write, writeln = document.writeln, wrote = '', over = false;
        return new Promise(function (done) {
          var finish = function () {
            if (over) return;
            over = true;
            document.write = write; document.writeln = writeln;
            if (wrote && n.parentNode) n.parentNode.insertBefore(document.createRange().createContextualFragment(wrote), n);
            done();
          };
          document.write = function () { wrote += Array.prototype.join.call(arguments, ''); };
          document.writeln = function () { document.write(Array.prototype.join.call(arguments, '') + '\n'); };
          n.onload = n.onerror = finish;
          setTimeout(finish, 8000);
          put();
        });
      });
    }, Promise.resolve());
  }

  // Links outside the page's own part mark the page that's showing.
  function markCurrent() {
    var here = location.pathname.replace(/index\.html?$/i, '');
    each(document.querySelectorAll('a[href]'), function (a) {
      if (a.closest('[data-dnui-main]')) return;
      var url = new URL(a.href, location.href);
      var on = url.origin === location.origin && url.pathname.replace(/index\.html?$/i, '') === here && !url.hash && (!url.search || url.search === location.search);
      if (on) a.setAttribute('aria-current', 'page');
      else if (a.getAttribute('aria-current') === 'page') a.removeAttribute('aria-current');
    });
  }

  // Tells screen readers the page changed.
  var notice = document.createElement('div');
  notice.setAttribute('aria-live', 'polite');
  notice.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
  document.body.appendChild(notice);

  // Back to where a page was read: it may not be that long yet (its
  // pictures still taking their room), so the place is kept for a moment
  // as it grows, until the visitor scrolls themselves.
  // Firefox, a page swapped in with its transition: the window doesn't
  // scroll until the transition is over (on Windows, a scroll during one
  // was lost: the window stayed on the old place, blank, until scrolled).
  // The page is moved instead: shifted so the place it lands on is in the
  // window from its first frame, and kept there as what's above it loads;
  // once the transition's over, the shift comes off and the window
  // scrolls by as much in the same moment, so nothing seen moves.
  // (`target(shift)`: where the window is to be, in the page as laid out.)
  var lift = null;
  function liftTo(target) {
    var els = [], at = null;
    // (What's in a wrapper with no box of its own, `display: contents`,
    // moved itself: the wrapper can't be. What's pinned absolutely, moved
    // by a translation, its own place left as it is. What sticks to the
    // top, put where it would be stuck with the window where it's going:
    // left to stick, it goes with the end of a shorter page.)
    function gather(list) {
      each(list, function (c) {
        if (c === at) return;
        var cs = getComputedStyle(c);
        if (cs.display === 'contents') { gather(c.children); return; }
        if (cs.display === 'none' || cs.position === 'fixed') return;
        var sticks = cs.position === 'sticky' ? parseFloat(cs.top) : NaN, stuck = !isNaN(sticks);
        els.push({ el: c, pos: c.style.position, top: c.style.top, translate: c.style.translate,
                   rel: cs.position === 'static' || stuck, stuck: stuck, sticks: sticks, put: 0,
                   base: cs.position === 'relative' ? parseFloat(cs.top) || 0 : 0,
                   by: !stuck && /^(absolute|sticky)$/.test(cs.position) ? 'translate' : 'top' });
      });
    }
    // All that goes with the page: what's in it, and what's beside it (the
    // header, the footer, the glow behind its top). A footer left where it
    // was showed over the page, part way up the window, until the end.
    gather(main.children);
    for (at = main; at.parentElement && at !== document.body; at = at.parentElement) gather(at.parentElement.children);
    els.forEach(function (x) { if (x.rel) x.el.style.position = 'relative'; if (x.stuck) x.el.style.top = '0px'; });
    lift = { s: window.scrollY, els: els, target: target, shift: 0, t: 0, owner: moment };
    relift();
  }
  // (As far down as the page goes, the room kept for the shift not counted.)
  function liftLimit() {
    var b = document.body, r = b.getBoundingClientRect();
    return Math.max(0, r.bottom + window.scrollY + (parseFloat(getComputedStyle(b).marginBottom) || 0) - window.innerHeight);
  }
  function relift() {
    var l = lift;
    if (!l) return;
    l.t = Math.max(0, Math.min(l.target(l.shift), liftLimit()));
    var shift = Math.round(l.s - l.t);
    if (shift !== l.shift) {
      l.shift = shift;
      l.els.forEach(function (x) { if (x.by === 'translate') x.el.style.translate = '0 ' + shift + 'px'; else if (!x.stuck) x.el.style.top = x.base + shift + 'px'; });
    }
    l.els.forEach(function (x) {
      if (!x.stuck) return;
      var own = x.el.getBoundingClientRect().top + window.scrollY - x.put;
      var put = Math.round(l.s + Math.max(own - l.t, x.sticks) - own);
      if (put !== x.put) { x.put = put; x.el.style.top = put + 'px'; }
    });
    requestAnimationFrame(function () { if (lift === l) relift(); });
  }
  // (`go`: and scrolled there; a swap after this one, starting, leaves the
  // window where it is.)
  function unlift(go) {
    var l = lift;
    if (!l) return;
    lift = null;
    var theirs = window.scrollY - l.s;
    l.els.forEach(function (x) { x.el.style.top = x.top; x.el.style.translate = x.translate; if (x.rel) x.el.style.position = x.pos; });
    root.style.removeProperty('min-height');
    if (!go) return;
    var t = Math.max(0, Math.min(l.target(0), liftLimit())) + theirs;
    var smooth = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo({ top: t, left: 0, behavior: 'instant' });
    root.style.scrollBehavior = smooth;
    note('unlift', 'y=' + Math.round(window.scrollY));
  }

  var letGo = function () {};
  function hold(y, ms) {
    steer();
    var until = Date.now() + (ms || 1500), mine = false;
    function moved() { mine = true; }
    letGo = moved;
    ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (k) { window.addEventListener(k, moved, { once: true, passive: true }); });
    (function again() {
      if (mine || Date.now() > until) {
        ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (k) { window.removeEventListener(k, moved); });
        return;
      }
      if (!lift && Math.abs(window.scrollY - y) > 1) {
        var smooth = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        window.scrollTo({ top: y, left: 0, behavior: 'instant' });
        root.style.scrollBehavior = smooth;
      }
      requestAnimationFrame(again);
    })();
  }

  // Opened at a section: kept there as the page above it takes its room
  // (pictures loading late), for as long as it keeps moving (up to a few
  // seconds), until the visitor scrolls themselves.
  // What's in the window as a page lands somewhere (a section, a place
  // it was) shows at once: an entrance waiting there, on its pictures or
  // on scripts still loading, would leave the window blank.
  function showInView() {
    var h = window.innerHeight;
    each(document.querySelectorAll('[data-dnui-reveal]:not(.dnui-in)'), function (el) {
      if (/^(pulse|shake|wobble)$/.test(el.getAttribute('data-dnui-reveal') || '')) return;
      var r = el.getBoundingClientRect();
      if (r.bottom < -40 || r.top > h + 40 || (!r.width && !r.height)) return;
      el.style.transition = 'none';
      el.classList.remove('dnui-waiting');
      el.classList.add('dnui-in');
      void el.offsetWidth;
      requestAnimationFrame(function () { el.style.transition = ''; });
    });
  }
  // Landing partway down a long page (a project on /projects/, from a
  // search): what's above the place is folded away, not drawn at all, so
  // the place is at the top of the page, where nothing above it can move
  // it while the page loads, and the browser has only the rest to draw.
  // It unfolds in place, the window staying on what it shows: once what's
  // folded has its pictures (so it comes back the size it stays), or at
  // once when the visitor heads up into it or to something in it.
  var folded = null;
  function fold(spot) {
    // (One fold at a time: an earlier one back first, or what it hid would
    // stay hidden.)
    if (folded) unfold(true);
    var els = [];
    for (var el = spot; el && el.parentElement && el !== document.body; el = el.parentElement) {
      if (el === main || !main.contains(el)) break;
      for (var sib = el.previousElementSibling; sib; sib = sib.previousElementSibling) {
        if (/^(SCRIPT|STYLE|TEMPLATE|LINK|META|DIALOG)$/.test(sib.tagName) || sib.hasAttribute('data-dnui-folded')) continue;
        var cs = getComputedStyle(sib);
        if (cs.display === 'none' || cs.position === 'fixed' || cs.position === 'absolute') continue;
        els.push(sib);
      }
    }
    if (!els.length) return false;
    var was = spot.getBoundingClientRect().top + window.scrollY;
    // The pictures nearest above the place (the dozen closest, within two
    // windows of it): fetched now, while folded, so they're in when it
    // unfolds rather than coming in, and growing, before the visitor's eyes.
    var near = [];
    els.forEach(function (x) {
      each(x.querySelectorAll('img'), function (i) {
        var t = i.getBoundingClientRect().top + window.scrollY;
        if (was - t < window.innerHeight * 2) near.push({ i: i, t: t });
      });
    });
    near.sort(function (a, b) { return b.t - a.t; }).slice(0, 12).forEach(function (n) { if (n.i.loading === 'lazy') n.i.loading = 'eager'; });
    els.forEach(function (x) { x.setAttribute('data-dnui-folded', ''); });
    var f = folded = { els: els, spot: spot, at: now() };
    root.classList.add('dnui-folded');
    anchor = null;
    window.addEventListener('wheel', foldWheel, { passive: false });
    // (How much is folded away, for where it's scrolled to as kept for Back.)
    f.shift = Math.max(0, was - (spot.getBoundingClientRect().top + window.scrollY));
    // Its pictures that load with the page (not the lazy ones: those wait
    // until they're neared, after it's back): in, then back in place when
    // the page is idle, unless the visitor's scrolled up into it first.
    var waits = [];
    els.forEach(function (x) {
      each(x.querySelectorAll('img'), function (i) {
        if (i.complete || i.loading === 'lazy') return;
        waits.push(new Promise(function (ok) { i.addEventListener('load', ok); i.addEventListener('error', ok); }));
      });
    });
    note('fold', '#' + (spot.id || '') + ' ' + els.length + ' pictures=' + waits.length);
    // (Never while a swap's transition runs: the page moving under it left
    // Firefox showing nothing until scrolled. After it, with the rest.)
    var waited = 0;
    function unfoldStill() {
      if (folded !== f) return;
      if ((root.hasAttribute('data-dnui-vt') || lift) && (waited += 100) < 5000) { setTimeout(unfoldStill, 100); return; }
      unfold();
    }
    Promise.race([Promise.all(waits), new Promise(function (ok) { setTimeout(ok, 10000); })]).then(function () {
      setTimeout(function () {
        (window.requestIdleCallback || function (fn) { setTimeout(fn, 200); })(unfoldStill, { timeout: 1500 });
      }, 600);
    });
    return true;
  }
  // What was folded, back in place at once, the window staying on what it
  // shows. (`going`: on the way somewhere else, which sets the scroll
  // itself: WebKit would let this one win over it.)
  function unfold(going) {
    var f = folded;
    if (!f) return false;
    folded = null;
    window.removeEventListener('wheel', foldWheel, { passive: false });
    var smooth = root.style.scrollBehavior, before = f.spot.getBoundingClientRect().top;
    f.els.forEach(function (x) { x.removeAttribute('data-dnui-folded'); });
    root.classList.remove('dnui-folded');
    if (!going) {
      root.style.scrollBehavior = 'auto';
      window.scrollBy({ top: f.spot.getBoundingClientRect().top - before, left: 0, behavior: 'instant' });
      root.style.scrollBehavior = smooth;
    }
    // (What came back isn't growth for the anchoring to make up for.)
    reanchor();
    note('unfold', '#' + (f.spot.id || '') + ' y=' + Math.round(window.scrollY) + (going ? ' going' : ''));
    return true;
  }
  // What's in the window stays still as things above it grow (pictures
  // coming in, as the visitor scrolls up fast past them): the page keeps
  // an element near the top of the window as its anchor, and where it is
  // in the page's layout (not counting an entrance's transform); whenever
  // the page changes size, or scrolls, and something above has moved it,
  // the page moves by as much. The page's own, in every browser, in place
  // of the browser's (`overflow-anchor: none`): Safari has none, and
  // Chromium's stops whenever something around what it holds changes its
  // transform, as every entrance does.
  var anchor = null, anchorTop = 0;
  function layoutTop(el) { var t = 0; for (var x = el; x; x = x.offsetParent) t += x.offsetTop; return t; }
  function anchorOff() { return (stack && stack.tm) || root.hasAttribute('data-dnui-vt') || !!lift; }
  // (Something near the top of the window, in the page's own part.)
  function reanchor() {
    anchor = null;
    if (anchorOff()) return;
    var ys = [110, 200, 320, window.innerHeight / 2];
    for (var k = 0; k < ys.length && ys[k] < window.innerHeight; k++) {
      var el = document.elementFromPoint(window.innerWidth / 2, ys[k]);
      if (el && el !== main && main.contains(el) && el.offsetParent !== null && !el.closest('[data-dnui-folded]') && !pinned(el)) { anchor = el; anchorTop = layoutTop(el); return; }
    }
  }
  // (In something stuck to the window, which moves in the layout as the
  // page scrolls: no anchor.)
  function pinned(el) {
    for (var x = el; x && x !== main && x !== document.body; x = x.parentElement) if (/^(sticky|fixed)$/.test(getComputedStyle(x).position)) return true;
    return false;
  }
  // (What moved it since, made up; then a new one if it's no longer near
  // the top of the window.)
  function anchorCheck(repick) {
    if (anchorOff()) { anchor = null; return; }
    if (anchor && anchor.isConnected && anchor.offsetParent !== null) {
      var by = layoutTop(anchor) - anchorTop;
      if (Math.abs(by) >= 1) {
        anchorTop += by;
        var smooth = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        window.scrollBy({ top: by, left: 0, behavior: 'instant' });
        root.style.scrollBehavior = smooth;
      }
      if (!repick) return;
      var r = anchor.getBoundingClientRect();
      if (r.bottom > 40 && r.top < window.innerHeight * 0.6) return;
    }
    reanchor();
  }
  if ('ResizeObserver' in window) {
    root.classList.add('dnui-anchoring');
    new ResizeObserver(function () { anchorCheck(false); }).observe(document.body);
    window.addEventListener('scroll', function () { anchorCheck(true); }, { passive: true });
    reanchor();
  }
  // An element kept where it is in the window a while (pictures above it
  // still coming in: for as long as any of them is, lazy ones too, up to
  // twenty seconds), until the visitor scrolls.
  var keeping = null;
  // (`live`: the visitor's already scrolling this way, and any turn of the
  // wheel is theirs, not the end of an earlier scroll.)
  function keep(el, above, live) {
    if (keeping) keeping();
    var want = el.getBoundingClientRect().top, start = Date.now(), until = start + 1500, mine = false, began = live ? -Infinity : now();
    var imgs = [];
    (above || []).forEach(function (x) { each(x.querySelectorAll('img'), function (i) { imgs.push(i); }); });
    var checked = 0;
    function waiting() {
      if (Date.now() - checked < 250) return true;
      checked = Date.now();
      imgs = imgs.filter(function (i) { return i.isConnected && !i.complete; });
      return imgs.length > 0;
    }
    var kinds = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    function moved(e) { if (e.type === 'wheel' && wheelRun <= began) return; mine = true; }
    keeping = function () { mine = true; };
    kinds.forEach(function (k) { window.addEventListener(k, moved, { passive: true }); });
    (function again() {
      if (imgs.length && Date.now() > until && Date.now() < start + 20000 && waiting()) until = Date.now() + 300;
      if (mine || Date.now() > until || !el.isConnected) { kinds.forEach(function (k) { window.removeEventListener(k, moved); }); return; }
      var off = Math.round(el.getBoundingClientRect().top - want);
      if (!lift && Math.abs(off) > 1) {
        var smooth = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        window.scrollBy({ top: off, left: 0, behavior: 'instant' });
        root.style.scrollBehavior = smooth;
        until = Math.min(start + 6000, Date.now() + 1500);
      }
      requestAnimationFrame(again);
    })();
  }
  // The visitor heading up, anywhere on the page (a new turn of the
  // wheel, a key), or touching it at all (before a drag starts moving
  // it), or going to something folded: unfolded first, at once, so
  // scrolling never meets a wall. That turn of the wheel moves the page
  // from where it is once unfolded, not from where it was (WebKit would
  // otherwise apply it to the old place, over the unfolding).
  // (Listened for only while folded: a wheel listener that may hold the
  // page still makes the browser wait on the page for every turn.)
  function foldWheel(e) {
    if (!folded || e.deltaY >= 0 || wheelRun <= folded.at || e.ctrlKey) return;
    if (e.cancelable) e.preventDefault();
    unfold();
    var px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    var smooth = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollBy({ top: e.deltaY * px, left: e.deltaX * px, behavior: 'instant' });
    root.style.scrollBehavior = smooth;
  }
  window.addEventListener('keydown', function (e) {
    if (!folded || e.defaultPrevented || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable)) return;
    if (e.key === 'Home' || e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) unfold();
  });
  window.addEventListener('touchstart', function () { if (folded) unfold(); }, { passive: true });
  window.addEventListener('click', function (e) {
    if (!folded) return;
    var a = e.target.closest && e.target.closest('a[href*="#"]');
    if (!a) return;
    var u = new URL(a.getAttribute('href'), location.href), el = null;
    if (path(u) !== path(location)) return;
    try { el = document.getElementById(decodeURIComponent(u.hash.slice(1))); } catch (_) {}
    if (el && el.closest('[data-dnui-folded]')) unfold();
  }, true);
  // (What a landing did, for when one goes wrong: __dnuiNavLog in the console.)
  function note(what, more) {
    var log = window.__dnuiNavLog = window.__dnuiNavLog || [];
    log.push(Math.round(performance.now()) + ' ' + what + (more ? ' ' + more : ''));
    if (log.length > 60) log.shift();
  }
  // (Let go of at once when the page is sent somewhere else: Back to the
  // top of it, say.)
  var dropHold = function () {};
  // A date's place in a list of posts (`/archive/#2026-11` and
  // `#2026-11-07`, which `/2026/11/` and `/2026/11/07/` go to): the
  // month's heading, or the first of the day's posts, with all of them
  // marked for a moment. A day with none: its month.
  function dated(hash) {
    var d = /^#(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(hash || ''), found = [];
    if (!d) return null;
    if (d[3]) each(main.querySelectorAll('a[href*="/' + d[1] + '/' + d[2] + '/' + d[3] + '/"]'), function (a) {
      var row = a.closest('li, article, p') || a;
      if (found.indexOf(row) < 0) found.push(row);
    });
    if (!found.length) { var month = document.getElementById(d[1] + '-' + d[2]); if (month) found.push(month); }
    found.forEach(function (el) {
      el.classList.add('dnui-dated');
      setTimeout(function () { el.classList.remove('dnui-dated'); }, 4000);
    });
    return found[0] || null;
  }
  function holdAt(el, depth) {
    depth = depth || 0;
    steer();
    dropHold();
    var start = Date.now(), began = now(), until = start + 1500, mine = false, coasting = 0, kinds = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    dropHold = function () { mine = true; };
    // A scroll still coasting from before (the search's list flicked just
    // before a result was chosen) isn't the visitor's own, and doesn't move
    // this page either, even once the hold is over, until it stops.
    function moved(e) {
      if (e.type === 'wheel' && wheelRun <= began) { coasting = Date.now(); if (e.cancelable) e.preventDefault(); return; }
      mine = true;
      window.removeEventListener('wheel', moved);
    }
    kinds.forEach(function (k) { window.addEventListener(k, moved, { passive: k !== 'wheel' }); });
    // (Entrances come in at once meanwhile, rather than fading in late;
    // what's in the window now, and as it settles, shows.)
    var mark = window.__dnuiSettling = {};
    showInView();
    [500, 1500, 3000].forEach(function (ms) { setTimeout(showInView, ms); });
    note('hold', '#' + (el.id || ''));
    (function again() {
      if (mine || Date.now() > until) {
        kinds.forEach(function (k) { if (k !== 'wheel') window.removeEventListener(k, moved); });
        // (The wheel's, once nothing's coasting: left until a wheel turned,
        // it kept the whole page it was for, and slowed scrolling.)
        (function rest() {
          if (Date.now() - coasting < 400) setTimeout(rest, 200); else window.removeEventListener('wheel', moved);
        })();
        if (window.__dnuiSettling === mark) window.__dnuiSettling = null;
        return;
      }
      var off = Math.round(el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0)) + depth;
      if (!lift && Math.abs(off) > 1) {
        var smooth = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        var was = window.scrollY;
        window.scrollBy({ top: off, left: 0, behavior: 'instant' });
        root.style.scrollBehavior = smooth;
        if (window.scrollY !== was) { until = Math.min(start + 8000, Date.now() + 1500); showInView(); }
      }
      requestAnimationFrame(again);
    })();
  }

  // (Keeping what else is there: a photo open full screen, say.)
  // How far into the place the address names it's scrolled (partway down
  // a project), kept with where it was: a reload or Back comes to that
  // place, as far into it, wherever pictures above it put it by then.
  function keepDepth(state, hash) {
    var el = null;
    if (hash == null) hash = location.hash;
    try { el = hash && !dated(hash) ? document.getElementById(decodeURIComponent(hash.slice(1))) : null; } catch (_) {}
    if (!el) { delete state.into; delete state.intoId; return; }
    var d = Math.round(-(el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0)));
    // (Or not quite up to it yet: still being read, its top a little way
    // down; or past its end, in the gap before the next.)
    if (d > -innerHeight / 2 && d < el.offsetHeight + innerHeight) { state.into = d; state.intoId = el.id; }
    // (Measured as the page goes, a browser may give nonsense: what was
    // kept for this place stands.)
    else if (state.intoId !== el.id) { delete state.into; delete state.intoId; }
  }

  // (How far, kept for it; null when there's none.)
  function intoFor(state, el) {
    return state && el && state.intoId === el.id && typeof state.into === 'number' ? state.into : null;
  }
  function save() {
    var state = {};
    for (var k in (history.state || {})) state[k] = history.state[k];
    // (Folded: where it would be with what's folded back.)
    state.dnuiPage = true; state.n = state.n || 0; state.y = window.scrollY + (folded ? folded.shift || 0 : 0);
    keepDepth(state);
    try { history.replaceState(state, ''); } catch (_) {}
  }

  // A browser may hold on to the function a transition was given for good
  // (Safari does), and with it all it can see: the transition itself, say,
  // and so every picture it took of the page, hundreds of megabytes each
  // time. So it's given one that lets go once it has run.
  function once(fn) { return function () { var f = fn; fn = null; if (f) f(); }; }
  // Those pictures go when the script's own memory is next tidied, which
  // Safari does as that grows, the pictures not counted: a block it counts
  // (never written to, so it costs nothing) has it tidy soon.
  var tidying = 0;
  function tidy() {
    if (!/Apple/.test(navigator.vendor || '')) return;
    clearTimeout(tidying);
    tidying = setTimeout(function () { try { new ArrayBuffer(1.28e8); } catch (_) {} }, 60);
  }
  function show(doc, next, url, push, y, back) {
    var style = next.getAttribute('data-dnui-main') || main.getAttribute('data-dnui-main') || 'none';
    var plan = null, early = null;
    // The page showing, read again: in place, nothing moving (an item in
    // front of its list stays there).
    if (refreshing) { style = 'none'; if (stack) plan = 'restack'; }
    if (style === 'cards') {
      if (cardsOff()) style = 'fade';
      else {
        var to = path(url), fromList = listOf(shown) || termListOf(shown), toList = listOf(to) || termListOf(to);
        // A link that opens its page with the card swap, never in front of
        // a list (a search result: it's from anywhere, not from the list).
        var swapping = !!(fromLink && fromLink.closest && fromLink.closest('[data-dnui-swap]'));
        // Back (or Forward) to an item that was left in the stack of items:
        // the stack again, as it was (its place, its categories).
        if (entering && entering.item === to) { plan = 'resume'; style = 'stack'; }
        else if (!push && parked[step] && parked[step].item === to) { plan = 'resume'; style = 'stack'; }
        // A step through the list's items, older or newer.
        else if (stack && stack.tm && stack.tm.going) plan = style = 'step';
        // Paging through a section: no transition, it's the same place.
        else if (fromList && fromList === toList) style = 'none';
        // An item from a list: stacked in front of it, its items to step
        // through. (Not from a link on the list that isn't in one of its
        // cards: a photo in a gallery opens as any page does, a card swapped
        // in. Nor one the list doesn't have, Back or Forward to a post from
        // a list it isn't in: there's nothing to step through, so it's a
        // card swapped in too; never an item alone in front of the list.)
        else if (fromList && !toList && !termOf(url) && !swapping && !(fromLink && !from && main.contains(fromLink))
                 && main.hasAttribute('data-dnui-timeline') && (early = queueOf(main, new URL(shown, location.href).href, to, fromLink))) plan = style = 'stack';
        // The item in front's own address (its date, say): it opens on its
        // own, a card swapped in, the stack put away.
        else if (stack && stack.tm && to === shown) back = along(url, back, shown);
        // Back to the list behind: the item goes, the list comes forward.
        else if (stack && (to === stack.path || stack.places.indexOf(to) >= 0)) plan = style = 'unstack';
        // An item from an item: one of the stack's comes to the front,
        // the stack staying; any other (a link in a post to another post)
        // is a card swapped in, the stack kept for Back.
        else if (stack && stack.tm && !toList && !termOf(url) && !swapping && stack.tm.items.some(function (it) { return it.path === to; })) plan = style = 'restack';
        else back = along(url, back, stack ? stack.path : shown);
      }
    }
    // Back (or Forward) to the page a card swap is leaving, while it plays:
    // the swap ran back to where it began; the page goes in under it, still.
    // (Shown as it was when left: its entrances don't play again.)
    if (reversing) { style = 'none'; each(next.querySelectorAll('[data-dnui-reveal]'), function (el) { el.classList.add('dnui-in'); }); }
    // A link back to the list behind (not Back): the list comes forward
    // just as it waited, then scrolls to where the link goes (the top of
    // the page, or its section). Another part of it coming forward
    // instead would flash in over the copy.
    // Firefox loses where a page is moved to during its transition (on
    // Windows: the window stays on the old place, blank, until scrolled,
    // which a nudge just after doesn't mend). A page swapped in is shifted
    // into place instead, the window scrolled once it's over (`lift`); one
    // of the list's stack landing partway down (where it was left, its
    // place) goes in at once there, as for less motion.
    var gecko = /\bFirefox\//.test(navigator.userAgent);
    var plain = gecko && !!plan && !!(url.hash || y || places(next)[path(url)] || (plan === 'unstack' && stack && stack.y));
    var lifting = gecko && !plan && style !== 'none' && !!document.startViewTransition && !reduced();
    var returning = plan === 'unstack' && push && stack && document.startViewTransition && !reduced() && !plain ? stack.y : 0, later = null;
    // Opened from a card in the list: the card itself becomes the page.
    var card = plan === 'stack' ? from : null, left = shown, cardBox = null, cardMark = null;
    var link = plan === 'stack' ? fromLink : null, going = plan === 'step' ? stack.tm.going : null, queue = null;
    if (stack && stack.tm) stack.tm.going = null;
    // Not stepping after all (cards turned off): it's a plain change of item.
    // (Not Back or Forward out of the stack's place in history, to a page
    // that's one of its items: that's the page as it was, on its own.)
    if (going === null && stack && stack.tm && style !== 'step' && path(url) !== shown && !listOf(path(url)) && stack.tm.items.some(function (it) { return it.path === path(url); })) going = { to: indexIn(stack.tm, path(url)), plain: true };
    // Leaving the stack of items for another page (not the list, not
    // another of its items), or for another stack: kept, for Back to come
    // back to.
    var anew = plan === 'resume' && entering && entering.item === path(url);
    if (stack && stack.tm && plan !== 'step' && plan !== 'unstack' && (anew || (!(going && going.plain) && (path(url) !== shown || (push === true && !refreshing))))) park();
    var snap = plan === 'resume' ? (entering && entering.item === path(url) ? entering : parked[step]) : null;
    entering = null;
    refreshing = false;
    from = null; fromLink = null;
    var styles = addStyles(doc, url.href);
    var hrefs = doc.querySelectorAll('script');
    return styles.ready.then(function () {
      if (push) {
        save();
        // A step in time takes the item's place in history: Back is the list.
        if (push === 'replace') history.replaceState({ dnuiPage: true, n: step, y: 0 }, '', url.href);
        else history.pushState({ dnuiPage: true, n: ++step, y: 0 }, '', url.href);
      }
      lastHash = location.hash;
      var fresh, swapped = false, added = [], landed = false;
      function swap() {
        if (swapped) return;
        swapped = true;
        // (Lifting: the page made no shorter than the window's place, so
        // the window isn't moved by the new page being shorter.)
        unlift(false);
        if (lifting && moving) root.style.minHeight = (window.scrollY + window.innerHeight) + 'px';
        each(main.querySelectorAll('video, audio'), function (m) { try { m.pause(); } catch (_) {} });
        signal(main, 'dnui:viewhide');
        root.classList.remove('dnui-tm-opening');
        var leaving = main;
        fresh = document.importNode(next, true);
        added = applyShared(doc, next);
        if (moving) still(true);
        // (Not in the list's copy behind: two of one name stop the transition.)
        if (card) card.style.removeProperty('view-transition-name');
        // The list's items, to step through from the one opened.
        if (plan === 'stack') queue = early;
        // (From a category's page: that category chosen, the rest to come
        // back to with All.)
        var fromTerm = plan === 'stack' && termListOf(left);
        if (fromTerm && queue) {
          var title = leaving.querySelector('h1') || document.querySelector('h1');
          var named = (title ? title.textContent : '').replace(/\s+/g, ' ').trim() || decodeURIComponent(fromTerm.split('/').slice(-2)[0]);
          var term = termOf(new URL(fromTerm, location.href));
          if (term) { term.name = named; queue.picked = [term]; queue.filter = term.path; queue.all = null; }
        }
        if (snap) queue = { items: snap.items.slice(), at: snap.at, next: snap.next, prev: snap.prev, key: snap.key,
                            picked: snap.picked, filter: snap.filter, all: snap.all, first: snap.first };
        var built = plan === 'stack' ? stackUp(leaving, card, !!queue) : snap ? lightStack(snap) : null;
        // The list coming forward again shows what it had shown: its
        // entrances don't play a second time.
        if (plan === 'unstack' && stack) {
          var was = (stack.el.shadowRoot || stack.el).querySelectorAll('[data-dnui-reveal]'), now = fresh.querySelectorAll('[data-dnui-reveal]');
          if (was.length === now.length) each(now, function (el, i) { if (was[i].classList.contains('dnui-in')) el.classList.add('dnui-in'); });
        }
        main.parentNode.replaceChild(fresh, main);
        main = fresh;
        // At once, before it's drawn (its scripts, and dnui:viewshow, come
        // after): what depends only on the address follows it now.
        signal(fresh, 'dnui:viewswap');
        if (built) {
          unstack(true);
          stack = built;
          document.body.appendChild(stack.el);
          stack.settle();
          root.classList.add('dnui-stacked');
          if (queue) { timeline(queue, leaving); stack.tm.n = step; stack.tm.first = queue.first != null ? queue.first : step; }
          placeFront();
          // (The card's line is drawn once the page is where it opens.)
          var lining = !!cardBox;
        } else if (plan === 'step' || (going && going.plain)) {
          stack.tm.at = going.to;
          stack.tm.n = step;
          layers();
          if (moving && plan === 'step') nameStep(going, true);
          // Back from here shrinks it into its own card, if that was in sight.
          var it = stack.tm.items[going.to];
          stack.card = it.box ? cardFor(it, fresh) : null;
        } else unstack(moving);
        shown = path(url);
        query = url.search;
        dropStyles(styles.wanted);
        applyHead(doc, url);
        applyBody(doc);
        markCurrent();
        var id = url.hash ? decodeURIComponent(url.hash.slice(1)) : '';
        var spot = id ? dated(url.hash) || document.getElementById(id) : null;
        // (Not on a later page of the list: there's nothing above it.)
        var opens = root.classList.contains('dnui-later-page') ? '' : places(fresh)[path(url)];
        if (!spot && !y && opens) spot = document.getElementById(opens);
        if (returning) { later = spot || 'top'; spot = null; y = returning; }
        // (Back or Forward to the place the address names: as far into it
        // as it was, and never folded: a link or a search folds, not
        // history. Without how far, where it was.)
        var depth = spot && id ? intoFor(arriving, spot) : 0;
        var traversing = !!(arriving && arriving.dnuiPage && arriving.y);
        arriving = null;
        if (traversing && spot && id && depth == null) spot = null;
        // At once, not smoothly (a site's scroll-behavior: smooth would
        // show the new page scrolling up from where the old one was).
        var smooth = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        // (The old page's fold went with it.)
        folded = null; root.classList.remove('dnui-folded'); window.removeEventListener('wheel', foldWheel);
        if (spot && (id || opens) && !built && !(stack && stack.tm) && !traversing) fold(spot);
        if (lifting && moving) {
          var lands = spot;
          liftTo(lands ? function (shift) { return lands.getBoundingClientRect().top + window.scrollY - shift - (parseFloat(getComputedStyle(lands).scrollMarginTop) || 0) + (depth || 0); }
                       : function () { return y || 0; });
        }
        else if (spot) { spot.scrollIntoView({ behavior: 'instant' }); if (depth) window.scrollBy({ top: depth, left: 0, behavior: 'instant' }); }
        else window.scrollTo({ top: y || 0, left: 0, behavior: 'instant' });
        root.style.scrollBehavior = smooth;
        if (!spot && y) hold(y);
        // (Kept there while what's above it loads: a section, or a place
        // named in the address, `/projects/#oscars-party`.)
        else if (spot && (id || opens)) holdAt(spot, depth);
        // Landed partway down: shown at once, before it's pictured, and
        // looked at again as the page settles (its scripts in, the swap
        // over), so nothing in the window is left waiting.
        if (spot || y) {
          landed = true;
          showInView();
          [400, 1200, 2500, 5000].forEach(function (ms) { setTimeout(showInView, ms); });
        }
        note('swap', path(url) + (id ? '#' + id : '') + ' y=' + Math.round(lift ? lift.t : window.scrollY) + ' style=' + (plain ? 'plain' : style) + (lift ? ' lifted' : '') + (plan ? ' plan=' + plan : ''));
        // Where it is now, at once: page states (past the opening, a
        // landing's bar) follow before the page is pictured.
        signal(fresh, 'dnui:viewplaced');
        // The stack behind, measured again now the page's own styles and
        // states are in (built before them, its layers showed the wrong
        // lines through the transition, then jumped once it settled).
        if (built && stack.tm) { placeFront(); layers(); if (moving) cascade(); }
        else if (stack && stack.tm) pin();
        if (plan === 'unstack') intoCard(fresh);
        if (typeof lining !== 'undefined' && lining) {
          var front = fresh.getBoundingClientRect(), page = markIn(fresh, front);
          stack.card = { path: path(url), box: cardBox, mark: cardMark, front: front, page: page, q: Math.max(.4, Math.min(1.6, cardMark.w / page.w)),
                         radius: getComputedStyle(root).getPropertyValue('--dnui-grow-radius').trim() || '22px' };
          line(stack.card);
        }
        // Named again now the page is in: what it hides, it hides.
        if (moving) still(true);
      }
      function done() {
        note('done', (moment && moment !== t) ? 'superseded' : '');
        // (Its pseudo-elements gone and the page drawn as it is, a frame
        // on, before the window moves.)
        if (lift && lift.owner === t && !(moment && moment !== t)) { var l = lift; requestAnimationFrame(function () { requestAnimationFrame(function () { if (lift === l && !moment) unlift(true); }); }); }
        if (landed) showInView();
        // (Taken over by the next swap, which tidies up after itself: its
        // own look isn't undone.)
        if (moment && moment !== t) { moving = false; t = null; tidy(); return; }
        if (moment === t) moment = null;
        t = null;
        tidy();
        root.removeAttribute('data-dnui-vt');
        root.removeAttribute('data-dnui-back');
        root.removeAttribute('data-dnui-grow');
        root.style.removeProperty('--dnui-grow-radius');
        root.removeAttribute('data-dnui-into');
        root.removeAttribute('data-dnui-into-card');
        if (intoEl) { intoEl.style.removeProperty('view-transition-name'); intoEl = null; }
        intoing = null;
        root.style.removeProperty('--dnui-cards-field'); root.style.removeProperty('--dnui-cards-shadow');
        if (moving) { moving = false; still(false); }
        if (stack && stack.tm) settleTimeline();
        if (!stack) unlook();
        if (later) {
          var to = later;
          later = null;
          letGo();
          steer();
          if (to === 'top') window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
          else to.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
      var moving = false;
      if (style !== 'none' && document.startViewTransition && !reduced() && !plain) {
        // (A swap still playing, cut short: what it set for its own look goes.)
        if (moment) {
          ['data-dnui-back', 'data-dnui-grow', 'data-dnui-into', 'data-dnui-into-card'].forEach(function (k) { root.removeAttribute(k); });
          if (intoEl) { intoEl.style.removeProperty('view-transition-name'); intoEl = null; }
          intoing = null;
        }
        moving = true;
        root.setAttribute('data-dnui-vt', style);
        if (style === 'cards') { root.style.setProperty('--dnui-cards-field', cardField()); root.style.setProperty('--dnui-cards-shadow', cardGlow()); }
        // The frame holds still, so it's pictured once, already showing
        // where it's going (WebKit draws only that first picture of it).
        markCurrent();
        still(true);
        if (back) root.setAttribute('data-dnui-back', '');
        if (card && !inSight(card)) card = null;
        if (card) { cardBox = card.getBoundingClientRect(); cardMark = markIn(card, cardBox); nameCard(card); }
        // Back to the list it came from, where it was: the page shrinks
        // into its card (the list's copy has it there), fading as it lands.
        if (plan === 'unstack' && stack && stack.card && stack.card.path === left && y === stack.y) into(stack.card);
        if (plan === 'step') nameStep(going, false);
        var t = moment = document.startViewTransition(once(swap));
        momentLeft = left;
        t.finished.then(done, done);
        // A page that isn't drawing never takes the picture the transition waits for.
        setTimeout(function () { if (!swapped) { note('watchdog', 'no picture'); try { if (t) t.skipTransition(); } catch (_) {} swap(); done(); } }, 400);
        // Nor is a swap ever left half done: one still showing after four
        // seconds is ended, the page shown as it is.
        setTimeout(function () { if (t && moment === t && root.hasAttribute('data-dnui-vt')) { note('watchdog', 'stuck swap'); try { t.skipTransition(); } catch (_) {} done(); } }, 4000);
        return (t.updateCallbackDone || Promise.resolve()).then(function () { swap(); return { fresh: fresh, added: added }; },
                                                                   function () { swap(); return { fresh: fresh, added: added }; });
      }
      swap();
      if (stack && stack.tm) settleTimeline();
      // The swap run back is let go: the page under it is what it showed.
      if (reversing) { var r = reversing; reversing = null; r.end(); }
      return { fresh: fresh, added: added };
    }).then(function (shown) {
      // The new part's scripts, then those the page has that this one hasn't.
      var outside = [];
      each(hrefs, function (s) { if (!s.closest('[data-dnui-main]') && !s.closest('[data-dnui-shared]')) outside.push(s); });
      var list = Array.prototype.slice.call(shown.fresh.querySelectorAll('script'));
      shown.added.forEach(function (el) { list = list.concat(Array.prototype.slice.call(el.querySelectorAll('script'))); });
      return run(outside, url.href).then(function () { return run(list, url.href); }).then(function () {
        signal(shown.fresh, 'dnui:viewadded');
        shown.added.forEach(function (el) { signal(el, 'dnui:viewadded'); });
        signal(shown.fresh, 'dnui:viewshow');
        if (push) {
          var heading = shown.fresh.querySelector('h1') || shown.fresh.querySelector('h2');
          if (heading) {
            if (!heading.hasAttribute('tabindex')) { heading.setAttribute('tabindex', '-1'); heading.setAttribute('data-dnui-arrival', ''); }
            try { heading.focus({ preventScroll: true }); } catch (_) {}
          }
        }
        notice.textContent = document.title;
      });
    });
  }
  var shell = null, lost = (function () {
  var lostCSS = ".dnui-lost{--accent:var(--accent-500,#8b5cf6);position:relative;isolation:isolate;overflow:hidden;box-sizing:border-box;display:grid;place-items:center;min-height:max(36rem,calc(100vh - 7rem));padding:clamp(2.5rem,7vh,5rem) 1.25rem clamp(4rem,12vh,8rem);text-align:center;color:#f5f1ff;background:radial-gradient(90% 70% at 50% 108%,color-mix(in oklab,var(--accent) 46%,transparent),transparent),radial-gradient(60% 50% at 12% 0%,#3b1f6b88,transparent),linear-gradient(#0d0822,#1b1140);font-family:system-ui,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif;}.dnui-lost-sky,.dnui-lost-sky i{position:absolute;inset:0;z-index:-1;pointer-events:none;}.dnui-lost-sky i{-webkit-mask:radial-gradient(21rem 17rem at 50% 56%,transparent 70%,#000);mask:radial-gradient(21rem 17rem at 50% 56%,transparent 70%,#000);}.dnui-lost-sky i:nth-child(1){background:radial-gradient(circle at 12% 18%,rgb(255 255 255\/0.9) 1.1px,transparent 1.9000000000000001px),radial-gradient(circle at 38% 62%,rgb(255 255 255\/0.7) 0.8px,transparent 1.6px),radial-gradient(circle at 71% 24%,rgb(255 255 255\/0.8) 1.0px,transparent 1.8px),radial-gradient(circle at 88% 78%,rgb(255 255 255\/0.7) 0.8px,transparent 1.6px),radial-gradient(circle at 54% 91%,rgb(255 255 255\/0.8) 1.1px,transparent 1.9000000000000001px) 0 0\/310px 290px;opacity:.75;}.dnui-lost-sky i:nth-child(2){background:radial-gradient(circle at 22% 34%,rgb(255 255 255\/1.0) 1.5px,transparent 2.3px),radial-gradient(circle at 67% 71%,rgb(255 255 255\/0.9) 1.3px,transparent 2.1px),radial-gradient(circle at 83% 12%,rgb(255 255 255\/0.9) 1.0px,transparent 1.8px) 0 0\/470px 430px;animation:dnui-lost-twinkle 4.6s ease-in-out infinite alternate;}.dnui-lost-sky i:nth-child(3){background:radial-gradient(circle at 44% 22%,rgb(255 255 255\/1.0) 1.8px,transparent 2.6px),radial-gradient(circle at 9% 81%,rgb(255 255 255\/1.0) 1.4px,transparent 2.2px),radial-gradient(circle at 78% 52%,rgb(255 255 255\/0.9) 1.2px,transparent 2.0px) 0 0\/610px 560px;animation:dnui-lost-twinkle 6.4s ease-in-out -3s infinite alternate;}.dnui-lost-sky b{position:absolute;top:14%;left:72%;width:150px;height:2px;border-radius:2px;background:linear-gradient(90deg,#fff,transparent);opacity:0;rotate:-24deg;animation:dnui-lost-comet 13s ease-in 2.5s infinite;}.dnui-lost-planet{position:absolute;right:max(4vw,calc(50% - 33rem));top:11%;width:clamp(92px,15vw,190px);animation:dnui-lost-drift 17s ease-in-out infinite alternate;}.dnui-lost-words{display:grid;justify-items:center;width:100%;max-width:40rem;}.dnui-lost .dnui-lost-code{display:flex;align-items:center;justify-content:center;gap:.04em;margin:0 0 .08em;font-family:ui-rounded,\"SF Pro Rounded\",\"Nunito\",system-ui,sans-serif;font-size:clamp(7.5rem,27vw,14rem);font-weight:800;line-height:1;letter-spacing:0;}.dnui-lost-code span{background:linear-gradient(#fff 12%,#cdbcff 60%,color-mix(in oklab,var(--accent) 70%,#fff) 95%);-webkit-background-clip:text;background-clip:text;color:transparent;}.dnui-lost-code span:empty{display:none;}.dnui-lost-cat{width:.94em;height:.94em;overflow:visible;filter:drop-shadow(0 .06em .12em rgb(0 0 0\/.45));animation:dnui-lost-float 6.5s ease-in-out infinite alternate;transition:scale .5s cubic-bezier(.3,1.6,.5,1);}.dnui-lost-cat:hover{scale:1.06;}.dnui-lost-cat:active{scale:.95;}.dnui-lost-eyes{transform-origin:120px 133px;animation:dnui-lost-blink 5.6s infinite;}.dnui-lost-look{transform:translate(var(--dnui-look-x,0px),var(--dnui-look-y,0px));transition:transform .25s ease-out;}.dnui-lost-paw{transform-origin:196px 214px;transition:transform .5s cubic-bezier(.3,1.6,.5,1);}.dnui-lost-cat:hover .dnui-lost-paw{transform:translateY(-10px) rotate(-14deg);}.dnui-lost-light{animation:dnui-lost-light 2.8s ease-in-out infinite;}.dnui-lost .dnui-lost-title{margin:.2rem 0 .6rem;padding:0;border:0;background:none;color:inherit;font-family:inherit;font-style:normal;font-weight:700;font-size:clamp(1.6rem,5vw,2.4rem);line-height:1.15;letter-spacing:-.015em;text-transform:none;text-wrap:balance;}.dnui-lost .dnui-lost-lead{margin:0;max-width:30rem;font-size:1.0625rem;line-height:1.5;color:#d9d0f2;text-wrap:balance;}.dnui-lost .dnui-lost-path{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:.4rem;margin:1.1rem 0 0;font:500 .9rem\/1.3 ui-monospace,\"SF Mono\",Menlo,Consolas,monospace;color:#b9aede;max-width:100%;}.dnui-lost-path>*{padding:.3em .7em;border-radius:.6em;overflow-wrap:anywhere;}.dnui-lost .dnui-lost-path a{color:#f5f1ff;background:rgb(255 255 255\/.1);text-decoration:none;transition:background .25s;}.dnui-lost .dnui-lost-path a:is(:hover,:focus-visible){background:rgb(255 255 255\/.2);}.dnui-lost-path .dnui-lost-gap{padding:.22em .62em;color:#ffd9c2;border:1.5px dashed #ffb08aaa;}.dnui-lost .dnui-lost-ways{display:flex;flex-wrap:wrap;justify-content:center;gap:.7rem;margin:1.8rem 0 0;}.dnui-lost-ways :is(a,button){display:inline-block;box-sizing:border-box;margin:0;padding:.72em 1.3em;border-radius:999px;border:1px solid rgb(255 255 255\/.22);background:rgb(255 255 255\/.09);color:#f5f1ff!important;font:600 .95rem\/1.2 system-ui,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif;text-decoration:none!important;cursor:pointer;transition:background .25s,border-color .25s,transform .25s;max-width:100%;overflow:hidden;text-overflow:ellipsis;}.dnui-lost-ways :is(a,button):is(:hover,:focus-visible){background:rgb(255 255 255\/.18);border-color:rgb(255 255 255\/.4);}.dnui-lost-ways :is(a,button):active{transform:scale(.97);}.dnui-lost-ways .dnui-lost-main{background:#f5f1ff;border-color:#f5f1ff;color:#1b1140!important;}.dnui-lost-ways .dnui-lost-main:is(:hover,:focus-visible){background:#fff;border-color:#fff;box-shadow:0 0 0 5px rgb(255 255 255\/.16);}.dnui-lost-ways :is(a,button):focus-visible,.dnui-lost-found a:focus-visible,.dnui-lost-path a:focus-visible{outline:2px solid #fff;outline-offset:3px;}.dnui-lost-found{width:100%;margin-top:2.2rem;text-align:left;animation:dnui-lost-come .6s ease-in-out both;}.dnui-lost .dnui-lost-found p{margin:0 0 .6rem;text-align:center;font-size:.9rem;color:#d9d0f2;}.dnui-lost-found a{display:block;margin:0 0 .5rem;padding:.8rem 1.1rem;border-radius:1rem;background:rgb(255 255 255\/.08);border:1px solid rgb(255 255 255\/.12);color:#f5f1ff!important;text-decoration:none!important;transition:background .25s,border-color .25s;}.dnui-lost-found a:is(:hover,:focus-visible){background:rgb(255 255 255\/.15);border-color:rgb(255 255 255\/.3);}.dnui-lost-found strong{display:block;font-size:1rem;font-weight:600;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.dnui-lost-found small{font-size:.82rem;color:#c7bce6;}@keyframes dnui-lost-twinkle{from{opacity:1}to{opacity:.3}}@keyframes dnui-lost-float{from{transform:translateY(3%) rotate(-5deg)}to{transform:translateY(-4%) rotate(5deg)}}@keyframes dnui-lost-drift{from{transform:translate(0,0) rotate(-3deg)}to{transform:translate(-22px,16px) rotate(4deg)}}@keyframes dnui-lost-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.06)}}@keyframes dnui-lost-light{0%,60%,100%{opacity:.55}30%{opacity:1}}@keyframes dnui-lost-comet{0%{opacity:0;translate:0 0}1.5%{opacity:1}8%,100%{opacity:0;translate:-46vw 24vw}}@keyframes dnui-lost-come{from{opacity:0;transform:translateY(10px)}}@media (max-width:600px){.dnui-lost{padding-top:6.5rem;}.dnui-lost-planet{top:1.4rem;right:6%;}.dnui-lost-words{max-width:100%;}}@media (prefers-reduced-motion:reduce){.dnui-lost *{animation:none!important;transition:none!important;}}", lostScene = "<section class=\"dnui-lost\" data-dnui-lost=\"\">\n<div class=\"dnui-lost-sky\" aria-hidden=\"true\"><i><\/i><i><\/i><i><\/i><b><\/b><svg class=\"dnui-lost-planet\" viewBox=\"0 0 200 120\" aria-hidden=\"true\"><defs><linearGradient id=\"dnui-lost-world\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#ffc99a\"\/><stop offset=\".5\" stop-color=\"#e0779a\"\/><stop offset=\"1\" stop-color=\"#6b3a94\"\/><\/linearGradient><\/defs><path d=\"M30 78C6 92 4 104 24 102 60 98 150 58 176 34 192 18 182 14 160 22\" fill=\"none\" stroke=\"#f3d9ff\" stroke-opacity=\".5\" stroke-width=\"5\" stroke-linecap=\"round\"\/><circle cx=\"98\" cy=\"58\" r=\"38\" fill=\"url(#dnui-lost-world)\"\/><path d=\"M64 46q34 12 69 -2M61 66q40 12 73 -4\" stroke=\"#fff\" stroke-opacity=\".2\" stroke-width=\"5\" fill=\"none\" stroke-linecap=\"round\"\/><path d=\"M24 102C60 98 150 58 176 34\" fill=\"none\" stroke=\"#f3d9ff\" stroke-opacity=\".85\" stroke-width=\"5\" stroke-linecap=\"round\"\/><\/svg><\/div>\n<div class=\"dnui-lost-words\">\n<p class=\"dnui-lost-code\" aria-hidden=\"true\"><span><\/span><svg class=\"dnui-lost-cat\" viewBox=\"0 0 240 240\" aria-hidden=\"true\"><defs><radialGradient id=\"dnui-lost-glass\" cx=\".36\" cy=\".28\" r=\".95\"><stop offset=\"0\" stop-color=\"#5a4ba6\"\/><stop offset=\".55\" stop-color=\"#2a1f60\"\/><stop offset=\"1\" stop-color=\"#150f36\"\/><\/radialGradient><linearGradient id=\"dnui-lost-shell\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#fff\"\/><stop offset=\"1\" stop-color=\"#bdb2e4\"\/><\/linearGradient><clipPath id=\"dnui-lost-visor\"><circle cx=\"120\" cy=\"124\" r=\"80\"\/><\/clipPath><\/defs><path d=\"M180 48 200 22\" stroke=\"#cfc6ee\" stroke-width=\"6\" stroke-linecap=\"round\"\/><circle class=\"dnui-lost-light\" cx=\"203\" cy=\"18\" r=\"9\" fill=\"#ffb08a\"\/><rect x=\"6\" y=\"96\" width=\"30\" height=\"58\" rx=\"14\" fill=\"#9d92cd\"\/><rect x=\"204\" y=\"96\" width=\"30\" height=\"58\" rx=\"14\" fill=\"#9d92cd\"\/><circle cx=\"120\" cy=\"124\" r=\"102\" fill=\"url(#dnui-lost-shell)\"\/><circle cx=\"120\" cy=\"124\" r=\"87\" fill=\"#8a7ec0\"\/><circle cx=\"120\" cy=\"124\" r=\"80\" fill=\"url(#dnui-lost-glass)\"\/><g clip-path=\"url(#dnui-lost-visor)\"><g class=\"dnui-lost-kitty\"><path d=\"M44 226C58 188 84 178 120 178s62 10 76 48Z\" fill=\"#646b78\"\/><path d=\"M92 226c4-24 14-38 28-40 14 2 24 16 28 40Z\" fill=\"#f3f1f5\"\/><path d=\"M68 104C62 84 64 66 71 60c9 1 22 12 30 22 12-4 26-4 38 0 8-10 21-21 30-22 7 6 9 24 3 44 10 14 13 28 9 43-7 25-32 41-61 41s-54-16-61-41c-4-15-1-29 9-43Z\" fill=\"#8b93a1\"\/><path d=\"M75 73c7 3 13 9 18 15l-17 12c-4-10-4-20-1-27ZM165 73c-7 3-13 9-18 15l17 12c4-10 4-20 1-27Z\" fill=\"#e4a5ab\"\/><ellipse cx=\"120\" cy=\"161\" rx=\"29\" ry=\"19\" fill=\"#aab1bd\"\/><ellipse cx=\"120\" cy=\"176\" rx=\"13\" ry=\"6\" fill=\"#f3f1f5\"\/><path d=\"M100 158 52 148M100 164 54 170M140 158l48-10M140 164l46 6\" stroke=\"#f3f1f5\" stroke-opacity=\".8\" stroke-width=\"2\" stroke-linecap=\"round\" fill=\"none\"\/><g class=\"dnui-lost-eyes\"><ellipse cx=\"92\" cy=\"131\" rx=\"15\" ry=\"17\" fill=\"#e0a43c\"\/><ellipse cx=\"148\" cy=\"131\" rx=\"15\" ry=\"17\" fill=\"#e0a43c\"\/><g class=\"dnui-lost-look\"><ellipse cx=\"93\" cy=\"132\" rx=\"6.5\" ry=\"13.5\" fill=\"#1b1a22\"\/><ellipse cx=\"147\" cy=\"132\" rx=\"6.5\" ry=\"13.5\" fill=\"#1b1a22\"\/><circle cx=\"97\" cy=\"126\" r=\"3.6\" fill=\"#fff\"\/><circle cx=\"151\" cy=\"126\" r=\"3.6\" fill=\"#fff\"\/><\/g><\/g><path d=\"M113 150q7-4 14 0-2 8-7 9-5-1-7-9Z\" fill=\"#5f6470\"\/><path d=\"M120 159v4M120 163q-7 8-14 2M120 163q7 8 14 2\" stroke=\"#454a56\" stroke-width=\"3.2\" stroke-linecap=\"round\" fill=\"none\"\/><\/g><g class=\"dnui-lost-paw\"><ellipse cx=\"178\" cy=\"178\" rx=\"17\" ry=\"18\" fill=\"#f3f1f5\"\/><ellipse cx=\"178\" cy=\"183\" rx=\"7\" ry=\"5.5\" fill=\"#8c6468\"\/><circle cx=\"168\" cy=\"173\" r=\"3.2\" fill=\"#8c6468\"\/><circle cx=\"178\" cy=\"169\" r=\"3.2\" fill=\"#8c6468\"\/><circle cx=\"188\" cy=\"173\" r=\"3.2\" fill=\"#8c6468\"\/><\/g><\/g><path d=\"M58 100C68 74 88 58 112 54\" stroke=\"#fff\" stroke-opacity=\".55\" stroke-width=\"8\" stroke-linecap=\"round\" fill=\"none\"\/><circle cx=\"52\" cy=\"118\" r=\"4.5\" fill=\"#fff\" fill-opacity=\".55\"\/><\/svg><span><\/span><\/p>\n<h1 class=\"dnui-lost-title\"><\/h1>\n<p class=\"dnui-lost-lead\"><\/p>\n<p class=\"dnui-lost-ways\"><\/p>\n<\/div>\n<\/section>";
  // A page that can't be shown (not found, the site failing, the network
  // gone), shown in place of it, the site's header and footer staying.
  // `code`: the server's answer; 0, none; -1, looked for, but the address
  // isn't known.
  function lose(url, code, push, y, back) {
    from = null; fromLink = null;
    // The theme's own 404, for its header and footer; with no network, the
    // page the visit began at.
    return (code > 0 && code < 500 ? get('/404.html').then(function (p) { return p.text; }, function () { return shell; }) : Promise.resolve(shell)).then(function (text) {
      var doc = text ? new DOMParser().parseFromString(text, 'text/html') : null, next = doc && doc.querySelector('[data-dnui-main]');
      if (!next) {
        doc = document.implementation.createHTMLDocument('');
        each(headStyles(document), function (s) { doc.head.appendChild(doc.importNode(s, true)); });
        each(sharedIn(document), function (el) { doc.body.appendChild(doc.importNode(el, true)); });
        next = doc.createElement('div');
        next.setAttribute('data-dnui-main', main.getAttribute('data-dnui-main'));
        var foot = null, after = false;
        each(document.body.children, function (el) { if (el === main) after = true; else if (after && !foot && el.hasAttribute('data-dnui-shared')) foot = el.getAttribute('data-dnui-shared'); });
        doc.body.insertBefore(next, foot ? doc.querySelector('[data-dnui-shared="' + foot + '"]') : null);
      }
      var style = doc.createElement('style');
      style.textContent = lostCSS;
      doc.head.appendChild(style);
      next.innerHTML = lostScene;
      var name = (document.querySelector('meta[property="og:site_name"]') || { content: '' }).content;
      doc.title = (code === 404 || code === 410 ? 'Page Not Found' : code < 0 ? 'Lost Page' : code ? 'The Site Has a Problem' : 'Offline') + (name ? ' - ' + name : '');
      fill(next.querySelector('.dnui-lost'), url, code);
      return show(doc, next, url, push, y, back);
    }).then(function () {
      look(main.querySelector('.dnui-lost'), url, code);
    });
  }
  function bit(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function parts(url) { return path(url).split('/').filter(Boolean).map(function (p) { try { return decodeURIComponent(p); } catch (_) { return p; } }); }
  // The words an address has in it: `2026/11/07/my-trip.html`, "my trip".
  function words(p) { return (p || '').replace(/\.html?$/i, '').replace(/[-_+.\s]+/g, ' ').trim().toLowerCase(); }
  function sought(url) {
    var w = parts(url).filter(function (p) { return !/^\d+$/.test(p); });
    return words(w[w.length - 1]);
  }
  function fill(box, url, code) {
    if (!box) return;
    var gone = code === 404 || code === 410, digits = box.querySelectorAll('.dnui-lost-code span');
    box.setAttribute('data-dnui-lost', code);
    digits[0].textContent = gone ? 4 : code > 0 ? String(code).charAt(0) : '';
    digits[1].textContent = gone ? 4 : code > 0 ? String(code).charAt(2) : '';
    var say = gone ? ['This page drifted off.', 'We looked everywhere, even behind the moon. There’s nothing at this address:']
      : code < 0 ? ['Let’s look together.', 'What do you remember about the page? A word or two is plenty.']
      : code ? ['Houston, we have a hiccup.', 'The site answered with a ' + code + ' instead of the page. It isn’t you, and it usually passes in a minute.']
      : navigator.onLine === false ? ['We’ve lost the signal.', 'You seem to be offline. This page will come in by itself as soon as you’re back.']
      : ['We’ve lost the signal.', 'The site isn’t answering just now. It’s worth trying again in a moment.'];
    box.querySelector('.dnui-lost-title').textContent = say[0];
    box.querySelector('.dnui-lost-lead').textContent = say[1];
    var ways = box.querySelector('.dnui-lost-ways'), q = sought(url);
    ways.textContent = '';
    function way(text, act, href) {
      var b = ways.appendChild(bit(href ? 'a' : 'button', ways.firstChild ? '' : 'dnui-lost-main', text));
      if (href) b.href = href; else { b.type = 'button'; b.setAttribute('data-dnui-lost-do', act); }
      return b;
    }
    var searches = !!window.__dnuiSearch;
    if (code < 0 && searches) way('Search the site', 'search');
    if (!gone && code >= 0) way('Try again', 'again');
    way('Take me home', '', new URL('/', location.href).href);
    if (gone && searches) {
      if (q) way('Search for “' + (q.length > 32 ? q.slice(0, 31).trim() + '…' : q) + '”', 'search').setAttribute('data-dnui-lost-words', q); else way('Search the site', 'search');
    }
    if (searches && (gone || code < 0)) way('Surprise me', 'random');
    if (gone) trail(box, url, {});
  }
  // The address in its parts: those that are pages, to go to; the one that
  // isn't, outlined. (Plain until the site's index says which are.)
  function trail(box, url, known) {
    var old = box.querySelector('.dnui-lost-path'), line = bit('p', 'dnui-lost-path'), at = '/', all = parts(url);
    line.setAttribute('aria-label', 'Address');
    line.appendChild(bit('a', '', location.hostname)).href = new URL('/', location.href).href;
    all.forEach(function (p, i) {
      at += encodeURIComponent(p) + '/';
      var last = i === all.length - 1, to = !last && known[at.toLowerCase()];
      var one = line.appendChild(bit(to ? 'a' : 'span', last ? 'dnui-lost-gap' : '', p));
      if (to) one.href = to;
    });
    if (old) old.parentNode.replaceChild(line, old); else box.querySelector('.dnui-lost-lead').insertAdjacentElement('afterend', line);
  }
  // How alike two addresses' words are, from 0 to 1: the words they share,
  // or how few letters apart they are.
  function alike(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    var x = a.split(' '), y = b.split(' '), both = 0;
    x.forEach(function (w) { if (w.length > 2 && y.some(function (v) { return v === w || (w.length > 4 && v.length > 4 && (v.indexOf(w) === 0 || w.indexOf(v) === 0)); })) both++; });
    var shared = 2 * both / (x.length + y.length);
    if (a.length > 40 || b.length > 40 || Math.abs(a.length - b.length) > 4) return shared;
    for (var row = [], j = 0; j <= b.length; j++) row[j] = j;
    for (var i = 1; i <= a.length; i++) for (var was = row[0], k = (row[0] = i, 1); k <= b.length; k++) {
      var next = Math.min(row[k] + 1, row[k - 1] + 1, was + (a.charAt(i - 1) === b.charAt(k - 1) ? 0 : 1));
      was = row[k]; row[k] = next;
    }
    return Math.max(shared, 1 - row[b.length] / Math.max(a.length, b.length) * 1.4);
  }
  // Then what the site's own index knows: the parts of the address that
  // exist, and what was probably meant. The cat looks where the pointer is.
  function look(box, url, code) {
    if (!box || box.dnuiLooks) return;
    box.dnuiLooks = true;
    var due = false;
    if (!reduced()) box.addEventListener('pointermove', function (e) {
      if (due) return;
      due = true;
      var x = e.clientX, y = e.clientY;
      requestAnimationFrame(function () {
        due = false;
        var eyes = box.querySelector('.dnui-lost-cat'), b = eyes && eyes.getBoundingClientRect();
        if (!b) return;
        var dx = x - b.left - b.width / 2, dy = y - b.top - b.height / 2, far = Math.max(1, Math.hypot(dx, dy)), reach = Math.min(1, far / 140);
        eyes.style.setProperty('--dnui-look-x', (dx / far * 5 * reach).toFixed(1) + 'px');
        eyes.style.setProperty('--dnui-look-y', (dy / far * 4 * reach).toFixed(1) + 'px');
      });
    }, { passive: true });
    if ((code !== 404 && code !== 410) || !window.__dnuiSearch) return;
    window.__dnuiSearch.load().then(function (items) {
      if (!box.isConnected) return;
      var known = {}, q = sought(url), here = path(url).toLowerCase(), found = [];
      function know(u) { var p = path(u); if (!/\/$/.test(p)) return; known[p.toLowerCase()] = u.href; }
      each(document.querySelectorAll('[data-dnui-shared] a[href]'), function (a) { var u = new URL(a.href, location.href); if (u.origin === location.origin && !u.hash) know(u); });
      items.forEach(function (o) {
        var u = new URL(o.url, location.href), mine = words(parts(u).filter(function (p) { return !/^\d+$/.test(p); }).pop()) || words(parts(u).pop());
        if (!u.hash) know(u);
        var d = /^\/(\d{4})\/(\d\d)\/(\d\d)\//.exec(path(u));
        if (d) { known['/' + d[1] + '/' + d[2] + '/'] = '/archive/#' + d[1] + '-' + d[2]; known['/' + d[1] + '/' + d[2] + '/' + d[3] + '/'] = '/archive/#' + d[1] + '-' + d[2] + '-' + d[3]; }
        if (u.hash) mine = words(u.hash.slice(1));
        var s = Math.max(alike(q, mine), alike(q, words(o.title)) * .98);
        if (q && s >= .6) found.push([s, o]);
      });
      trail(box, url, known);
      // (Nothing has those words: the search, to look another way.)
      var b = box.querySelector('[data-dnui-lost-words]');
      if (b && !window.__dnuiSearch.finds(q)) { b.removeAttribute('data-dnui-lost-words'); b.textContent = 'Search the site'; }
      found.sort(function (a, b) { return b[0] - a[0] || String(b[1].date || '').localeCompare(String(a[1].date || '')); });
      if (!found.length) return;
      var list = bit('div', 'dnui-lost-found'), sure = found[0][0] === 1;
      if (sure) found = found.filter(function (f) { return f[0] === 1; });
      list.appendChild(bit('p', '', sure ? 'It may only have moved. Is this it?' : found.length === 1 ? 'Is it this one?' : 'Is it one of these?'));
      found.slice(0, 3).forEach(function (f) {
        var o = f[1], a = list.appendChild(bit('a')), when = o.date ? new Date(o.date) : null;
        a.href = o.url;
        a.appendChild(bit('strong', '', o.title || (o.text || '').slice(0, 90) || o.url));
        a.appendChild(bit('small', '', when && !isNaN(when) ? when.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : path(new URL(o.url, location.href))));
      });
      box.querySelector('.dnui-lost-words').appendChild(list);
    }).catch(function () {});
  }
  // The page asked for again; the scene stays until it comes.
  function again(asked) {
    var box = main.querySelector('.dnui-lost'), url = new URL(location.href), button = box && box.querySelector('[data-dnui-lost-do=again]');
    if (!box || box.dnuiAsking) return;
    box.dnuiAsking = true;
    if (button) button.textContent = 'Looking…';
    get(url.href).then(function () { if (box.isConnected) go(url, 'replace', 0); }, function (e) {
      box.dnuiAsking = false;
      if (!box.isConnected) return;
      var code = +(e && e.message) || 0;
      if (button) button.textContent = 'Try again';
      if (String(code) !== box.getAttribute('data-dnui-lost')) { fill(box, url, code); return; }
      if (asked) box.querySelector('.dnui-lost-lead').textContent = 'Still nothing but static. ' + (code ? 'Give it a minute, then try once more.' : 'We’ll keep listening.');
    });
  }
  window.addEventListener('online', function () { var box = main.querySelector('.dnui-lost[data-dnui-lost="0"]'); if (box) again(); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-dnui-lost-do]'), act = b && b.getAttribute('data-dnui-lost-do');
    if (act === 'again') again(true);
    else if (act === 'search') window.__dnuiSearch.open(b.getAttribute('data-dnui-lost-words') || '');
    else if (act === 'random') window.__dnuiSearch.load().then(function (items) {
      var posts = items.filter(function (o) { return o.kind === 'post' || o.kind === 'article'; }), one = posts[Math.floor(Math.random() * posts.length)];
      if (one) go(new URL(one.url, location.href), true, 0);
    });
  });
  // (Once the page's other scripts are in: search has the site's index.
  // A 404 that can run them, as on another host, says what it can itself.)
  function begin() {
    var box = main.querySelector('.dnui-lost'), url = new URL(location.href);
    if (!box) return;
    function now() { fill(box, url, 404); look(box, url, 404); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', now, { once: true }); else now();
  }
  return { lose: lose, begin: begin };
  })();
  function go(url, push, y, back) {
    // (Only from one of them: the blog's page 2 has the marker too.)
    var here = places();
    if (here[path(url)] !== undefined && here[shown] !== undefined) { loading = null; root.removeAttribute('aria-busy'); within(url, push, y); return; }
    var token = loading = {};
    root.setAttribute('aria-busy', 'true');
    // (A step through the stack whose page doesn't come, the site being
    // made anew or the network gone for a moment: asked for again, twice.)
    var tries = stack && stack.tm && stack.tm.going ? 2 : 0;
    function read() {
      return get(url.href).catch(function (e) {
        if (loading !== token || !tries) { e = e || new Error('none'); e.dnuiUnread = true; throw e; }
        return new Promise(function (go) { setTimeout(go, tries-- === 2 ? 400 : 1500); }).then(read);
      });
    }
    read().then(function (page) {
      if (loading !== token) return;
      var doc = new DOMParser().parseFromString(page.text, 'text/html');
      var next = doc.querySelector('[data-dnui-main]');
      // A page that sends the visitor on (`/about` to `/colophon/`): where
      // it sends them, in place, in its place in history (once: a page
      // sending on to another that sends on loads whole).
      var on = !next && !url.dnuiSent && doc.querySelector('meta[http-equiv="refresh" i]');
      var m = on && /url\s*=\s*['"]?([^'"]+)/i.exec(on.getAttribute('content') || '');
      if (m) {
        var sent = new URL(m[1], page.url);
        if (sent.origin === location.origin) {
          if (!sent.hash) sent.hash = url.hash;
          sent.dnuiSent = true;
          loading = null;
          go(sent, push, y, back);
          return;
        }
      }
      if (!next || doc.querySelector('.dnui-view[data-dnui-views]') || clashes(doc, page.url)) throw new Error('whole page');
      var final = new URL(page.url);
      final.hash = url.hash;
      return show(doc, next, final, push, y, back);
    }).catch(function (e) {
      if (loading !== token) return;
      // Still not there: the stack stays as it is, to try again. (Opened
      // whole, the item would be out of the stack, its arrows gone.)
      if (e && e.dnuiUnread && stack && stack.tm && stack.tm.going) {
        note('unread', url.pathname);
        stack.tm.going = null; stack.tm.target = null; stack.tm.queued = null; stack.tm.coast = 0;
        return;
      }
      // Not there, or no answer: said so here, the way back still at hand.
      // (Anything else, a page that loads only whole, a file: the browser's.)
      var code = e && e.dnuiUnread ? +e.message : NaN;
      if (code >= 400 || e instanceof TypeError && e.dnuiUnread) {
        note('lost', url.pathname + ' ' + (code || 'no answer'));
        return lost.lose(url, code || 0, push, y, back).catch(function () { if (push) location.href = url.href; else location.reload(); });
      }
      if (push) location.href = url.href; else location.reload();
    }).then(function () {
      if (loading === token) { loading = null; root.removeAttribute('aria-busy'); flushStep(); }
    });
  }
  // A step asked for while the last was still settling (its pictures):
  // taken now, not lost.
  function flushStep() {
    var tm = stack && stack.tm;
    if (!tm || tm.queued == null || root.hasAttribute('data-dnui-vt') || tm.target != null) return;
    var q = tm.queued;
    tm.queued = null;
    setTimeout(function () { if (stack && stack.tm === tm && !root.hasAttribute('data-dnui-vt') && !loading) stepTo(tm, q); else if (stack && stack.tm === tm) tm.queued = q; }, 0);
  }

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  // A page opened at its second address starts at its section.
  var opening = places()[path(location)], was = history.state && history.state.dnuiPage ? history.state : null;
  var openedAt = null;
  if (location.hash) {
    try { openedAt = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (_) {}
    openedAt = dated(location.hash) || openedAt;
  }
  // Reloaded: where it was (or at the place the address names, without
  // how far into it).
  if (was && was.y && (!location.hash || (openedAt && intoFor(was, openedAt) == null))) { window.scrollTo({ top: was.y, left: 0, behavior: 'instant' }); hold(was.y, 5000); }
  else if (opening && !location.hash && !root.classList.contains('dnui-later-page')) {
    var start = document.getElementById(opening);
    if (start) { fold(start); start.scrollIntoView({ behavior: 'instant', block: 'start' }); holdAt(start); }
  }
  // Opened at a place on it (`/projects/#oscars-party`: a link shared, a
  // reload, a search without the card swap): held there as pictures load.
  // (Reloaded partway down it: as far into it as it was.)
  else if (openedAt) {
    var depth = intoFor(was, openedAt);
    // (Reloaded, it isn't folded: only a link or a search to it is.)
    if (!(was && was.y)) fold(openedAt);
    openedAt.scrollIntoView({ behavior: 'instant', block: 'start' });
    if (depth) window.scrollBy({ top: depth, left: 0, behavior: 'instant' });
    holdAt(openedAt, depth);
  }
  step = (was && was.n) || 0;
  history.replaceState({ dnuiPage: true, n: step, y: window.scrollY }, '', location.href);
  window.addEventListener('pagehide', save);
  // Opened at the page of every category: the stack instead, in its place
  // in history.
  if (termIndexOf(location)) timeMachineAll('replace', new URL(location.href));
  // Opened at a category's page: the stack of its items, it chosen.
  else if (termHome(location)) timeMachineTerm('replace', new URL(location.href));
  // What the server sent for this page, to compare shared blocks with.
  (window.requestIdleCallback || function (fn) { setTimeout(fn, 1200); })(function () {
    get(location.href).then(function (page) { shell = page.text; if (!sent) remember(new DOMParser().parseFromString(page.text, 'text/html')); }, function () {});
  });

  // A card in the main part (a list's item) that a link is in.
  function cardOf(el) {
    var c = el && el.closest ? el.closest('li, article') : null;
    return c && main.contains(c) && c !== main ? c : null;
  }
  function inSight(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.width < innerWidth - 1 && r.bottom > 0 && r.top < innerHeight;
  }
  // Where a card's or a page's first words are (from its top and middle)
  // and how wide they run.
  function markIn(el, box) {
    var m = el.querySelector('h1, h2, h3, p');
    if (!m) return { x: -box.width / 2, y: 0, w: box.width };
    var r = m.getBoundingClientRect();
    return { x: r.left - (box.left + box.width / 2), y: r.top - box.top, w: r.width || box.width };
  }
  function sheet() {
    var el = document.getElementById('dnui-into');
    if (!el) { el = document.createElement('style'); el.id = 'dnui-into'; document.head.appendChild(el); }
    return el;
  }
  // The card zooms into the page: each drawn at a scale that puts the
  // card's words and the page's in one place, so it's one thing coming
  // forward and growing, not two crossing.
  function line(card) {
    var c = card.box, f = card.front, a = card.mark, b = card.page, q = card.q;
    var px = function (n) { return Math.round(n * 10) / 10 + 'px'; };
    // Where the card was, from the page's corner (the frame is the page's).
    var cx = c.left - f.left, cy = c.top - f.top;
    // The page, at the start: as small as the card's words are to its own,
    // its words on the card's.
    var tx = cx + c.width / 2 + a.x - (f.width / 2 + b.x) * q, ty = cy + a.y - b.y * q;
    // The card, at the end: as large as the page's words are to its own.
    var ox = f.width / 2 + b.x - (c.width / 2 + a.x) / q, oy = b.y - a.y / q;
    var r = parseFloat(card.radius) || 22, bottom = Math.max(0, f.height - cy - c.height), right = Math.max(0, f.width - cx - c.width);
    sheet().textContent = '@keyframes dnui-vt-grow-new{from{transform:translate(' + px(tx) + ',' + px(ty) + ') scale(' + q.toFixed(4) + ')}}'
      + '@keyframes dnui-vt-grow-old{from{transform:translate(' + px(cx) + ',' + px(cy) + ')}to{transform:translate(' + px(ox) + ',' + px(oy) + ') scale(' + (1 / q).toFixed(4) + ')}}'
      + '@keyframes dnui-vt-open{from{clip-path:inset(' + px(cy) + ' ' + px(right) + ' ' + px(bottom) + ' ' + px(cx) + ' round ' + px(r) + ')}'
      + '35%{scale:1.018}to{clip-path:inset(0px 0px 0px 0px round 22px 22px 0px 0px)}}'
      + 'html[data-dnui-grow]::view-transition-old(dnui-front){width:' + px(c.width) + ';height:' + px(c.height) + '}'
      + 'html[data-dnui-grow]::view-transition-image-pair(dnui-front){transform-origin:' + px(cx + c.width / 2) + ' ' + px(cy + c.height / 2) + '}';
  }
  // Back: the page zooms down into its card's box, the way it came.
  // The page as it is now (its words may have moved since it opened: an
  // embed drawn, a picture loaded); the card where the list has it once
  // it's back (intoCard, from the swap), falling back on where it was.
  var intoing = null;
  function into(card) {
    var f = main.getBoundingClientRect();
    intoing = { f: f, b: markIn(main, f), path: card.path };
    intoFrames(card.box, card.mark, card.radius);
    root.setAttribute('data-dnui-into', '');
  }
  function intoFrames(c, a, radius) {
    var f = intoing.f, b = intoing.b, k = Math.max(.4, Math.min(1.6, a.w / b.w));
    var px = function (n) { return Math.round(n * 10) / 10 + 'px'; };
    var tx = c.left + c.width / 2 + a.x - f.left - k * (f.width / 2 + b.x), ty = c.top + a.y - f.top - k * b.y;
    // The card's box, in the page's own measure.
    var l = (c.left - f.left - tx) / k, t = (c.top - f.top - ty) / k, w = c.width / k, h = c.height / k;
    sheet().textContent = '@keyframes dnui-vt-into{70%{opacity:1}to{opacity:0;transform:translate(' + px(tx) + ',' + px(ty) + ') scale(' + k.toFixed(4) + ');'
      + 'clip-path:inset(' + px(t) + ' ' + px(f.width - l - w) + ' calc(100% - ' + px(t + h) + ') ' + px(l) + ' round ' + px((parseFloat(radius) || 22) / k) + ')}}';
  }
  var intoEl = null;
  function intoCard(fresh) {
    if (!intoing) return;
    var found = null;
    each(fresh.querySelectorAll('a[href]'), function (x) {
      if (found || path(new URL(x.href, location.href)) !== intoing.path) return;
      var c = x.closest('li, article');
      while (c && c.parentElement && c.parentElement.closest('li, article') && fresh.contains(c.parentElement.closest('li, article'))) c = c.parentElement.closest('li, article');
      if (c && fresh.contains(c) && c !== fresh) found = c;
    });
    if (found && inSight(found)) {
      var r = found.getBoundingClientRect(), a = markIn(found, r), radius = getComputedStyle(found).borderTopLeftRadius;
      intoFrames(r, a, radius);
      if (moment) closeInto(found, r, a, radius);
    }
    intoing = null;
  }
  // The card named, and the page and the card drawn from where each
  // starts to where it ends (in the card's own measure: the transition
  // places it where the card is).
  function closeInto(el, c, a, radius) {
    var f = intoing.f, b = intoing.b, k = Math.max(.4, Math.min(1.6, a.w / b.w));
    var px = function (n) { return Math.round(n * 10) / 10 + 'px'; };
    var tx = c.left + c.width / 2 + a.x - f.left - k * (f.width / 2 + b.x), ty = c.top + a.y - f.top - k * b.y;
    var dx = f.left - c.left, dy = f.top - c.top;
    // (Only what of the page was in the window.)
    var shown = Math.min(f.height, innerHeight - f.top);
    var r = parseFloat(radius) || 22;
    el.style.setProperty('view-transition-name', 'dnui-front');
    intoEl = el;
    root.setAttribute('data-dnui-into-card', '');
    sheet().textContent = '@keyframes dnui-vt-shrink-old{from{transform:translate(' + px(dx) + ',' + px(dy) + ')}to{transform:translate(' + px(dx + tx) + ',' + px(dy + ty) + ') scale(' + k.toFixed(4) + ')}}'
      + '@keyframes dnui-vt-shrink-new{from{transform:translate(' + px(dx - (dx + tx) / k) + ',' + px(dy - (dy + ty) / k) + ') scale(' + (1 / k).toFixed(4) + ')}}'
      // (Its right and bottom from its far edges: the card may yet grow, a
      // link card filled in, before it's pictured.)
      + '@keyframes dnui-vt-close{from{clip-path:inset(' + px(Math.max(dy, -c.top)) + ' calc(100% - ' + px(dx + f.width) + ') calc(100% - ' + px(dy + shown) + ') ' + px(dx) + ' round 22px 22px 0px 0px)}'
      + 'to{clip-path:inset(0px 0px 0px 0px round ' + px(r) + ')}}'
      + 'html[data-dnui-into-card]::view-transition-old(dnui-front){width:' + px(f.width) + ';height:' + px(f.height) + '}';
  }
  function nameCard(c) {
    c.style.setProperty('view-transition-name', 'dnui-front');
    root.setAttribute('data-dnui-grow', '');
    var r = getComputedStyle(c).borderTopLeftRadius;
    if (r && parseFloat(r) > 0) root.style.setProperty('--dnui-grow-radius', r);
  }

  // Stepping through a list's items (data-dnui-timeline): the one opened
  // stands in front, the list's later items stacked behind it into the
  // distance, as Time Machine stacks a window's past. The arrows (or a
  // click on one behind) bring the next forward, or send this one back.
  // Each step takes the item's place in history, so Back is the list.
  // Past the list's last item its next page follows on, read ahead.
  var tmId = 0;
  function cleanCopy(el) {
    each(el.querySelectorAll('[id]'), function (x) { x.removeAttribute('id'); });
    if (el.removeAttribute) el.removeAttribute('id');
    each(el.querySelectorAll('script, iframe, video, audio, object, embed, template, dialog'), function (x) { x.remove(); });
    each(el.querySelectorAll('[data-dnui-reveal]'), function (x) { x.removeAttribute('data-dnui-reveal'); });
    if (el.removeAttribute) el.removeAttribute('data-dnui-reveal');
    each(el.querySelectorAll('[tabindex], a[href], button, input'), function (x) { x.setAttribute('tabindex', '-1'); });
    each(el.querySelectorAll('img'), function (x) { x.classList.add('dnui-drawn'); x.loading = 'eager'; });
  }
  // A link's kind (its classes), to find the same link in each item.
  function linkKey(a) {
    if (!a) return '';
    var c = Array.prototype.filter.call(a.classList, function (x) { return /^[\w-]+$/.test(x); });
    return c.length ? 'a.' + c.join('.') : '';
  }
  // A blog showing one kind of post (Articles or Posts, PostKinds): its
  // stack steps through that kind only, on each of its pages.
  // (A site with the choice says so for the visit, so a category's stack
  // keeps to it too, its choice shown beside the categories.)
  function kindNow() { var v = window.__dnuiPostKind; return v === 'article' || v === 'post' ? v : ''; }
  function kindsSite() { try { return sessionStorage.getItem('dnui-post-kinds-site') === '1'; } catch (_) { return false; } }
  function itemKind(el) { return el.querySelector('.p-name, h1') ? 'article' : 'post'; }
  function postKind(list) {
    var d = list.ownerDocument;
    if (!d || !(d.querySelector('[data-dnui-kinds]') || kindsSite())) return '';
    return kindNow();
  }
  function queueOf(list, base, opened, a, kind) {
    var key = kind !== undefined ? kind : linkKey(a), seen = {}, items = [], only = postKind(list);
    each(list.querySelectorAll('li, article'), function (c) {
      var up = c.parentElement && c.parentElement.closest('li, article');
      if (up && list.contains(up)) return;
      var links = Array.prototype.filter.call(c.querySelectorAll('a[href]'), function (l) {
        var h = l.getAttribute('href') || '';
        if (h.charAt(0) === '#' || l.target && l.target !== '_self' || l.hasAttribute('download')) return false;
        var u = new URL(h, base);
        return u.origin === location.origin && !listOf(path(u)) && !/\/(categories|category|tags?)\//.test(u.pathname)
          && !(/\.[a-z0-9]{1,5}$/i.test(u.pathname) && !/\.html?$/i.test(u.pathname));
      });
      var l = (key && links.filter(function (x) { return x.matches(key); })[0]) || links[0];
      if (!l) return;
      var u = new URL(l.getAttribute('href'), base), p = path(u);
      if (seen[p]) return;
      // (The item opened stands in front whatever its kind.)
      if (only && c.classList.contains('h-entry') && p !== opened && itemKind(c) !== only) return;
      seen[p] = true;
      var r = c.getBoundingClientRect && c.ownerDocument === document ? c.getBoundingClientRect() : null;
      var stamp = c.querySelector('time[datetime]');
      var it = { id: ++tmId, url: u.href, path: p, el: c, list: list, when: (c.querySelector('time') || {}).textContent || '',
                 date: stamp ? Date.parse(stamp.getAttribute('datetime')) || 0 : 0 };
      // Its place in the window, to shrink back into (Back), if it was in sight.
      if (r && r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.width < innerWidth - 1) { it.box = r; it.mark = markIn(c, r); }
      items.push(it);
    });
    var at = -1;
    items.forEach(function (it, i) { if (it.path === opened) at = i; });
    // (A page read ahead: all of its items.)
    if (opened !== null && (at < 0 || items.length < 2)) return null;
    var next = list.querySelector('a[rel~="next"]'), prev = list.querySelector('a[rel~="prev"]');
    return { items: items, at: at, key: key,
             next: next ? new URL(next.getAttribute('href'), base).href : null,
             prev: prev ? new URL(prev.getAttribute('href'), base).href : null };
  }
  // A link to a category's (or tag's) page, and the page listing them all
  // (the address it's under).
  // A category's page (or one of its numbered pages) is a list too: an
  // item opened from it stands in the stack of the category's items, the
  // category chosen.
  function termListOf(p) {
    var m = /^(.*\/(?:categories|category|tags?)\/[^\/]+\/)(?:page\/\d+\/?)?$/.exec(p || '');
    return m ? m[1] : null;
  }
  function termOf(u) {
    var m = u && u.origin === location.origin && /^(.*\/(?:categories|category|tags?)\/)[^\/]+\/?$/.exec(path(u));
    return m ? { index: m[1], path: path(u), href: u.href } : null;
  }
  // The categories, read from their own page (once a visit).
  var termLists = {};
  function termsAt(index) {
    if (termLists[index]) return termLists[index];
    return termLists[index] = get(new URL(index, location.href).href).then(function (page) {
      var doc = new DOMParser().parseFromString(page.text, 'text/html'), seen = {}, out = [];
      each((doc.querySelector('[data-dnui-main]') || doc.body).querySelectorAll('a[href]'), function (a) {
        var t = termOf(new URL(a.getAttribute('href'), page.url)), name = a.textContent.replace(/\s+/g, ' ').trim();
        if (!t || t.index !== index || seen[t.path] || !name) return;
        seen[t.path] = true;
        t.name = name;
        out.push(t);
      });
      return out;
    }, function () { return []; });
  }
  // Where the categories are listed: from a category link on the item, on
  // the list's items, or anywhere on the page (or, as a guess, /categories/).
  function termIndex(tm) {
    var found = null;
    function scan(el) {
      if (found || !el) return;
      each(el.querySelectorAll('a[href]'), function (a) {
        var t = !found && termOf(new URL(a.getAttribute('href'), location.href));
        if (t) found = t.index;
      });
    }
    scan(main);
    tm.items.forEach(function (it) { if (it.el.ownerDocument === document) scan(it.el); });
    scan(document.body);
    return found;
  }
  // More of a list's pages read on, until one item is among them (or the
  // pages run out).
  function seek(q, p, left) {
    if (indexIn(q, p) >= 0 || !q.next || left <= 0) return Promise.resolve(q);
    return get(q.next).then(function (page) {
      var doc = new DOMParser().parseFromString(page.text, 'text/html'), list = doc.querySelector('[data-dnui-main]');
      if (!list) { q.next = null; return q; }
      var f = queueOf(list, page.url, null, null, q.key), have = {};
      q.items.forEach(function (it) { have[it.path] = true; });
      q.items = q.items.concat(f.items.filter(function (it) { return !have[it.path]; }));
      q.next = f.next || null;
      return seek(q, p, left - 1);
    }, function () { q.next = null; return q; });
  }
  // A category's items, as a queue (its first page, and the pages after it).
  function termQueue(tm, t) {
    return get(t.href).then(function (page) {
      var doc = new DOMParser().parseFromString(page.text, 'text/html'), list = doc.querySelector('[data-dnui-main]');
      var f = list && queueOf(list, page.url, null, null, tm.key);
      return f ? { items: f.items, next: f.next, prev: f.prev, key: tm.key } : { items: [], next: null, prev: null, key: tm.key };
    });
  }
  // A queue with all its pages read (up to `left` more).
  function drain(q, left) {
    if (!q.next || left <= 0) return Promise.resolve(q);
    return seek(q, '', 1).then(function (q) { return drain(q, left - 1); });
  }
  // A category chosen or let go (several may be): the stack shows the
  // items of any of them.
  function toggleTerm(tm, t) {
    var picked = (tm.picked || []).slice(), i = -1;
    picked.forEach(function (p, k) { if (p.path === t.path) i = k; });
    if (i >= 0) picked.splice(i, 1); else picked.push(t);
    filterTo(tm, picked);
  }
  // The stack filtered to the chosen categories' items (or all of them
  // again): the item in front stays if it's among them; the ones behind
  // give way to theirs, falling back one after another.
  // (Anew: the kind of post shown changed, so every queue is read again.)
  // (From the start: opened as its own page would open, its newest in
  // front, not the item that was.)
  function filterTo(tm, terms, anew, fromStart) {
    terms = terms || [];
    var key = terms.map(function (t) { return t.path; }).sort().join('|');
    if (!anew && (tm.filter || '') === key) {
      if (fromStart && !tm.none && tm.at > 0 && tm.items[0]) stepTo(tm, 0);
      return;
    }
    if (anew) tm.all = null;
    else if (!tm.filter && !tm.all) tm.all = { items: tm.items, next: tm.next, prev: tm.prev };
    tm.filter = key;
    tm.picked = terms;
    var asked = tm.asked = (tm.asked || 0) + 1, here = tm.items[tm.at];
    markTerms(tm);
    showPicked(tm, true);
    tm.cats.setAttribute('aria-busy', 'true');
    var q;
    if (!terms.length && tm.all) q = Promise.resolve({ items: tm.all.items.slice(), next: tm.all.next, prev: tm.all.prev, key: tm.key });
    // (Begun at a category: every item is the main list's, the blog's.)
    // (The kind changed: the list the stack came from, read again.)
    else if (!terms.length && anew && stack.path && !termListOf(stack.path)) q = get(new URL(stack.path, location.href).href).then(function (page) {
      var doc = new DOMParser().parseFromString(page.text, 'text/html'), list = doc.querySelector('[data-dnui-main]');
      var f = list && queueOf(list, page.url, null, null, tm.key);
      return f ? { items: f.items, next: f.next, prev: f.prev, key: tm.key } : { items: [], next: null, prev: null, key: tm.key };
    });
    else if (!terms.length) q = mainList().then(function (found) { return { items: found.q.items, next: found.q.next, prev: found.q.prev, key: tm.key }; });
    else if (terms.length === 1) q = termQueue(tm, terms[0]);
    else {
      // Several: each one's items (every page of them), newest first.
      q = Promise.all(terms.map(function (t) {
        return termQueue(tm, t).then(function (q) { return drain(q, 12); }, function () { return { items: [] }; });
      })).then(function (qs) {
        var seen = {}, items = [], order = {};
        (tm.all ? tm.all.items : []).forEach(function (it, k) { order[it.path] = k; });
        qs.forEach(function (one) { one.items.forEach(function (it) { if (!seen[it.path]) { seen[it.path] = true; items.push(it); } }); });
        var dated = items.every(function (it) { return it.date; });
        items.sort(function (a, b) {
          if (dated) return b.date - a.date;
          return (a.path in order ? order[a.path] : 1e9) - (b.path in order ? order[b.path] : 1e9);
        });
        return { items: items, next: null, prev: null, key: tm.key };
      });
    }
    // (One kind only: enough of it read on to step through; the item in
    // front sought only if it's that kind.)
    var kind = kindNow(), keep = !fromStart && (!kind || !here || itemKind(here.el) === kind);
    q.then(function (q) { return kind ? enough(q, 3, 12) : q; }).then(function (q) { return seek(q, here.path, keep ? 6 : 0); }).then(function (q) {
      if (!stack || stack.tm !== tm || tm.asked !== asked) return;
      tm.cats.removeAttribute('aria-busy');
      if (!q.items.length) { nothing(tm, terms, kind); return; }
      nothing(tm, null);
      if (!terms.length) tm.all = null;
      var at = fromStart ? (q.items[0].path === here.path ? 0 : -1) : indexIn(q, here.path);
      tm.items = q.items; tm.next = q.next; tm.prev = q.prev;
      tm.queued = null; tm.target = null;
      var gone = tm.shown.map(function (l) { return l.el; });
      function fresh() {
        if (!stack || stack.tm !== tm) return;
        // (New layers: the old ones have faded away.)
        tm.shown = [];
        layers();
        if (reduced()) return;
        tm.shown.forEach(function (l) {
          if (l.el.animate) l.el.animate([{ translate: '0 18px', opacity: 0 }, { translate: '0 0', opacity: 1 }],
            { duration: 420, delay: 90 * (l.k - 1), easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' });
        });
      }
      if (at >= 0) {
        tm.at = at;
        // (Away first: back into the distance, as the new ones come forward.)
        if (reduced() || !gone.length || !gone[0].animate) fresh();
        else {
          var outs = gone.map(function (el) { return el.animate([{ opacity: 1 }, { translate: '0 -10px', opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' }); });
          outs[0].finished.then(fresh, fresh);
        }
        [at + 1, at + 2].forEach(function (i) { if (tm.items[i]) get(tm.items[i].url).catch(function () {}); });
        topUp(tm);
      } else {
        // The item in front isn't one of them: the newest comes forward.
        tm.at = -1;
        go(new URL(tm.items[0].url), 'replace', 0, false);
      }
    }, function () {
      if (tm.asked === asked && tm.cats) tm.cats.removeAttribute('aria-busy');
    });
  }
  // Nothing of the categories (or kind) chosen: the card says so, in
  // place of the item that was in front, the ones behind and the arrows
  // away until something else is chosen. (Null: the stack again.)
  function nothing(tm, terms, kind) {
    if (tm.none) { tm.none.remove(); tm.none = null; }
    root.classList.toggle('dnui-tm-nothing', !!terms);
    if (!terms) return;
    var names = terms.map(function (t) { return t.name || decodeURIComponent(t.path.split('/').slice(-2)[0]); });
    var what = kind === 'article' ? 'No articles' : kind === 'post' ? 'No posts' : 'Nothing';
    var note = tm.none = document.createElement('div');
    note.className = 'dnui-tm-none';
    note.setAttribute('role', 'status');
    var head = document.createElement('p'), more = document.createElement('p');
    head.className = 'dnui-tm-none-title';
    head.textContent = what + (names.length ? ' in ' : ' here yet');
    // (Named as the column names them.)
    names.forEach(function (n, i) {
      if (i) head.appendChild(document.createTextNode(' or '));
      var name = document.createElement('span');
      name.className = 'dnui-tm-none-name';
      name.textContent = n;
      head.appendChild(name);
    });
    more.textContent = 'Choose another ' + (names.length ? 'category' : 'kind') + ', or All.';
    note.appendChild(head); note.appendChild(more);
    main.insertBefore(note, main.firstChild);
  }
  function isPicked(tm, p) {
    return p ? (tm.picked || []).some(function (t) { return t.path === p; }) : !(tm.picked || []).length;
  }
  // More categories above or below the column's edges: that edge fades.
  function railMore(tm) {
    var l = tm && tm.catsList;
    if (!l) return;
    var vertical = getComputedStyle(l).display !== 'contents';
    l.classList.toggle('dnui-more-above', vertical && l.scrollTop > 1);
    l.classList.toggle('dnui-more-below', vertical && l.scrollTop + l.clientHeight < l.scrollHeight - 1);
  }
  // The category chosen brought into view in the column (or the strip), in
  // its middle, if it's past an edge or under the fade there.
  function showPicked(tm, smooth) {
    var l = tm && tm.catsList;
    if (!l || drawnBack()) return;
    var down = getComputedStyle(l).display !== 'contents', box = down ? l : tm.cats, b = box.getBoundingClientRect(), edge = down ? 50 : 30, first = null;
    if (!(down ? box.clientHeight : box.clientWidth)) return;
    var seen = Array.prototype.some.call(l.querySelectorAll('button[aria-pressed=true]'), function (el) {
      var r = el.getBoundingClientRect();
      if (!first) first = r;
      return down ? r.top >= b.top + edge && r.bottom <= b.bottom - edge : r.left >= b.left + edge && r.right <= b.right - edge;
    });
    if (seen || !first) return;
    var by = down ? { top: (first.top + first.bottom - b.top - b.bottom) / 2 } : { left: (first.left + first.right - b.left - b.right) / 2 };
    by.behavior = smooth && !reduced() ? 'smooth' : 'instant';
    box.scrollBy(by);
  }
  function markTerms(tm) {
    if (tm.cats) each(tm.cats.querySelectorAll('button[data-path]'), function (b) {
      var on = isPicked(tm, b.getAttribute('data-path') || '');
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    // The item's own category links: chosen ones marked, each with a way to
    // its page.
    each(document.querySelectorAll('[data-dnui-main] a[href]'), function (a) {
      if (a.closest('[data-dnui-shared]')) return;
      var t = termOf(new URL(a.getAttribute('href'), location.href));
      if (!t) return;
      var on = isPicked(tm, t.path) && !!(tm.picked || []).length;
      a.classList.toggle('dnui-tm-term-on', on);
      if (on) a.setAttribute('aria-describedby', 'dnui-tm-picked'); else a.removeAttribute('aria-describedby');
    });
  }
  // Articles | All | Posts (a blog's choice, PostKinds) above the
  // categories, where the blog has both kinds: the stack keeps to the
  // kind chosen, as it does to the categories chosen.
  function kindPill(tm) {
    var mixed = tm.items.some(function (it) { return itemKind(it.el) === 'article'; }) && tm.items.some(function (it) { return itemKind(it.el) === 'post'; });
    if (!kindsSite() && !kindNow() && !mixed) return null;
    var pill = tm.kinds = document.createElement('div');
    pill.className = 'dnui-tm-kinds';
    pill.setAttribute('role', 'group');
    pill.setAttribute('aria-label', 'Show');
    [['article', 'Articles'], ['', 'All'], ['post', 'Posts']].forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = k[1];
      b.setAttribute('data-kind', k[0]);
      b.addEventListener('click', function () {
        if (root.hasAttribute('data-dnui-vt') || k[0] === kindNow()) return;
        window.__dnuiPostKind = k[0];
        // (And the list, when it's gone back to.)
        window.__dnuiPostKindPicked = true;
        markKinds(tm);
        filterTo(tm, tm.picked || [], true);
      });
      pill.appendChild(b);
    });
    markKinds(tm);
    return pill;
  }
  function markKinds(tm) {
    if (tm.kinds) each(tm.kinds.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-kind') === kindNow() ? 'true' : 'false'); });
  }
  // More pages read on until a queue has at least n items (or they run out).
  function enough(q, n, left) {
    if (q.items.length >= n || !q.next || left <= 0) return Promise.resolve(q);
    return seek(q, '', 1).then(function (q) { return enough(q, n, left - 1); });
  }
  function termRail(tm) {
    tm.cats = document.createElement('nav');
    tm.cats.className = 'dnui-tm-cats';
    tm.cats.setAttribute('aria-label', 'Filter by category');
    var index = termIndex(tm), guessed = !index;
    // (A category link seen: room kept for them at once, the card placed
    // where it'll stay.)
    if (index) root.classList.add('dnui-tm-has-cats');
    termsAt(index || '/categories/').then(function (list) {
      if (!stack || stack.tm !== tm) return;
      if (!list.length) {
        if (!guessed) { root.classList.remove('dnui-tm-has-cats'); refitSoon(0); }
        return;
      }
      var kinds = kindPill(tm);
      if (kinds) tm.cats.appendChild(kinds);
      var label = document.createElement('div');
      label.className = 'dnui-tm-cats-label';
      label.textContent = 'Categories';
      tm.cats.appendChild(label);
      // (For the item's links marked as chosen.)
      var said = document.createElement('span');
      said.id = 'dnui-tm-picked'; said.hidden = true; said.textContent = 'Showing';
      tm.cats.appendChild(said);
      var chips = tm.catsList = document.createElement('div');
      chips.className = 'dnui-tm-cats-list';
      chips.addEventListener('scroll', function () { railMore(tm); }, { passive: true });
      tm.cats.appendChild(chips);
      [{ name: 'All', path: '' }].concat(list).forEach(function (t) {
        var chip = document.createElement('span'), b = document.createElement('button');
        chip.className = 'dnui-tm-cat';
        b.type = 'button';
        b.textContent = t.name;
        b.setAttribute('data-path', t.path);
        // A category is opened, as its own page opens, its newest in front
        // (All, every item's newest); with Ctrl, Command or Shift held it's
        // chosen or let go beside the others, so several show together,
        // the item in front staying if it's among them.
        b.addEventListener('click', function (e) {
          if (root.hasAttribute('data-dnui-vt')) return;
          if (!t.path) filterTo(tm, [], false, true);
          else if (e.ctrlKey || e.metaKey || e.shiftKey) toggleTerm(tm, t);
          else filterTo(tm, [t], false, true);
        });
        chip.appendChild(b);
        chips.appendChild(chip);
      });
      tm.reveal = true;
      ['wheel', 'touchstart', 'pointerdown'].forEach(function (k) { tm.cats.addEventListener(k, function () { tm.reveal = false; }, { passive: true }); });
      markTerms(tm);
      showPicked(tm);
      if (guessed) { root.classList.add('dnui-tm-has-cats'); refitSoon(0); }
      else if (!drawnBack()) placeFront();
    });
    document.body.appendChild(tm.cats);
    markTerms(tm);
  }
  function indexIn(tm, p) {
    for (var i = 0; i < tm.items.length; i++) if (tm.items[i].path === p) return i;
    return -1;
  }
  function cardFor(it, fresh) {
    var front = fresh.getBoundingClientRect(), page = markIn(fresh, front);
    return { path: it.path, box: it.box, mark: it.mark, front: front, page: page, q: Math.max(.4, Math.min(1.6, it.mark.w / page.w)),
             radius: getComputedStyle(it.el).borderTopLeftRadius || '22px' };
  }
  // How many stand behind, and how far apart (nearer, further apart).
  // A phone's layout (as the styles have it).
  function narrow() { return innerWidth <= 760 || (innerWidth < 1024 && innerHeight <= 500); }
  function depths() { return !narrow() ? [32, 26, 21, 17] : innerHeight <= 500 ? [18, 12] : [21, 16, 11]; }
  // From under the header to the furthest item: on a phone, room for the
  // strip of filters, if there is one.
  function lead() { return !narrow() ? 22 : root.classList.contains('dnui-tm-has-cats') ? 47 : 6; }
  function timeline(q, list) {
    var tm = q, gaps = depths();
    tm.depth = gaps.reduce(function (a, b) { return a + b; }, 0) + 6;
    tm.el = document.createElement('div');
    tm.el.className = 'dnui-tm';
    tm.el.setAttribute('aria-hidden', 'true');
    tm.arrows = document.createElement('div');
    tm.arrows.className = 'dnui-tm-arrows';
    tm.arrows.setAttribute('role', 'group');
    tm.arrows.setAttribute('aria-label', 'Step through posts');
    var arrow = function (d) { return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
    tm.older = document.createElement('button');
    tm.older.type = 'button'; tm.older.className = 'dnui-tm-older'; tm.older.innerHTML = arrow('M12 19V5M6 11l6-6 6 6');
    tm.when = document.createElement('span');
    tm.when.className = 'dnui-tm-when';
    tm.newer = document.createElement('button');
    tm.newer.type = 'button'; tm.newer.className = 'dnui-tm-newer'; tm.newer.innerHTML = arrow('M12 5v14M6 13l6 6 6-6');
    holdable(tm, tm.older, 1);
    holdable(tm, tm.newer, -1);
    tm.arrows.appendChild(tm.older); tm.arrows.appendChild(tm.when); tm.arrows.appendChild(tm.newer);
    // Drawn in 3D where the browser can: the older arrow points back into
    // the stack, toward where it vanishes; the newer, turned round, out
    // toward the visitor. (Their colour read first, for the plain ones too.)
    tintRGB();
    arrows3D(tm);
    // Back to the list, as it was.
    tm.back = document.createElement('button');
    tm.back.type = 'button';
    tm.back.className = 'dnui-tm-back';
    var listName = '';
    // (Come to from elsewhere, not the list: plain Back.)
    if (!stack.entered) each(document.querySelectorAll('[data-dnui-shared] a[href]'), function (a) {
      if (!listName && path(new URL(a.href, location.href)) === stack.path) listName = a.textContent.trim();
    });
    // (From a category's page: named for it.)
    if (!listName && !stack.entered && termListOf(stack.path) && tm.picked && tm.picked[0]) listName = tm.picked[0].name;
    tm.back.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    tm.back.appendChild(document.createTextNode(listName || 'Back'));
    tm.back.setAttribute('aria-label', 'Back to ' + (listName || 'the list'));
    tm.back.addEventListener('click', function () { if (!root.hasAttribute('data-dnui-vt')) leave(tm, tm.back); });
    document.body.appendChild(tm.back);
    // A page of the site opposite Back (Archive), if the site marks one.
    var mark = document.querySelector('[data-dnui-tm-link][href]');
    if (mark) {
      tm.link = document.createElement('a');
      tm.link.className = 'dnui-tm-link';
      tm.link.href = mark.href;
      tm.link.appendChild(document.createTextNode(mark.textContent.trim() || 'More'));
      tm.link.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      document.body.appendChild(tm.link);
    }
    stack.tm = tm;
    termRail(tm);
    tm.el.addEventListener('click', function (e) {
      var l = e.target.closest && e.target.closest('.dnui-tm-layer');
      if (l) stepBy(+l.getAttribute('data-k'));
    });
    stack.tm = tm;
    root.classList.add('dnui-tm-on');
    document.body.appendChild(tm.el);
    document.body.appendChild(tm.arrows);
    layers();
  }
  // Light or dark chosen, or the window resized, while the items stand
  // stacked: the stack takes the page's new colours and size, every layer
  // of it, not only the item in front. (Again once a colour change that
  // eases has finished.)
  var refitting = 0;
  function refit() {
    if (!stack || !stack.tm || !stack.tm.el) return;
    if (root.hasAttribute('data-dnui-vt')) { refitSoon(120); return; }
    // (Settings open: the new colours alone. The page is drawn back, smaller,
    // and measured so it would be placed wrong: measured once it's itself.)
    if (drawnBack()) {
      look(stack.top);
      tintRGB();
      if (stack.tm.draw) stack.tm.draw();
      holdPinned();
      return;
    }
    var gaps = depths();
    stack.tm.depth = gaps.reduce(function (a, b) { return a + b; }, 0) + 6;
    stack.top = topOf();
    // (The page's own colours again: look() reads them with the field off,
    // or each refit would darken it.)
    look(stack.top);
    placeFront();
    layers();
    tintRGB();
    if (stack.tm.draw) stack.tm.draw();
  }
  // A stack's colours follow the page's tint once it's chosen (it comes a
  // moment after the item, and differs from the list's).
  root.addEventListener('dnui:tinted', function () {
    if (!stack) return;
    if (stack.tm) refitSoon(root.hasAttribute('data-dnui-vt') ? 120 : 0);
    else if (!root.hasAttribute('data-dnui-vt')) look(stack.top);
  });
  // Whether the page is drawn back behind Settings (until it's all the way
  // forward again).
  function drawnBack() { return !!document.querySelector('.dnui-settings-sheet'); }
  document.addEventListener('dnui:settingsopened', holdPinned);
  document.addEventListener('dnui:settingsclosed', function () { holdPinned(); if (stack && stack.tm) refit(); });
  function refitSoon(ms) {
    clearTimeout(refitting);
    refitting = setTimeout(refit, ms);
  }
  // Stacked, the window itself never scrolls (only the card does): a
  // scroll still under way when the item opened (a flick, smooth scrolling)
  // doesn't carry the page off.
  window.addEventListener('scroll', function () {
    if (stack && stack.tm && root.classList.contains('dnui-tm-on') && window.scrollY) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, { passive: true });
  var lastWidth = innerWidth;
  window.addEventListener('resize', function () {
    if (!stack || !stack.tm) return;
    refitSoon(innerWidth !== lastWidth ? 60 : 150);
    lastWidth = innerWidth;
  });
  function schemeChanged() {
    if (!stack || !stack.tm) return;
    requestAnimationFrame(refit);
    setTimeout(refit, 450);
    setTimeout(refit, 900);
  }
  new MutationObserver(schemeChanged).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-color-scheme', 'data-dnui-scheme', 'data-dnui-accent', 'data-dnui-contrast', 'data-dnui-vision', 'data-dnui-text'] });
  if (window.matchMedia) {
    var dark = matchMedia('(prefers-color-scheme: dark)');
    if (dark.addEventListener) dark.addEventListener('change', schemeChanged); else if (dark.addListener) dark.addListener(schemeChanged);
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || e.defaultPrevented || !stack || !stack.tm || root.hasAttribute('data-dnui-vt')) return;
    if (document.querySelector('dialog[open], .dnui-settings-open, [aria-modal=true]')) return;
    leave(stack.tm);
  });
  // The up and down arrow keys are the stack's up and down arrows: a tap
  // steps once, held down they coast. Not while typing, in a player or
  // with something open in front, nor with another key (Command-Up, say).
  var keyed = null;
  function keyUp() {
    if (!keyed) return;
    var k = keyed;
    keyed = null;
    k.hold.end();
    k.hold.show(false);
  }
  // Space, Page Up, Page Down, Home and End read the item in front, without
  // clicking in it first (the window itself doesn't scroll).
  var scrollKeys = { PageDown: .85, PageUp: -.85, ' ': .85, Home: -1e6, End: 1e6 };
  window.addEventListener('keydown', function (e) {
    var by = scrollKeys[e.key];
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && !by) return;
    var tm = stack && stack.tm, t = e.target;
    if (!tm || tm.none || tm.leaving || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.shiftKey && e.key !== ' ')) return;
    if (t && t.closest && t.closest('input,textarea,select,video,audio,[contenteditable]:not([contenteditable=false]),[role=slider],[role=listbox],[role=menu]')) return;
    if (document.querySelector('dialog[open], .dnui-settings-open, [aria-modal=true]')) return;
    if (by) {
      // (Space on a button or link is its own.)
      var card = document.querySelector('[data-dnui-main]');
      if (!card || (e.key === ' ' && t && t.closest && t.closest('a,button,summary,[role=button]'))) return;
      e.preventDefault();
      card.scrollBy({ top: (e.shiftKey ? -by : by) * card.clientHeight, behavior: reduced() || e.repeat ? 'instant' : 'smooth' });
      return;
    }
    e.preventDefault();
    if (e.repeat && keyed && keyed.key === e.key) return;
    keyUp();
    // (Held since before the stack was there, it isn't a press of it.)
    var btn = e.key === 'ArrowUp' ? tm.older : tm.newer;
    if (e.repeat || btn.disabled) return;
    keyed = { key: e.key, hold: btn.dnuiHold };
    keyed.hold.show(true);
    keyed.hold.begin();
  });
  window.addEventListener('keyup', function (e) { if (keyed && (e.key === keyed.key || e.key === 'Meta')) keyUp(); });
  window.addEventListener('blur', keyUp);
  // Swiped up or down, the stack steps: down, the item in front is drawn
  // aside and an older one comes forward (the up arrow's way); up, a newer
  // one comes in front. An item longer than its card scrolls as ever, and
  // steps only when it's swiped on from its top or its end. Anywhere above
  // the card, over the stack itself, always steps.
  function swipeable(t) {
    var tm = stack && stack.tm;
    if (!tm || tm.none || tm.leaving || !t) return null;
    if (document.querySelector('dialog[open], .dnui-settings-open, [aria-modal=true], .dnui-viewer')) return null;
    // (While it steps, what's under the finger is the transition's picture.)
    if (t === root || t === document.body || (t.closest && t.closest('.dnui-tm'))) return tm;
    if (!t.closest || !main.contains(t)) return null;
    return t.closest('input,textarea,select,video,audio,[contenteditable]:not([contenteditable=false]),[role=slider]') ? null : tm;
  }
  // Whether the card itself would scroll that way (1 older: up to its top).
  function scrolls(t, n) {
    if (!main.contains(t) || root.hasAttribute('data-dnui-vt')) return false;
    return n > 0 ? main.scrollTop > 1 : main.scrollTop + main.clientHeight < main.scrollHeight - 1;
  }
  var swipe = null;
  function unswipe(spring) {
    var s = swipe;
    swipe = null;
    if (s) springBack(s.card, spring);
  }
  function springBack(card, spring) {
    if (!card || !card.classList.contains('dnui-tm-drag')) return;
    function done() { card.classList.remove('dnui-tm-drag', 'dnui-tm-spring'); card.style.removeProperty('transform'); card.style.removeProperty('transform-origin'); }
    if (!spring || reduced()) { done(); return; }
    card.classList.add('dnui-tm-spring');
    card.style.transform = 'none';
    setTimeout(function () { if (!swipe || swipe.card !== card) done(); }, 340);
  }
  window.addEventListener('touchstart', function (e) {
    if (swipe) unswipe(true);
    var t = e.target, f = e.touches[0];
    if (e.touches.length !== 1 || !swipeable(t) || (window.visualViewport && visualViewport.scale > 1.01)) return;
    swipe = { t: t, x: f.clientX, y: f.clientY, at: now(), n: 0, older: !scrolls(t, 1), newer: !scrolls(t, -1), last: f.clientY, lastAt: now(), speed: 0, d: 0 };
  }, { passive: true });
  window.addEventListener('touchmove', function (e) {
    var s = swipe, f = e.touches[0];
    if (!s) return;
    if (e.touches.length !== 1 || !stack || !stack.tm) { unswipe(true); return; }
    var dy = f.clientY - s.y, dx = f.clientX - s.x;
    if (!s.n) {
      if (Math.hypot(dx, dy) < 9) return;
      // (Sideways, or the card's own to scroll: not a step.)
      var n = dy > 0 ? 1 : -1;
      if (Math.abs(dy) < Math.abs(dx) * 1.3 || !(n > 0 ? s.older : s.newer)) { swipe = null; return; }
      s.n = n;
      s.y = f.clientY;
      dy = 0;
      if (!reduced() && !root.hasAttribute('data-dnui-vt')) {
        s.card = main;
        main.classList.remove('dnui-tm-spring');
        main.classList.add('dnui-tm-drag');
        // (Drawn back, its foot stays at the window's: what's pinned there too.)
        if (n < 0) main.style.transformOrigin = '50% 100%';
      }
    }
    var at = now(), gap = Math.max(1, at - s.lastAt);
    s.speed = s.speed * .6 + (f.clientY - s.last) / gap * .4;
    s.last = f.clientY; s.lastAt = at;
    s.d = Math.max(0, dy * s.n);
    if (s.card && s.card === main) {
      // (Nothing further that way: it hardly gives.)
      var btn = s.n > 0 ? stack.tm.older : stack.tm.newer, give = btn.disabled ? .12 : 1;
      var pull = 110 * (1 - Math.exp(-s.d * give / 170));
      s.card.style.transform = s.n > 0 ? 'translateY(' + pull.toFixed(1) + 'px)' : 'scale(' + (1 - pull * .0009).toFixed(4) + ')';
    }
  }, { passive: true });
  window.addEventListener('touchcancel', function () { unswipe(true); }, { passive: true });
  window.addEventListener('touchend', function (e) {
    var s = swipe;
    if (!s) return;
    var tm = stack && stack.tm, sel = window.getSelection && getSelection(), btn = tm && (s.n > 0 ? tm.older : tm.newer);
    var flick = now() - s.lastAt < 90 && s.speed * s.n > .3 && s.d > 18;
    if (!s.n || !tm || btn.disabled || (sel && !sel.isCollapsed) || !(s.d > 64 || flick)) { unswipe(true); return; }
    swipe = null;
    // (From where the finger left it; back in place if nothing came.)
    if (s.card) setTimeout(function () { if (s.card === main) springBack(s.card, true); }, 900);
    stepBy(s.n);
  }, { passive: true });
  // The same with two fingers on a trackpad (or a wheel): one step a swipe,
  // its coasting no more. One that begins as the item is being read, its
  // card still scrolling or only just stopped, isn't one.
  var rolled = { at: -1e9, sum: 0, used: false, top: 0, low: 0, n: 0, ok: false }, readAt = -1e9;
  var stillFor = 0;
  function stilled() {
    clearTimeout(stillFor);
    stillFor = setTimeout(function () { root.classList.remove('dnui-tm-still'); }, 180);
  }
  document.addEventListener('scroll', function (e) { if (e.target === main) readAt = now(); }, { capture: true, passive: true });
  window.addEventListener('wheel', function (e) {
    var tm = swipeable(e.target), r = rolled, at = e.timeStamp || now();
    if (!tm || e.ctrlKey || e.metaKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    var by = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1), size = Math.abs(by), n = by < 0 ? 1 : -1;
    // (A fresh push while the last one coasts: it had died down, and jumps.
    // Only once it was past its quickest: a swipe gathers speed as it starts.)
    var fresh = at - r.at > 200 || n !== r.n || (r.used && r.low < r.top * .5 && size > r.low * 2.5 + 12);
    r.at = at;
    if (!fresh && r.used) stilled();
    if (fresh) {
      root.classList.remove('dnui-tm-still');
      r.sum = 0; r.used = false; r.n = n; r.top = r.low = size;
      r.ok = !scrolls(e.target, n) && (!main.contains(e.target) || now() - readAt > 350);
    }
    if (size > r.top) r.top = r.low = size;
    r.low = Math.min(r.low, size);
    if (!r.ok || r.used) return;
    r.sum += size;
    if (r.sum < 60) return;
    r.used = true;
    if ((n > 0 ? tm.older : tm.newer).disabled) return;
    // (What's left of its coasting doesn't scroll the item it brought.)
    root.classList.add('dnui-tm-still');
    stilled();
    stepBy(n);
  }, { passive: true });
  // Back from the stack, once however often it's pressed: the clicks after
  // the first (the button pressed again and again as the stack goes) do
  // nothing, and don't fall through to what comes in under where it was.
  var shield = null, vtEnded = 0;
  function leave(tm, el) {
    if (tm.leaving) return;
    tm.leaving = true;
    if (el) shield = { r: el.getBoundingClientRect(), until: Date.now() + 1200 };
    // (Past every step taken in it, to where it was opened from.)
    var by = tm.first != null ? tm.first - 1 - step : -1;
    if (by < -1) history.go(by); else history.back();
  }
  new MutationObserver(function () { if (!root.hasAttribute('data-dnui-vt')) vtEnded = Date.now(); })
    .observe(root, { attributes: true, attributeFilter: ['data-dnui-vt'] });
  // While a card swap plays (and a moment after), or a step through the
  // stack is on its way, the page coming in under it isn't clicked by mistake: a click meant for what was there does
  // nothing. (The stack's arrows and cards still hurry a step along.)
  window.addEventListener('click', function (e) {
    var t = e.target, now = Date.now(), hit = false;
    if (shield && now < shield.until && e.clientX >= shield.r.left - 8 && e.clientX <= shield.r.right + 8 && e.clientY >= shield.r.top - 8 && e.clientY <= shield.r.bottom + 8) {
      shield.until = Math.max(shield.until, now + 700);
      hit = true;
    } else if ((root.hasAttribute('data-dnui-vt') || now - vtEnded < 400 || (stack && stack.tm && (stack.tm.target != null || stack.tm.queued != null || stack.tm.leaving))) && t.closest && !t.closest('.dnui-tm-arrows, .dnui-tm, .dnui-tm-back, .dnui-tm-link, .dnui-tm-cats, [data-dnui-shared]')) hit = true;
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  function dropTimeline(keepStack) {
    var tm = stack && stack.tm;
    if (!tm) return;
    tm.el.remove(); tm.arrows.remove(); if (tm.back) tm.back.remove(); if (tm.link) tm.link.remove(); if (tm.cats) tm.cats.remove();
    nothing(tm, null);
    stack.tm = null;
    root.classList.remove('dnui-tm-on');
    root.classList.remove('dnui-tm-has-cats');
    ['--dnui-tm-cats-top', '--dnui-tm-back-w', '--dnui-tm-back-h', '--dnui-tm-back-top', '--dnui-tm-arrows-w', '--dnui-tm-link-w'].forEach(function (k) { root.style.removeProperty(k); });
    if (keepStack) placeFront();
  }
  // A copy of an item as it was in its list (inside copies of what held
  // it, so the list's styles still reach it), drawn as a page.
  function copyOf(it) {
    var node = (it.el.ownerDocument === document ? it.el : document.importNode(it.el, true)).cloneNode(true);
    cleanCopy(node);
    var card = node;
    for (var p = it.el.parentElement; p && p !== it.list && p.tagName !== 'BODY'; p = p.parentElement) {
      var shell = p.cloneNode(false);
      shell.removeAttribute('id'); shell.removeAttribute('data-dnui-reveal');
      shell.appendChild(node);
      node = shell;
    }
    return { node: node, card: card };
  }
  // Opening: each item behind its own layer, arriving after the one
  // before it, nearest first, as if receding back in time.
  function cascade() {
    var css = '', n = stack.tm.shown.length;
    stack.tm.shown.forEach(function (l) {
      var name = 'dnui-tm-c' + l.k;
      l.el.style.setProperty('view-transition-name', name);
      css += 'html[data-dnui-vt=stack]::view-transition-group(' + name + '){animation:none;z-index:-1}'
        + 'html[data-dnui-vt=stack]::view-transition-new(' + name + '){animation:.42s cubic-bezier(.2,.75,.25,1) ' + (.2 + .09 * (l.k - 1)).toFixed(2) + 's both dnui-tm-recede}';
    });
    var el = document.getElementById('dnui-tm-cascade');
    if (!el) { el = document.createElement('style'); el.id = 'dnui-tm-cascade'; document.head.appendChild(el); }
    el.textContent = css;
  }
  function layers() {
    var tm = stack.tm, gaps = depths(), front = main.getBoundingClientRect();
    var top = stack.top + lead() + tm.depth, off = 0;
    // An item still behind after a step keeps its layer as it was (its
    // pictures already drawn), only moved: built again, they'd snap in
    // after the step, flickering.
    var kept = {};
    (tm.shown || []).forEach(function (l) { if (l.c) kept[l.it.path] = l; });
    tm.el.textContent = '';
    tm.shown = [];
    for (var k = 1; k <= gaps.length; k++) {
      var it = tm.items[tm.at + k];
      off += gaps[k - 1];
      if (!it) continue;
      var s = 1 - k * (narrow() ? .05 : .045);
      var was = kept[it.path];
      var layer = was ? was.el : document.createElement('div'), c = was ? was.c : copyOf(it), inner = was ? was.inner : document.createElement('div');
      if (!was) each(c.node.querySelectorAll('img'), function (x) { x.loading = 'eager'; x.decoding = 'sync'; });
      layer.className = 'dnui-tm-layer';
      layer.setAttribute('data-k', k);
      layer.style.cssText = 'left:' + Math.round(front.left) + 'px;width:' + Math.round(front.width) + 'px;top:' + top + 'px;'
        + 'transform:translateY(' + (-off) + 'px) scale(' + s.toFixed(4) + ');z-index:' + (gaps.length - k);
      inner.className = 'dnui-tm-inner';
      if (!was) { inner.appendChild(c.node); layer.appendChild(inner); }
      // Furthest first, so nearer ones are drawn over them.
      tm.el.insertBefore(layer, tm.el.firstChild);
      // Its date (or first words) just inside the layer's top edge, where
      // the layer shows above the one in front of it: the dates recede.
      var at = c.card.querySelector('time, h1, h2, h3, p') || c.card;
      var d = (at.getBoundingClientRect().top - inner.getBoundingClientRect().top) / s;
      var m = Math.round(Math.max(4, gaps[k - 1] * .22) - d);
      inner.style.marginTop = m + 'px';
      // Only the strip that shows above the one in front: what's below it
      // never shows, even while the front card is still rising into place.
      var strip = Math.round(gaps[k - 1] / s) - m, fade = 'linear-gradient(#000 ' + (strip - 8) + 'px,transparent ' + strip + 'px)';
      inner.style.webkitMaskImage = fade; inner.style.maskImage = fade;
      tm.shown.push({ it: it, el: layer, k: k, c: c, inner: inner });
    }
    var here = tm.items[tm.at];
    tm.older.disabled = !tm.items[tm.at + 1] && !tm.next;
    tm.newer.disabled = tm.at === 0 && !tm.prev;
    tm.older.setAttribute('aria-label', tm.items[tm.at + 1] || !tm.next ? 'Older' : 'Older (next page)');
    tm.newer.setAttribute('aria-label', 'Newer');
    tm.older.title = 'Older (↑)'; tm.newer.title = 'Newer (↓)';
    tm.older.setAttribute('aria-keyshortcuts', 'ArrowUp'); tm.newer.setAttribute('aria-keyshortcuts', 'ArrowDown');
    tm.when.textContent = here.when || ((tm.at + 1) + ' of ' + tm.items.length);
  }
  // The items of the page the stack was opened from are held in a copy that
  // isn't drawn and loads nothing, not in that page itself: it, and all its
  // pictures and players, would be kept as long as the stack, and as long
  // as Back can come to it.
  function unhold(tm) {
    var live = [];
    tm.items.forEach(function (it) { if (it.list && it.list.ownerDocument === document && !it.list.isConnected && live.indexOf(it.list) < 0) live.push(it.list); });
    live.forEach(function (list) {
      var copy = document.implementation.createHTMLDocument('').importNode(list, true);
      var was = Array.prototype.slice.call(list.getElementsByTagName('*')), now = copy.getElementsByTagName('*');
      var all = Array.prototype.slice.call(now);
      tm.items.forEach(function (it) {
        if (it.list !== list) return;
        var i = was.indexOf(it.el);
        if (i < 0 || !all[i]) return;
        it.el = all[i]; it.list = copy;
      });
    });
  }
  // Reads ahead: the items either side, and the list's next (or last)
  // page when the end draws near.
  function settleTimeline() {
    var tm = stack.tm;
    unhold(tm);
    each(tm.el.querySelectorAll('.dnui-tm-layer'), function (l) { l.style.removeProperty('view-transition-name'); });
    main.style.removeProperty('view-transition-name');
    tm.arrows.style.removeProperty('view-transition-name');
    // (Coasting, further along the way it's going.)
    var near = tm.coast ? [1, 2, 3, 4, 5, 6].map(function (d) { return tm.at + d * tm.coast; }) : [tm.at + 1, tm.at - 1, tm.at + 2, tm.at - 2, tm.at + 3];
    near.forEach(function (i) { if (tm.items[i]) get(tm.items[i].url).catch(function () {}); });
    topUp(tm);
    tm.target = null;
    if (tm.draw) tm.draw();
    if (tm.queued != null) {
      var q = tm.queued;
      tm.queued = null;
      setTimeout(function () { if (stack && stack.tm === tm && !root.hasAttribute('data-dnui-vt')) stepTo(tm, q); }, 0);
    } else if (tm.coast) coastOn(tm);
  }
  // Kept ahead: a good run of items behind the one in front (older) and a
  // few before it (newer), the list's pages read one after another until
  // there are (a page may hold none of what's chosen), so the stack never
  // thins out as it's stepped through.
  var AHEAD = 12, BEHIND = 6;
  function topUp(tm, at) {
    if (!stack || stack.tm !== tm || tm.none) return;
    var here = function () { return at != null ? at : tm.at; };
    [['next', function () { return tm.items.length - 1 - here() < AHEAD; }],
     ['prev', function () { return here() < BEHIND; }]].forEach(function (w) {
      var way = w[0], short = w[1], href = tm[way];
      if (!href || tm['loading' + way] || !short()) return;
      more(tm, way).then(function () {
        // (On, while there's more and the page read led somewhere new.)
        if (tm[way] && tm[way] !== href) topUp(tm);
      });
    });
  }
  function more(tm, way) {
    var href = tm[way];
    if (!href || tm['loading' + way]) return tm['loading' + way] || Promise.resolve();
    var p = tm['loading' + way] = get(href).then(function (page) {
      if (!stack || stack.tm !== tm) return;
      var doc = new DOMParser().parseFromString(page.text, 'text/html'), list = doc.querySelector('[data-dnui-main]');
      if (!list) { tm[way] = null; return; }
      var found = queueOf(list, page.url, null, null, tm.key), have = {};
      tm.items.forEach(function (it) { have[it.path] = true; });
      var fresh = found.items.filter(function (it) { delete it.box; return !have[it.path]; });
      if (way === 'next') { tm.items = tm.items.concat(fresh); tm.next = found.next || null; }
      else { tm.items = fresh.concat(tm.items); tm.at += fresh.length; tm.prev = found.prev || null; }
      if (!root.hasAttribute('data-dnui-vt') && !drawnBack()) layers();
    }).catch(function () { tm[way] = null; }).then(function () { tm['loading' + way] = null; });
    return p;
  }
  // Clicked again while one is moving: that one hurries to its end and
  // the next goes on from there, however many clicks ahead.
  // An arrow steps as it's pressed (not as it's let go), and held down it
  // coasts on, step after step, until it's let go. (Enter or Space: one.)
  function holdable(tm, btn, n) {
    var timer = null, pressed = false;
    function end() {
      clearTimeout(timer);
      if (tm.coast === n) { tm.coast = 0; tm.coasted = false; root.classList.remove('dnui-tm-coasting'); }
    }
    function begin() {
      stepBy(n);
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (!stack || stack.tm !== tm) return;
        tm.coast = n;
        root.classList.add('dnui-tm-coasting');
        // (The next one queued now, the rest as each lands.)
        if (tm.queued == null) stepBy(n);
      }, 380);
    }
    btn.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || btn.disabled) return;
      pressed = true;
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      begin();
    });
    // (The same press from the keyboard: the up and down arrow keys.)
    btn.dnuiHold = { begin: begin, end: end, show: function (on) { btn.classList.toggle('dnui-tm-pressed', on); } };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (k) { btn.addEventListener(k, end); });
    btn.addEventListener('contextmenu', function (e) { if (pressed) e.preventDefault(); });
    btn.addEventListener('click', function (e) {
      if (pressed) { pressed = false; return; }
      stepBy(n);
    });
  }
  // Held: on to the next as soon as the step before has quite finished.
  function coastOn(tm) {
    var tries = 0;
    setTimeout(function again() {
      tries++;
      if (!stack || stack.tm !== tm || !tm.coast) return;
      if ((root.hasAttribute('data-dnui-vt') || tm.target != null) && tries < 120) { setTimeout(again, 16); return; }
      stepBy(tm.coast);
    }, 0);
  }
  function stepBy(n) {
    var tm = stack && stack.tm;
    note('step', n + ' at=' + (tm && tm.at) + ' q=' + (tm && tm.queued) + ' t=' + (tm && tm.target) + (tm && tm.coast ? ' coast=' + tm.coast : ''));
    if (!tm || tm.none) return;
    var base = tm.queued != null ? tm.queued : tm.target != null ? tm.target : tm.at, j = base + n;
    // (Reading on at once, from where it's going, not once it's there.)
    if (n < 0) topUp(tm, Math.max(0, j)); else topUp(tm, Math.min(j, tm.items.length - 1));
    if (!tm.items[j]) {
      var way = n > 0 ? 'next' : 'prev';
      if (!tm[way]) return;
      var before = tm.items.length;
      more(tm, way).then(function () {
        if (!stack || stack.tm !== tm || tm.items.length === before) return;
        stepBy(n > 0 ? 1 : -1);
      });
      return;
    }
    if (loading || root.hasAttribute('data-dnui-vt')) {
      tm.queued = j;
      hurry();
      return;
    }
    stepTo(tm, j);
  }
  function stepTo(tm, j) {
    if (j === tm.at || !tm.items[j]) return;
    tm.target = j;
    tm.going = { to: j, older: j > tm.at };
    // Each step a place in history, Back stepping back through them; a run
    // coasted through (an arrow held) one place, where it ends.
    go(new URL(tm.items[j].url), tm.coasted ? 'replace' : true, 0, j < tm.at);
    if (tm.coast) tm.coasted = true;
  }
  function hurry() {
    if (!moment || !document.getAnimations) return;
    each(document.getAnimations(), function (a) {
      var e = a.effect;
      if (e && e.pseudoElement && e.pseudoElement.indexOf('::view-transition') === 0) try { a.playbackRate = 4; } catch (_) {}
    });
  }
  // Each item its own layer while it moves: the one leaving flies past
  // the visitor (older) or comes in from there (newer); the rest move up
  // or back one place, each into the next one's spot.
  function nameStep(going, after) {
    var tm = stack.tm, gaps = depths(), n = gaps.length, from = after ? (going.older ? going.to - 1 : going.to + 1) : tm.at;
    var name = function (it) { return 'dnui-tm-' + it.id; };
    var front = tm.items[tm.at];
    main.style.viewTransitionName = name(front);
    tm.shown.forEach(function (s) { s.el.style.viewTransitionName = name(s.it); });
    tm.arrows.style.viewTransitionName = 'dnui-tm-arrows';
    if (after) return;
    // What doesn't change in a step (the header, Back, the categories, the
    // arrows, the cards only moving) is never faded out and in (a frame of
    // everything faint, flickering): its old self shows until the new one
    // is drawn over it. Only the cards going and coming fade.
    // (Laid one over the other, not added together as a cross-fade has
    // them: both whole, added, would wash out to white.)
    var css = '::view-transition-old(*){animation:none;opacity:1;mix-blend-mode:normal}::view-transition-new(*){animation:none;opacity:1;mix-blend-mode:normal}', z = function (it, v) { css += '::view-transition-group(' + name(it) + '){z-index:' + v + '}'; };
    for (var i = Math.max(0, Math.min(from, going.to) - 1); i <= Math.min(tm.items.length - 1, Math.max(from, going.to) + n + 1); i++) {
      var d = Math.min(Math.abs(i - from), Math.abs(i - going.to));
      z(tm.items[i], n + 1 - d);
    }
    var gone = going.older ? tm.items[from] : tm.items[from + n], come = going.older ? tm.items[going.to + n] : tm.items[going.to];
    // The one changing between its copy in the stack and its page: the
    // copy gives way quickly, so the words don't show twice.
    // (Quicker than they were, and quicker still while an arrow is held.)
    var f = stack.tm.coast ? .55 : .8, T = function (x) { return (x * f).toFixed(3) + 's'; };
    var moved = going.older ? tm.items[going.to] : tm.items[from];
    // (The one changing between its copy in the stack and its page: coming
    // forward, its page covers the copy at once; going back, its page fades
    // away over the copy.)
    if (moved && !going.older) css += '::view-transition-old(' + name(moved) + '){opacity:1;z-index:1;animation:' + T(.32) + ' ease both dnui-vt-fade-out}';
    if (going.older) {
      if (gone) css += '::view-transition-group(' + name(gone) + '){z-index:' + (n + 3) + '}::view-transition-old(' + name(gone) + '){opacity:1;animation:' + T(.42) + ' cubic-bezier(.4,0,.2,1) both dnui-tm-out;transform-origin:50% 0}';
      if (come) css += '::view-transition-new(' + name(come) + '){animation:' + T(.32) + ' ease ' + T(.12) + ' both dnui-tm-appear;transform-origin:50% 0}';
    } else {
      if (come) css += '::view-transition-group(' + name(come) + '){z-index:' + (n + 3) + '}::view-transition-new(' + name(come) + '){animation:' + T(.42) + ' cubic-bezier(.2,.8,.2,1) both dnui-tm-in;transform-origin:50% 0}';
      if (gone) css += '::view-transition-old(' + name(gone) + '){opacity:1;animation:' + T(.22) + ' ease both dnui-vt-fade-out}';
    }
    for (var h = 1; h <= 16; h++) css += '::view-transition-group(dnui-shared-' + h + '){z-index:' + (n + 10) + '}';
    // (A step's only, whatever plays next.)
    sheet().textContent = css.replace(/(^|\})::view-transition/g, '$1html[data-dnui-vt=step]::view-transition');
  }

  // The arrows in 3D (WebGL): a bevelled arrow, glossy, in the page's
  // tint, lit from above. One drawing context for both; each button shows
  // its own copy. Without WebGL they stay the drawn chevrons.
  var glArrows = null;
  function arrowRenderer() {
    if (glArrows !== null) return glArrows;
    glArrows = false;
    var cv = document.createElement('canvas'), g;
    try { g = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true }); } catch (_) {}
    if (!g) return glArrows;
    // The outline, pointing up (+y), counter-clockwise.
    var P = [[0, 1], [-.78, .12], [-.3, .12], [-.3, -.92], [.3, -.92], [.3, .12], [.78, .12]];
    function inset(pts, d) {
      return pts.map(function (p, i) {
        var a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
        var e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
        var l1 = Math.hypot(e1[0], e1[1]), l2 = Math.hypot(e2[0], e2[1]);
        var n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2];
        var m = [n1[0] + n2[0], n1[1] + n2[1]], ml = Math.hypot(m[0], m[1]) || 1;
        m = [m[0] / ml, m[1] / ml];
        var k = d / Math.max(.25, m[0] * n1[0] + m[1] * n1[1]);
        return [p[0] + m[0] * k, p[1] + m[1] * k];
      });
    }
    var T = .34, B = .09, Q = inset(P, B), v = [], nrm = [];
    function tri(a, b, c, na, nb, nc) { v.push.apply(v, a.concat(b, c)); nrm.push.apply(nrm, na.concat(nb || na, nc || na)); }
    function face(pts, z, n, flip) {
      var t = [[0, 1, 6], [2, 3, 4], [2, 4, 5]];
      t.forEach(function (f) {
        var a = pts[f[0]].concat(z), b = pts[f[1]].concat(z), c = pts[f[2]].concat(z);
        if (flip) tri(a, c, b, n); else tri(a, b, c, n);
      });
    }
    face(Q, T / 2, [0, 0, 1]);
    face(P, -T / 2, [0, 0, -1], true);
    for (var i = 0; i < P.length; i++) {
      var j = (i + 1) % P.length, e = [P[j][0] - P[i][0], P[j][1] - P[i][1]], l = Math.hypot(e[0], e[1]);
      var out = [e[1] / l, -e[0] / l, 0], bev = [out[0] * .7, out[1] * .7, .71];
      var a = P[i].concat(T / 2 - B), b = P[j].concat(T / 2 - B), c = Q[j].concat(T / 2), d = Q[i].concat(T / 2);
      tri(a, b, c, bev); tri(a, c, d, bev);
      var a2 = P[i].concat(-T / 2), b2 = P[j].concat(-T / 2);
      tri(a2, b2, b, out); tri(a2, b, a, out);
    }
    function shader(type, src) { var s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); return s; }
    var prog = g.createProgram();
    g.attachShader(prog, shader(g.VERTEX_SHADER,
      'attribute vec3 p;attribute vec3 n;uniform mat4 m;uniform mat4 pr;varying vec3 vn;varying vec3 vp;' +
      'void main(){vec4 w=m*vec4(p,1.);vp=w.xyz;vn=mat3(m)*n;gl_Position=pr*w;}'));
    g.attachShader(prog, shader(g.FRAGMENT_SHADER,
      'precision mediump float;varying vec3 vn;varying vec3 vp;uniform vec3 c;uniform float glow;' +
      'void main(){vec3 N=normalize(vn);vec3 V=normalize(-vp);vec3 L=normalize(vec3(-.35,.85,.55));vec3 H=normalize(L+V);' +
      'float d=max(dot(N,L),0.);float s=pow(max(dot(N,H),0.),110.);float s2=pow(max(dot(N,normalize(vec3(.6,.3,.8)+V)),0.),24.);' +
      'float f=pow(1.-max(dot(N,V),0.),2.5);vec3 R=reflect(-V,N);' +
      'float hz=smoothstep(-.05,.25,R.y);vec3 env=mix(c*.18,mix(c,vec3(1.),.75),hz);' +
      'vec3 col=c*(.18+.62*d)+env*(.28+.5*f)+vec3(1.)*(s*1.6+s2*.12)+mix(c,vec3(1.),.5)*f*.35;' +
      'gl_FragColor=vec4(col*(1.+glow*.22),1.);}'));
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) return glArrows;
    var buf = g.createBuffer(), nb = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, buf); g.bufferData(g.ARRAY_BUFFER, new Float32Array(v), g.STATIC_DRAW);
    g.bindBuffer(g.ARRAY_BUFFER, nb); g.bufferData(g.ARRAY_BUFFER, new Float32Array(nrm), g.STATIC_DRAW);
    var count = v.length / 3;
    function mul(a, b) {
      var o = new Array(16);
      for (var r = 0; r < 4; r++) for (var k = 0; k < 4; k++) o[k * 4 + r] = a[r] * b[k * 4] + a[4 + r] * b[k * 4 + 1] + a[8 + r] * b[k * 4 + 2] + a[12 + r] * b[k * 4 + 3];
      return o;
    }
    function rx(t) { var c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
    function rz(t) { var c = Math.cos(t), s = Math.sin(t); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
    function tr(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; }
    function persp(fov, near, far) { var f = 1 / Math.tan(fov / 2); return [f, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]; }
    glArrows = function (out, colour, back, hover, press) {
      var size = out.width;
      if (cv.width !== size) { cv.width = cv.height = size; }
      g.viewport(0, 0, size, size);
      g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      g.enable(g.DEPTH_TEST);
      g.useProgram(prog);
      // Back: tipped away, toward the vanishing point up behind the stack;
      // forward: the same, turned round to point out of the page.
      var lean = -1.0, turn = back ? .22 : Math.PI + .22, push = press ? -.25 : hover ? .12 : 0;
      var m = mul(tr(0, back ? -.08 : .08, -3.1 + push * (back ? -1 : 1)), mul(rx(lean), rz(turn)));
      g.uniformMatrix4fv(g.getUniformLocation(prog, 'm'), false, new Float32Array(m));
      g.uniformMatrix4fv(g.getUniformLocation(prog, 'pr'), false, new Float32Array(persp(.62, .1, 20)));
      g.uniform3fv(g.getUniformLocation(prog, 'c'), colour);
      g.uniform1f(g.getUniformLocation(prog, 'glow'), hover ? 1 : 0);
      var pl = g.getAttribLocation(prog, 'p'), nl = g.getAttribLocation(prog, 'n');
      g.bindBuffer(g.ARRAY_BUFFER, buf); g.enableVertexAttribArray(pl); g.vertexAttribPointer(pl, 3, g.FLOAT, false, 0, 0);
      g.bindBuffer(g.ARRAY_BUFFER, nb); g.enableVertexAttribArray(nl); g.vertexAttribPointer(nl, 3, g.FLOAT, false, 0, 0);
      g.drawArrays(g.TRIANGLES, 0, count);
      var x = out.getContext('2d');
      x.clearRect(0, 0, size, size);
      x.drawImage(cv, 0, 0);
    };
    return glArrows;
  }
  // The arrows' colour: one that stands out from the page, the same on
  // every item (not each one's tint): silver on a dark page, graphite on a
  // light one, or the site's own (--dnui-tm-arrow-colour).
  function tintRGB() {
    var own = getComputedStyle(root).getPropertyValue('--dnui-tm-arrow-colour').trim(), dark = looksDark, rgb;
    if (own) {
      var x = document.createElement('canvas').getContext('2d');
      x.fillStyle = own;
      x.fillRect(0, 0, 1, 1);
      var d = x.getImageData(0, 0, 1, 1).data;
      rgb = [d[0] / 255, d[1] / 255, d[2] / 255];
    } else rgb = dark ? [.88, .89, .93] : [.17, .17, .21];
    root.style.setProperty('--dnui-tm-ink', 'rgb(' + rgb.map(function (c) { return Math.round(c * 255); }).join(' ') + ')');
    root.style.setProperty('--dnui-tm-arrow', dark && !own ? '#1b1b22' : '#fff');
    return rgb;
  }
  function arrows3D(tm) {
    var draw = arrowRenderer();
    if (!draw) return;
    tm.arrows.classList.add('dnui-tm-3d');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    [[tm.older, true], [tm.newer, false]].forEach(function (b) {
      var button = b[0], back = b[1], c = document.createElement('canvas'), hover = false, press = false;
      button.textContent = '';
      c.className = 'dnui-tm-arrow';
      c.setAttribute('aria-hidden', 'true');
      button.appendChild(c);
      function paint() {
        var css = button.clientWidth || 64;
        c.width = c.height = Math.round(css * dpr);
        draw(c, tm.colour || (tm.colour = tintRGB()), back, hover && !button.disabled, press);
      }
      button.addEventListener('pointerenter', function () { hover = true; paint(); });
      button.addEventListener('pointerleave', function () { hover = press = false; paint(); });
      button.addEventListener('pointerdown', function () { press = true; paint(); });
      button.addEventListener('pointerup', function () { press = false; paint(); });
      var show = button.dnuiHold.show;
      button.dnuiHold.show = function (on) { show(on); press = on; paint(); };
      button.addEventListener('focus', function () { hover = true; paint(); });
      button.addEventListener('blur', function () { hover = false; paint(); });
      b.push(paint);
      (tm.paints = tm.paints || []).push(paint);
    });
    tm.draw = function () { tm.colour = tintRGB(); tm.paints.forEach(function (p) { p(); }); };
    requestAnimationFrame(tm.draw);
  }
  // After a page group's router or any other handler.
  window.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a[href]') : null, url = target(a);
    if (!url) return;
    e.preventDefault();
    // Every category: the stack of every item, All chosen.
    if (termIndexOf(url) && !root.hasAttribute('data-dnui-vt') && timeMachineAll(true, url)) return;
    // A category's page, from outside the stack: the stack of its items.
    if (!(stack && stack.tm) && termHome(url) && !root.hasAttribute('data-dnui-vt') && timeMachineTerm(true, url)) return;
    // A category, from the stack: chosen on its own, the stack showing
    // its items. (Its own page is the stack too.)
    var t = stack && stack.tm && termOf(url);
    if (t) { if (!root.hasAttribute('data-dnui-vt')) filterTo(stack.tm, [t], false, true); return; }
    // The item's own address (its date) outside the stack of items: it's
    // the page showing, read again in place (no card swap), where it was.
    if (!(stack && stack.tm) && path(url) === shown && !url.hash && !listOf(shown)) {
      delete cache[bare(url.href)];
      refreshing = true;
      go(url, false, window.scrollY, false);
      return;
    }
    from = cardOf(a);
    fromLink = a;
    // (The item's own address from the stack, its date: a page of its own
    // in history, Back from it the stack again, at that item.)
    go(url, true, 0, false);
  });
  // Each item that comes to the front: its categories marked as chosen.
  document.addEventListener('dnui:viewswap', function () { if (stack && stack.tm) markTerms(stack.tm); });
  // A place on this page (`#oscars-party`: a search result, a link to the
  // next project): the browser goes there, then it's held there too, once
  // any smooth scroll has finished.
  window.addEventListener('hashchange', function () {
    var id = location.hash ? decodeURIComponent(location.hash.slice(1)) : '';
    var spot = dated(location.hash) || id && document.getElementById(id);
    if (!spot) return;
    // (Folded away, the browser couldn't go there: unfolded, then there.)
    if (spot.closest('[data-dnui-folded]')) { unfold(true); spot.scrollIntoView({ behavior: 'instant', block: 'start' }); }
    var done = false;
    var hash = location.hash;
    function settle() {
      if (done) return;
      done = true;
      window.removeEventListener('scrollend', settle);
      if (location.hash === hash) holdAt(spot);
    }
    window.addEventListener('scrollend', settle);
    setTimeout(settle, 900);
  });
  // Back (or Forward) within the page, from a place on it to where it was
  // (`/projects/#oscars-party` back to `/projects/`): where it was when
  // the place was gone to, or the place, without reading the page again.
  var lastHash = location.hash;
  function inPage(state) {
    lastHash = location.hash;
    stopGlide();
    dropHold();
    if (keeping) keeping();
    if (state && state.dnuiPage) step = state.n || 0;
    unfold(true);
    steer();
    var el = null;
    try { el = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null; } catch (_) {}
    // (As far into the place as it was, if that's known: pictures that
    // have come in above since can't move it.)
    var depth = intoFor(state, el), top = el ? el.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0) : 0;
    var to = depth != null ? top + depth : state && state.dnuiPage && typeof state.y === 'number' ? state.y : top;
    // (Near: a smooth scroll. Far, across the page: there at once, as a
    // place far down is opened, not a long scroll past everything between.)
    var far = Math.abs(to - window.scrollY) > window.innerHeight * 1.5;
    note('in page', (location.hash || '(top)') + ' y=' + Math.round(to) + (far ? ' far' : ''));
    var smooth = root.style.scrollBehavior;
    if (far || reduced()) root.style.scrollBehavior = 'auto';
    window.scrollTo({ top: to, left: 0, behavior: far || reduced() ? 'instant' : 'smooth' });
    root.style.scrollBehavior = smooth;
    if (far && el && (depth != null || !(state && state.dnuiPage && typeof state.y === 'number'))) holdAt(el, depth);
  }
  // (Whether a link goes on to the very next one of the things it's in,
  // a project's Next button.)
  function nextOf(a, spot) {
    for (var x = a; x && x.parentElement && x.parentElement !== spot.parentElement; x = x.parentElement) {}
    return !!(x && x.parentElement === spot.parentElement && x.nextElementSibling === spot);
  }
  // The place a link in `spot` goes to that's the very next one after it
  // (its Next button's).
  function nextAfter(spot) {
    var on = null;
    each(spot.querySelectorAll('a[href*="#"]'), function (l) {
      if (on) return;
      var t = null;
      try { t = new URL(l.getAttribute('href'), location.href); t = path(t) === path(location) && t.hash && document.getElementById(decodeURIComponent(t.hash.slice(1))); } catch (_) { t = null; }
      if (t && nextOf(l, t)) on = t;
    });
    return on;
  }
  // A glide on to the next one: the page's own, aimed each frame at where
  // the place is then (pictures coming in on the way can't throw it off).
  // Pressed again on the way, the same glide goes on one further, at
  // once, from wherever it's got to: every press does something there and
  // then, none waits to fire later. Scrolling by hand, or any other click,
  // stops it where it is.
  var glide = null;
  function stopGlide() {
    var g = glide;
    if (!g) return;
    glide = null;
    cancelAnimationFrame(g.frame);
    window.removeEventListener('wheel', glideWheel, true);
    window.removeEventListener('touchmove', stopGlide, true);
    window.removeEventListener('keydown', glideKey, true);
    note('glide stop', location.hash);
  }
  // What stops it: a new turn of the wheel (not one still coasting from
  // before the press, which is kept from moving the page meanwhile), a
  // drag (not a tap: that may be the next press), a key that scrolls.
  function glideWheel(e) {
    if (glide && wheelRun <= glide.began) { if (e.cancelable) e.preventDefault(); return; }
    stopGlide();
  }
  function glideKey(e) {
    if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End|Escape)$/.test(e.key) || (e.key === ' ' && !(e.target && e.target.closest && e.target.closest('a,button,input,textarea,select,[contenteditable]')))) stopGlide();
  }
  // The one of `spot`'s kind the visitor's reading: across the upper part
  // of the window.
  function readingOf(spot) {
    var line = window.innerHeight * 0.3, found = null;
    each(spot.parentElement.children, function (x) {
      if (found || !x.id) return;
      var r = x.getBoundingClientRect();
      if (r.height && r.top <= line && r.bottom > line) found = x;
    });
    return found;
  }
  // A Next press: on from the one being glided to, or else the one being
  // read (whichever Next button it was: one still in sight from the one
  // before can't send it back to where it already is).
  function glideOn(spot) {
    // (One that's stopped moving, whatever stopped it, is over: never one
    // left standing that every press after only adds to. Nor one on its way up to
    // the list: Next goes on from what's in view.)
    if (glide && (glide.up || now() - (glide.moved || glide.began) > 500)) stopGlide();
    var g = glide, from = g ? g.spot : readingOf(spot);
    var on = from ? nextAfter(from) : spot;
    if (!on) { note('next none', from && from.id); return; }
    if (g) {
      if (on === g.spot) return;
      g.spot = on;
    } else {
      g = startGlide(on);
    }
    history.pushState({ dnuiPage: true, n: step, y: 0 }, '', '#' + encodeURIComponent(g.spot.id));
    lastHash = location.hash;
    steer();
    note('next', location.hash);
    runGlide(g);
  }
  function startGlide(spot) {
    var g = glide = { spot: spot, began: now() };
    window.addEventListener('wheel', glideWheel, { capture: true, passive: false });
    window.addEventListener('touchmove', stopGlide, { capture: true, passive: true });
    window.addEventListener('keydown', glideKey, true);
    dropHold();
    // (What's folded above, back where it was with the window held
    // still, before it moves.)
    unfold();
    if (keeping) keeping();
    return g;
  }
  // Up the page to the list (a link marked `data-dnui-glide`): the same
  // glide, however far, so it's plain which way the page went.
  function glideUp(spot, hash, keyed) {
    var g = startGlide(spot);
    g.up = true;
    // (Up to the list above the places the address follows: the page's own
    // address, as scrolling up to it gives.)
    var list = placesDown();
    if (list.length && list.indexOf(spot) < 0 && spot.compareDocumentPosition(list[0]) & Node.DOCUMENT_POSITION_FOLLOWING) hash = '';
    if (location.hash !== hash) history.pushState({ dnuiPage: true, n: step, y: 0 }, '', hash || location.pathname + location.search);
    lastHash = location.hash;
    steer();
    note('up', location.hash);
    // (From the keyboard, Tab goes on from there, as the browser's own
    // way to a place on the page has it.)
    if (keyed) {
      if (!spot.hasAttribute('tabindex')) { spot.tabIndex = -1; spot.setAttribute('data-dnui-arrival', ''); }
      spot.focus({ preventScroll: true });
    }
    runGlide(g);
  }
  function runGlide(g) {
    var target = g.spot;
    function to() { return Math.max(0, Math.min(document.documentElement.scrollHeight - window.innerHeight, target.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(target).scrollMarginTop) || 0))); }
    if (reduced()) { window.scrollTo({ top: to(), left: 0, behavior: 'instant' }); stopGlide(); if (!g.up) holdAt(target); return; }
    // From where it is now: a first press eases in and out; one on the way,
    // already moving, only eases out.
    var y0 = window.scrollY, began = now(), moving = !!g.frame, last = null;
    var span = Math.min(1100, Math.max(450, 380 + Math.abs(to() - y0) * 0.12));
    cancelAnimationFrame(g.frame);
    (function frame() {
      if (glide !== g) return;
      g.moved = now();
      var t = Math.min(1, (now() - began) / span);
      var e = moving ? 1 - Math.pow(1 - t, 3) : (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      // (On the way up, pictures coming in above move the page on under
      // the window, held still: the glide carries on from there.)
      if (g.up && last !== null && e < .8 && Math.abs(window.scrollY - last) > 1) y0 += (window.scrollY - last) / (1 - e);
      var smooth = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      window.scrollTo({ top: y0 + (to() - y0) * e, left: 0, behavior: 'instant' });
      root.style.scrollBehavior = smooth;
      last = window.scrollY;
      if (t < 1) { g.frame = requestAnimationFrame(frame); return; }
      stopGlide();
      if (!g.up) holdAt(target);
    })();
  }
  // (Where it was, kept as a place on it is gone to.)
  window.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href*="#"]');
    if (!a || (a.target && a.target !== '_self')) { stopGlide(); return; }
    var u = new URL(a.getAttribute('href'), location.href);
    if (!(u.origin === location.origin && path(u) === path(location) && u.hash)) return;
    var spot = null;
    try { spot = document.getElementById(decodeURIComponent(u.hash.slice(1))); } catch (_) {}
    // A Next button (on to the very next one, from the one before it):
    // a glide there, the way it reads, however far; pressed again on the
    // way, the glide goes on one further.
    if (spot && !(stack && stack.tm) && !moment && nextOf(a, spot)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!glide) save();
      glideOn(spot);
      return;
    }
    stopGlide();
    // A link marked to glide ("All projects", back up to the list).
    if (spot && a.hasAttribute('data-dnui-glide') && !(stack && stack.tm) && !moment && spot.getBoundingClientRect().top < -1) {
      e.preventDefault();
      e.stopImmediatePropagation();
      save();
      glideUp(spot, u.hash, e.detail === 0);
      return;
    }
    // (A search's result: up the page or down, and even to where the
    // address already is, it's gone to, once the search has closed and
    // put the page back where it was.)
    var fromSearch = !!(a.closest && a.closest('dialog'));
    if (u.hash === location.hash && !fromSearch) return;
    if (!fromSearch) save();
    // A place further down this page (a project, from the list of them at
    // the top, near or far), or a search's result: gone to with what's
    // above it folded away, as a page opened there is, so it's there at
    // once and pictures still coming in above can't push it out of sight
    // or leave the window blank on the way. (Up the page, to the list:
    // the glide above.)
    if (!spot || (stack && stack.tm) || moment || (!fromSearch && spot.getBoundingClientRect().top <= 1)) return;
    e.preventDefault();
    if (!fromSearch) e.stopImmediatePropagation();
    function jump() {
      if (fromSearch) save();
      history.pushState({ dnuiPage: true, n: step, y: 0 }, '', u.href);
      lastHash = location.hash;
      steer();
      fold(spot);
      var smooth = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      spot.scrollIntoView({ behavior: 'instant', block: 'start' });
      root.style.scrollBehavior = smooth;
      note('in page', u.hash + ' folded' + (fromSearch ? ' (search)' : ''));
      holdAt(spot);
    }
    if (fromSearch) setTimeout(jump, 0); else jump();
  }, true);
  window.addEventListener('hashchange', function () { lastHash = location.hash; });
  window.addEventListener('popstate', function (e) {
    var state = e.state;
    if (path(location) === shown && location.hash !== lastHash && !(stack && stack.tm) && !moment) { inPage(state); return; }
    if (!state || !state.dnuiPage) return;
    // Back to the page that's showing (from a photo opened full screen).
    if ((state.n || 0) === step && path(location) === shown) return;
    var back = (state.n || 0) < step;
    step = state.n || 0;
    from = null; fromLink = null;
    arriving = state;
    if (turnBack(new URL(location.href), state.y || 0, back)) return;
    // Back (or Forward) through the stack's steps: a step, as the arrows take.
    var tm = stack && stack.tm, j = tm && !tm.none && !root.hasAttribute('data-dnui-vt') ? indexIn(tm, path(location)) : -1;
    if (j >= 0 && tm.items[j] && j !== tm.at) {
      tm.queued = null; tm.coast = 0; tm.coasted = false; root.classList.remove('dnui-tm-coasting');
      tm.target = j;
      tm.going = { to: j, older: j > tm.at };
      go(new URL(location.href), false, 0, j < tm.at);
      return;
    }
    // (Another kind of post chosen in the stack: the list shows that now,
    // from its start.)
    var kind = /[?&]show=(article|post)s/.exec(location.search), other = window.__dnuiPostKindPicked && (kind ? kind[1] : '') !== kindNow();
    go(new URL(location.href), false, other ? 0 : state.y || 0, back);
  });
  // Back (or Forward) while a card swap plays, to the page it's leaving:
  // the swap turns round where it is and runs back, and that page is put
  // in under it as it lands, as it was. (Anywhere else, the next swap
  // starts from where this one ends.)
  function turnBack(url, y, back) {
    var t = moment;
    if (!t || momentLeft !== path(url) || !document.getAnimations) return false;
    var anims = document.getAnimations().filter(function (a) {
      var fx = a.effect, end = fx && fx.getComputedTiming ? fx.getComputedTiming().endTime : Infinity;
      return fx && fx.pseudoElement && /^::view-transition/.test(fx.pseudoElement) && isFinite(end) && a.playState !== 'finished';
    });
    if (!anims.length) return false;
    var token = loading = {}, page = null, held = false, ended = false;
    root.setAttribute('aria-busy', 'true');
    anims.forEach(function (a) { try { a.reverse(); } catch (_) {} });
    function end() {
      if (ended) return;
      ended = true;
      try { t.skipTransition(); } catch (_) {}
      if (loading === token) { loading = null; root.removeAttribute('aria-busy'); }
    }
    // Each held just short of where it began: the swap waits on them, so
    // it doesn't end (showing the page it was going to) before the one
    // it's going back to is in.
    (function watch() {
      if (ended || moment !== t) return;
      var left = 0;
      anims.forEach(function (a) {
        if (a.playState === 'paused') return;
        var delay = a.effect.getComputedTiming().delay || 0;
        if ((a.currentTime || 0) <= delay + 40) { a.pause(); a.currentTime = delay + 1; }
        else left++;
      });
      if (!left) { held = true; put(); } else requestAnimationFrame(watch);
    })();
    function put() {
      if (!held || !page || ended || loading !== token) return;
      reversing = { end: end };
      try { show(page.doc, page.next, page.url, false, y, back).then(null, end); } catch (_) { reversing = null; end(); }
    }
    get(url.href).then(function (got) {
      if (loading !== token) return;
      var doc = new DOMParser().parseFromString(got.text, 'text/html'), next = doc.querySelector('[data-dnui-main]');
      if (!next || doc.querySelector('.dnui-view[data-dnui-views]') || clashes(doc, got.url)) throw new Error('whole page');
      var final = new URL(got.url);
      final.hash = url.hash;
      page = { doc: doc, next: next, url: final };
      put();
    }).catch(function () { if (loading === token) location.reload(); });
    return true;
  }
  // Scrolled from one of a page's addresses to another (from the landing
  // down into the blog): the address follows, in place (each scroll isn't
  // a step for Back), so a reload, a link shared or Back from a post comes
  // to the part that was showing. Not while the router scrolls itself.
  var ticking = false;
  function steer() { steering = Date.now() + 2500; steeredAt = now(); }
  function letSteer(e) { if (e && e.type === 'wheel' && wheelRun <= steeredAt) return; steering = 0; }
  ['wheel', 'touchstart', 'keydown'].forEach(function (k) { window.addEventListener(k, letSteer, { passive: true }); });
  window.addEventListener('scrollend', function () { if (steering) setTimeout(letSteer, 50); });
  function follow() {
    ticking = false;
    if (Date.now() < steering || loading || root.hasAttribute('data-dnui-vt') || stack) return;
    var here = places(), keys = Object.keys(here);
    if (keys.length < 2 || here[shown] === undefined) return;
    var at = null, line = innerHeight / 3;
    keys.forEach(function (k) {
      var id = here[k], el = id ? document.getElementById(id) : null;
      if (!id) { if (at === null) at = k; return; }
      if (el && el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0) <= line) at = k;
    });
    if (at === null || at === shown) return;
    shown = at;
    var state = {};
    for (var k in (history.state || {})) state[k] = history.state[k];
    state.dnuiPage = true; state.n = state.n || 0; state.y = window.scrollY;
    try { history.replaceState(state, '', new URL(at, location.href).pathname + location.search); } catch (_) {}
    markCurrent();
  }
  // The places down a page that its own links go to (each project, from
  // the list of them at the top): the most of them side by side. The
  // address follows the one being read, in place (each isn't a step for
  // Back), and is the page's own again with the list back in view, so a
  // link shared or a reload comes to that project.
  var down = null, downAt = null;
  function placesDown() {
    var main = document.querySelector('[data-dnui-main]');
    if (down && downAt === main && down.every(function (el) { return el.isConnected; })) return down;
    var groups = [], seen = {};
    downAt = main;
    down = [];
    if (!main) return down;
    each(main.querySelectorAll('a[href*="#"]'), function (a) {
      var u, el = null;
      try { u = new URL(a.getAttribute('href'), location.href); } catch (_) { return; }
      if (!u.hash || u.origin !== location.origin || path(u) !== path(location)) return;
      try { el = document.getElementById(decodeURIComponent(u.hash.slice(1))); } catch (_) {}
      if (!el || !main.contains(el) || seen[el.id]) return;
      seen[el.id] = true;
      var g = groups.filter(function (x) { return x.parent === el.parentElement; })[0];
      if (!g) groups.push(g = { parent: el.parentElement, places: [] });
      g.places.push(el);
    });
    groups.forEach(function (g) { if (g.places.length >= 2 && g.places.length > down.length) down = g.places; });
    // (In the page's order, whatever order its links are in.)
    down.sort(function (a, b) { return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
    return down;
  }
  function track() {
    tracking = false;
    if (Date.now() < steering || glide || loading || moment || root.hasAttribute('data-dnui-vt') || (stack && stack.tm)) return;
    var list = placesDown();
    if (!list.length || dated(location.hash)) return;
    var line = innerHeight * 0.3, at = null;
    list.forEach(function (el) {
      if (el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0) <= line) at = el;
    });
    var hash = at ? '#' + encodeURIComponent(at.id) : '';
    if (hash === location.hash) return;
    var state = {};
    for (var k in (history.state || {})) state[k] = history.state[k];
    state.dnuiPage = true; state.n = state.n || 0; state.y = window.scrollY + (folded ? folded.shift || 0 : 0);
    keepDepth(state, hash);
    // (Once for each place passed: Safari allows only so many a second.)
    try { history.replaceState(state, '', location.pathname + location.search + hash); } catch (_) {}
    lastHash = location.hash;
  }
  var tracking = false, arriving = null;
  // Where it's scrolled to, kept as it settles (a browser may not say
  // when the page goes), for a reload; not every frame (Safari limits it).
  var settling = null;
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; setTimeout(follow, 60); }
    if (!tracking) { tracking = true; setTimeout(track, 120); }
    clearTimeout(settling);
    settling = setTimeout(function () { if (!root.hasAttribute('data-dnui-vt') && !loading) save(); }, 250);
  }, { passive: true });

  // Pages are fetched as the pointer settles on their links.
  var saving = navigator.connection && navigator.connection.saveData, timer = null;
  function warm(e) {
    if (saving) return;
    var url = target(e.target.closest ? e.target.closest('a[href]') : null);
    clearTimeout(timer);
    if (url) timer = setTimeout(function () { get(url.href).catch(function () {}); }, e.type === 'touchstart' ? 0 : 80);
  }
  document.addEventListener('pointerover', warm, { passive: true });
  document.addEventListener('touchstart', warm, { passive: true });
  document.addEventListener('focusin', warm);
  markCurrent();
  lost.begin();
})();