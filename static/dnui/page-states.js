(function () {
  if (window.__dnuiPageStates) return;
  window.__dnuiPageStates = true;
  var root = document.documentElement, last = window.scrollY || 0, waiting = false;
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function bare(u) { return u.split('#')[0]; }
  // A link to a section of this page, and the section. Page 2 and after
  // of a list (/page/2/) count as the list's page, so its link still lights.
  function sectionOf(a) {
    var here = bare(location.href);
    if (!a.hash || (bare(a.href) !== here && bare(a.href) !== here.replace(/page\/\d+\/?$/, ''))) return null;
    var t = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    return t && t.getClientRects().length ? t : null;
  }
  function update() {
    waiting = false;
    var y = window.scrollY || 0;
    root.classList.toggle('dnui-scrolled', y > 8);
    if (y > last + 4 && y > 80) root.classList.add('dnui-scrolling-down');
    else if (y < last - 4 || y <= 80) root.classList.remove('dnui-scrolling-down');
    last = y;
    // Past the opening: the page's first part (a landing, a hero) is at
    // least half scrolled away, its bottom above the middle of the window.
    // (A wrapper that draws no box, such as a data view showing one row, is
    // looked into.)
    function firstShown(parent) {
      for (var el = parent.firstElementChild; el; el = el.nextElementSibling) {
        if (el.closest('[data-dnui-shared]') || /^(SCRIPT|STYLE|TEMPLATE)$/.test(el.tagName)) continue;
        if (el.getClientRects().length) return el;
        if (getComputedStyle(el).display === 'contents') { var inner = firstShown(el); if (inner) return inner; }
      }
      return null;
    }
    var opening = firstShown(document.querySelector('[data-dnui-main]') || document.body);
    root.classList.toggle('dnui-past-opening', !opening || opening.getBoundingClientRect().bottom <= window.innerHeight / 2);
    // The section in view: the last one whose top has passed a third of
    // the way down the window (or the last, at the bottom of the page).
    var links = document.querySelectorAll('nav a[href*="#"], [data-dnui-shared] a[href*="#"]');
    var line = window.innerHeight / 3, best = null, bestTop = -Infinity, lastSection = null;
    var atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 2;
    each(links, function (a) {
      var s = sectionOf(a);
      if (!s) return;
      var top = s.getBoundingClientRect().top;
      if (top <= line && top > bestTop) { best = s; bestTop = top; }
      if (!lastSection || top > lastSection.getBoundingClientRect().top) lastSection = s;
    });
    if (atEnd && lastSection && y > 0) best = lastSection;
    each(links, function (a) {
      var on = !!best && sectionOf(a) === best;
      a.classList.toggle('dnui-in-view', on);
      if (on) a.setAttribute('aria-current', 'location');
      else if (a.getAttribute('aria-current') === 'location') a.removeAttribute('aria-current');
    });
    // An element in a section, while that section is the one in view: the
    // last whose top has passed the line, while any of it is still in the
    // window (only one at a time: a project's own button). In the gap
    // before the next one's top reaches the line, still that one: never a
    // moment with none, as when a glide passes from one to the next and
    // a press there would land on what's behind.
    var states = document.querySelectorAll('[data-dnui-section-state]'), current = null, currentTop = -Infinity;
    function holder(el) { return el.parentElement && el.parentElement.closest('section, article, [id]'); }
    each(states, function (el) {
      var s = holder(el);
      if (!s || !s.getClientRects().length) return;
      var r = s.getBoundingClientRect();
      if (r.top <= line && r.bottom > 0 && r.top > currentTop) { current = s; currentTop = r.top; }
    });
    each(states, function (el) { el.classList.toggle('dnui-section-shown', !!current && holder(el) === current); });
  }
  // Once a frame; a page that isn't drawing has no frames, so a timer too.
  function later() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(function () { if (waiting) update(); });
    setTimeout(function () { if (waiting) update(); }, 100);
  }
  window.addEventListener('scroll', later, { passive: true });
  window.addEventListener('resize', later);
  document.addEventListener('dnui:viewshow', function () { last = window.scrollY || 0; later(); });
  // A page loaded in place, scrolled where it opens: now, not a frame
  // later (it's about to be pictured for its transition).
  document.addEventListener('dnui:viewplaced', function () { last = window.scrollY || 0; update(); });
  window.addEventListener('load', later);
  update();
})();