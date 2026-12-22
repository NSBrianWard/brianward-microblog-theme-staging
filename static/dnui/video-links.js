(function () {
  if (window.__dnuiVideoLinks) return;
  window.__dnuiVideoLinks = true;
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  // A YouTube or Vimeo address: its player, and its poster if it has one.
  function video(href) {
    var u; try { u = new URL(href); } catch (e) { return null; }
    var host = u.hostname.replace(/^(www|m)\./, ''), path = u.pathname.split('/').filter(Boolean), id = null;
    if (host === 'youtu.be') id = path[0];
    else if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) id = path[0] === 'watch' ? u.searchParams.get('v') : (/^(embed|shorts|live|v)$/.test(path[0]) ? path[1] : null);
    if (id && /^[\w-]{6,}$/.test(id)) {
      var t = parseInt((u.searchParams.get('t') || u.searchParams.get('start') || '').replace(/s$/, ''), 10);
      return { embed: 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1' + (t > 0 ? '&start=' + t : ''),
               poster: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' };
    }
    if (/(^|\.)vimeo\.com$/.test(host)) {
      var n = path.filter(function (p) { return /^\d+$/.test(p); })[0];
      if (n) return { embed: 'https://player.vimeo.com/video/' + n + '?autoplay=1', vimeo: n };
    }
    return null;
  }
  function bare(text) { return text.replace(/[\u2026.]+$/, '').replace(/^https?:\/\//, '').replace(/^www\./, '').trim(); }
  // Vimeo's poster comes from its oEmbed.
  function vimeoPoster(box) {
    var m = /player\.vimeo\.com\/video\/(\d+)/.exec(box.getAttribute('data-dnui-embed') || '');
    if (!m || box.querySelector('img') || box.__dnuiPoster || !window.fetch) return;
    box.__dnuiPoster = 1;
    fetch('https://vimeo.com/api/oembed.json?width=1280&url=' + encodeURIComponent('https://vimeo.com/' + m[1]))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.thumbnail_url || box.querySelector('img,iframe')) return;
        var img = document.createElement('img');
        img.src = d.thumbnail_url; img.alt = '';
        box.insertBefore(img, box.firstChild);
      }).catch(function () {});
  }
  function box(v, title) {
    var b = document.createElement('div');
    b.className = 'dnui-video dnui-lite';
    b.setAttribute('data-dnui-embed', v.embed);
    b.setAttribute('data-dnui-title', title);
    if (v.poster) { var img = document.createElement('img'); img.src = v.poster; img.alt = ''; img.loading = 'lazy'; b.appendChild(img); }
    var play = document.createElement('button');
    play.type = 'button'; play.className = 'dnui-lite-play'; play.setAttribute('aria-label', 'Play video: ' + title);
    b.appendChild(play);
    return b;
  }
  // A link whose words are its own address (a pasted link) becomes a
  // player under its paragraph; a link in words stays a link.
  function start(root) {
    each((root || document).querySelectorAll('[data-dnui-video-links] a[href]'), function (a) {
      if (a.closest('.dnui-lite')) return;
      var v = video(a.href), text = bare(a.textContent);
      if (!v || text.length < 6 || bare(a.href).indexOf(text) !== 0) return;
      var title = a.getAttribute('title') || 'Video';
      var block = a.closest('p,li') || a, b = box(v, title);
      block.parentNode.insertBefore(b, block.nextSibling);
      var after = a.nextSibling;
      if (after && after.nodeType === 3) after.textContent = after.textContent.replace(/^\s+/, '');
      a.remove();
      if (block !== a && !block.textContent.trim() && !block.querySelector('img,video,iframe')) block.remove();
    });
    each((root || document).querySelectorAll('.dnui-lite[data-dnui-embed*="vimeo"]'), vimeoPoster);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { start(); }); else start();
  // (At once when a page is swapped in, so it arrives with its players.)
  document.addEventListener('dnui:viewswap', function (e) { start(e.target); });
  document.addEventListener('dnui:viewadded', function (e) { start(e.target); });
  document.addEventListener('dnui:viewshow', function () { start(); });
})();