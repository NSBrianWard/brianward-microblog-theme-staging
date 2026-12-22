(function () {
  var V = window.__dnuiVisitor;
  if (!V || V.ready) return;
  V.ready = true;
  var SEL = '[data-dnui-visitor]';
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function mark() {
    each(document.querySelectorAll(SEL), function (el) {
      var now = V.get(el.getAttribute('data-dnui-visitor'));
      if (el.tagName === 'SELECT') { el.value = now; return; }
      each(el.querySelectorAll('[data-dnui-visitor-value]'), function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-dnui-visitor-value') === now ? 'true' : 'false');
      });
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest(SEL + ' [data-dnui-visitor-value]');
    if (b) V.set(b.closest(SEL).getAttribute('data-dnui-visitor'), b.getAttribute('data-dnui-visitor-value'));
  });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.matches && el.matches('select' + SEL)) V.set(el.getAttribute('data-dnui-visitor'), el.value);
  });
  document.addEventListener('dnui:visitor', mark);
  document.addEventListener('dnui:viewshow', mark);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mark); else mark();
})();