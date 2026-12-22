document.addEventListener('click', function (e) {
  var b = e.target.closest ? e.target.closest('.dnui-lite') : null;
  if (!b || b.querySelector('iframe')) return;
  var f = document.createElement('iframe');
  f.src = b.getAttribute('data-dnui-embed');
  f.title = b.getAttribute('data-dnui-title') || 'Video';
  f.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen';
  f.allowFullscreen = true;
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  // Back when a page group's view goes away (see PageGroupScript).
  b.__dnuiPoster = b.innerHTML;
  b.textContent = '';
  b.appendChild(f);
  f.focus();
});