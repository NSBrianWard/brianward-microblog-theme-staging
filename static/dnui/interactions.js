(function () {
  // In a page group, the target in the element's own view comes first.
  function targetOf(el) {
    var sel = el.getAttribute('data-dnui-target');
    if (!sel) return el;
    var view = el.closest ? el.closest('.dnui-view') : null;
    return (view && view.querySelector(sel)) || document.querySelector(sel);
  }
  function reduced() {
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  // Plays an attention effect from the start, even if it's playing.
  function play(el, effect) {
    if (reduced()) return;
    var name = 'dnui-play-' + effect;
    el.classList.remove(name);
    void el.offsetWidth;
    el.classList.add(name);
    el.addEventListener('animationend', function done() {
      el.classList.remove(name);
      el.removeEventListener('animationend', done);
    });
  }
  function setShown(target, shown) {
    target.hidden = !shown;
    Array.prototype.forEach.call(document.querySelectorAll('[aria-controls="' + target.id + '"][aria-expanded]'), function (b) {
      b.setAttribute('aria-expanded', shown ? 'true' : 'false');
    });
  }
  // Classes toggled on by an element marked data-dnui-dismiss (a menu):
  // they come off when the visitor taps elsewhere, follows a link in the
  // target (or a button there that goes on to something else: Search, say,
  // not a switch), or presses Esc.
  var opened = [];
  function dismiss(o, refocus) {
    o.target.classList.remove(o.cls);
    o.el.setAttribute('aria-expanded', 'false');
    if (refocus && o.el.focus) o.el.focus();
  }
  function stillOpen(o) { return o.target.classList.contains(o.cls); }
  // pointerdown, not click: iOS doesn't send a click for a tap on something
  // that isn't clickable.
  document.addEventListener('pointerdown', function (e) {
    opened = opened.filter(stillOpen).filter(function (o) {
      if (o.target.contains(e.target) || o.el.contains(e.target)) return true;
      dismiss(o); return false;
    });
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !opened.some(stillOpen)) return;
    opened.filter(stillOpen).forEach(function (o) { dismiss(o, true); });
    opened = [];
  });
  // (Before anything else hears the click: the settings' gear keeps its
  // click to itself.)
  window.addEventListener('click', function (e) {
    opened = opened.filter(stillOpen).filter(function (o) {
      if (!(o.target.contains(e.target) && e.target.closest('a[href], button:not([aria-pressed]):not([role="switch"])')) || o.el.contains(e.target)) return true;
      dismiss(o); return false;
    });
  }, true);
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-dnui-do]') : null;
    if (!el) return;
    var target = targetOf(el);
    if (!target) return;
    var action = el.getAttribute('data-dnui-do');
    // A link (or a button in a form) with an action does that instead.
    if (e.target.closest('a, button')) e.preventDefault();
    if (action === 'show') setShown(target, true);
    else if (action === 'hide') setShown(target, false);
    else if (action === 'toggle') setShown(target, target.hidden);
    else if (action === 'scroll') {
      target.hidden = false;
      target.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
    } else if (action === 'open-dialog' && target.showModal) { if (!target.open) target.showModal(); }
    else if (action === 'close-dialog') { var d = target.closest ? target.closest('dialog') : null; if (d && d.open) d.close(); }
    else if (action === 'toggle-class') {
      var cls = el.getAttribute('data-dnui-class') || 'is-active', on = target.classList.toggle(cls);
      if (el.hasAttribute('data-dnui-dismiss')) {
        el.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on) opened.push({ el: el, target: target, cls: cls });
      }
    }
    else if (action === 'page-class') document.body.classList.toggle(el.getAttribute('data-dnui-class') || 'is-active');
    else if (action === 'animate') play(target, el.getAttribute('data-dnui-effect') || 'pulse');
  });
  var attention = { pulse: 1, shake: 1, wobble: 1 };
  window.__dnuiReveals = true;
  // Entrances a page loaded in place brings wait from the moment they're in.
  document.documentElement.classList.add('dnui-reveals');
  // Entrances that come into view together follow one another, each
  // once its pictures have loaded and decoded, so a picture never comes in
  // half drawn (one that fails, or takes too long, doesn't hold it back).
  var queue = 0;
  // A fast swipe or fling shows what it passes at once: entrances are for
  // reading pace, and a page swept past mid-fade (or waiting on pictures
  // still on their way) reads as a page falling apart.
  var lastY = window.scrollY, lastT = 0, rushUntil = 0;
  window.addEventListener('scroll', function () {
    var t = Date.now(), y = window.scrollY;
    if (lastT && t > lastT && Math.abs(y - lastY) / (t - lastT) > 1.2) rushUntil = t + 300;
    lastY = y; lastT = t;
  }, { passive: true });
  function rushing() { return Date.now() < rushUntil; }
  function loaded(el) {
    // Where pictures hold their place and settle in by themselves (pages
    // that load in place), the element needn't wait for them.
    if (document.documentElement.classList.contains('dnui-pictures')) return Promise.resolve();
    var images = el.tagName === 'IMG' ? [el] : Array.prototype.slice.call(el.querySelectorAll('img'));
    images = images.slice(0, 8);
    if (!images.length) return Promise.resolve();
    return Promise.race([
      Promise.all(images.map(function (i) {
        var ready = i.complete ? Promise.resolve() : new Promise(function (done) { i.addEventListener('load', done); i.addEventListener('error', done); });
        return ready.then(function () { return i.decode && i.naturalWidth ? i.decode().catch(function () {}) : null; });
      })),
      new Promise(function (done) { setTimeout(done, 1200); })
    ]);
  }
  function enter(el) {
    // A page settling on a section it opened at shows what comes into view
    // at once: no blank moment while the page above it takes its room.
    if (window.__dnuiSettling || rushing()) {
      el.style.transition = 'none';
      el.classList.remove('dnui-waiting');
      el.classList.add('dnui-in');
      void el.offsetWidth;
      requestAnimationFrame(function () { el.style.transition = ''; });
      return;
    }
    var now = Date.now(), delay = Math.max(0, Math.min(queue - now, 600));
    queue = Math.max(queue, now) + 70;
    el.classList.add('dnui-entering');
    el.style.transitionDelay = delay ? delay + 'ms' : '';
    void el.offsetWidth; // the entrance's transition applies before it starts
    el.classList.remove('dnui-waiting');
    el.classList.add('dnui-in');
    setTimeout(function () { el.classList.remove('dnui-entering'); el.style.transitionDelay = ''; }, delay + 900);
  }
  var seen = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      var el = entry.target, effect = el.getAttribute('data-dnui-reveal');
      seen.unobserve(el);
      if (attention[effect]) { play(el, effect); return; }
      // (Landing on a section: in at once, never waiting on its pictures.)
      if (window.__dnuiSettling || rushing()) { enter(el); return; }
      loaded(el).then(function () { enter(el); });
    });
  }, { threshold: 0, rootMargin: '0px 0px -6% 0px' }) : null;
  // Each element once (a page group's router brings in more views).
  function watch(root) {
    var all = root.querySelectorAll('[data-dnui-reveal]');
    if (!seen) {
      Array.prototype.forEach.call(all, function (el) { el.classList.add('dnui-in'); });
      return;
    }
    Array.prototype.forEach.call(all, function (el) {
      if (el.__dnuiReady) return;
      el.__dnuiReady = true;
      // Already shown (a page brought back as it was).
      if (el.classList.contains('dnui-in')) return;
      if (!attention[el.getAttribute('data-dnui-reveal')]) el.classList.add('dnui-waiting');
      seen.observe(el);
    });
  }
  watch(document);
  document.addEventListener('dnui:viewadded', function (e) { watch(e.target); });
})();