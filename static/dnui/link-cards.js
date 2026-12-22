(function () {
  if (window.__dnuiLinkCards) return;
  window.__dnuiLinkCards = true;
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function bare(t) { return t.replace(/[….]+$/, '').replace(/^https?:\/\//, '').replace(/^www\./, '').trim(); }
  // Which service an address is, and what to ask it for.
  function kind(href) {
    var u; try { u = new URL(href); } catch (e) { return null; }
    var host = u.hostname.replace(/^www\./, ''), p = u.pathname.split('/').filter(Boolean);
    if (host === 'bsky.app' && p[0] === 'profile' && p[2] === 'post' && p[3]) return { service: 'Bluesky', actor: p[1], rkey: p[3] };
    if (/^threads\.(net|com)$/.test(host) && /^@/.test(p[0] || '')) return { service: 'Threads', user: p[0] };
    if (host === 'github.com' && p[0] && !/^(features|about|pricing|topics|collections|marketplace|sponsors|orgs|settings|login|explore)$/.test(p[0])) {
      if (p[1] && /^(issues|pull)$/.test(p[2]) && /^\d+$/.test(p[3] || '')) return { service: 'GitHub', api: 'repos/' + p[0] + '/' + p[1] + '/issues/' + p[3], what: 'issue' };
      if (p[1] && p.length === 2) return { service: 'GitHub', api: 'repos/' + p[0] + '/' + p[1], what: 'repo' };
      if (p.length === 1) return { service: 'GitHub', api: 'users/' + p[0], what: 'user' };
      return null;
    }
    // Mastodon (and other servers with its API): /@user/123 or /users/user/statuses/123.
    var id = /^@[^/]+$/.test(p[0] || '') && /^\d+$/.test(p[1] || '') ? p[1] : (p[0] === 'users' && p[2] === 'statuses' && /^\d+$/.test(p[3] || '') ? p[3] : null);
    if (id) return { service: 'Mastodon', host: u.host, id: id, user: p[0] === 'users' ? '@' + p[1] : p[0] };
    return null;
  }
  // Answers kept a few hours, so a page doesn't ask again on every visit.
  function get(url) {
    var key = 'dnui-card:' + url;
    try { var kept = JSON.parse(localStorage.getItem(key) || 'null'); if (kept && Date.now() - kept.t < 6 * 36e5) return Promise.resolve(kept.d); } catch (e) {}
    return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (d) {
      try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {}
      return d;
    });
  }
  // Writing as plain text: paragraphs and line breaks kept, no markup.
  function text(html) {
    var doc = new DOMParser().parseFromString('<div>' + html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p>/gi, '\n\n') + '</div>', 'text/html');
    return doc.body.textContent.trim();
  }
  function when(s) { var d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); }
  function card(href, k) {
    var a = el('a', 'dnui-card dnui-card-' + k.service.toLowerCase()); a.href = href;
    var head = el('div', 'dnui-card-head'), who = el('div', 'dnui-card-who');
    a._avatar = el('img', 'dnui-card-avatar'); a._avatar.alt = ''; a._avatar.hidden = true;
    a._name = el('span', 'dnui-card-name', k.user || bare(href)); a._handle = el('span', 'dnui-card-handle');
    who.appendChild(a._name); who.appendChild(a._handle);
    head.appendChild(a._avatar); head.appendChild(who); head.appendChild(el('span', 'dnui-card-service', k.service));
    a._text = el('div', 'dnui-card-text'); a._media = el('div', 'dnui-card-media'); a._foot = el('div', 'dnui-card-foot');
    a.appendChild(head); a.appendChild(a._text); a.appendChild(a._media); a.appendChild(a._foot);
    return a;
  }
  function fill(a, o) {
    if (o.avatar) { a._avatar.src = o.avatar; a._avatar.hidden = false; }
    if (o.name) a._name.textContent = o.name;
    a._handle.textContent = o.handle || '';
    a._text.textContent = o.text || '';
    (o.media || []).slice(0, 4).forEach(function (m) { var i = el('img'); i.src = m.src; i.alt = m.alt || ''; i.loading = 'lazy'; a._media.appendChild(i); });
    a._foot.textContent = o.foot || '';
  }
  var load = {
    Mastodon: function (k) {
      return get('https://' + k.host + '/api/v1/statuses/' + k.id).then(function (s) {
        s = s.reblog || s;
        return { avatar: s.account.avatar_static || s.account.avatar, name: s.account.display_name || s.account.username,
          handle: '@' + s.account.acct + (s.account.acct.indexOf('@') < 0 ? '@' + k.host : ''), text: (s.spoiler_text ? s.spoiler_text + '\n\n' : '') + text(s.content),
          media: (s.media_attachments || []).filter(function (m) { return m.preview_url; }).map(function (m) { return { src: m.preview_url, alt: m.description }; }),
          foot: when(s.created_at) };
      });
    },
    Bluesky: function (k) {
      var api = 'https://public.api.bsky.app/xrpc/';
      var did = /^did:/.test(k.actor) ? Promise.resolve(k.actor)
        : get(api + 'com.atproto.identity.resolveHandle?handle=' + encodeURIComponent(k.actor)).then(function (r) { return r.did; });
      return did.then(function (d) {
        return get(api + 'app.bsky.feed.getPosts?uris=' + encodeURIComponent('at://' + d + '/app.bsky.feed.post/' + k.rkey));
      }).then(function (r) {
        var p = r.posts && r.posts[0]; if (!p) throw 0;
        var e = p.embed || {}, images = e.images || (e.media && e.media.images) || [];
        return { avatar: p.author.avatar, name: p.author.displayName || p.author.handle, handle: '@' + p.author.handle,
          text: p.record && p.record.text, media: images.map(function (m) { return { src: m.thumb, alt: m.alt }; }), foot: when(p.record && p.record.createdAt) };
      });
    },
    GitHub: function (k) {
      return get('https://api.github.com/' + k.api).then(function (g) {
        if (k.what === 'repo') return { avatar: g.owner && g.owner.avatar_url, name: g.full_name, handle: g.language || '', text: g.description || '',
          foot: '★ ' + (g.stargazers_count || 0).toLocaleString() + (g.forks_count ? '  ·  ' + g.forks_count.toLocaleString() + ' forks' : '') };
        if (k.what === 'issue') return { avatar: g.user && g.user.avatar_url, name: g.title, handle: k.api.split('/').slice(1, 3).join('/') + ' #' + g.number,
          text: '', foot: (g.pull_request ? 'Pull request' : 'Issue') + ' · ' + (g.pull_request && g.pull_request.merged_at ? 'merged' : g.state) + ' · ' + when(g.created_at) };
        return { avatar: g.avatar_url, name: g.name || g.login, handle: '@' + g.login, text: g.bio || '',
          foot: (g.public_repos || 0) + ' repositories' + (g.followers ? '  ·  ' + g.followers.toLocaleString() + ' followers' : '') };
      });
    },
    Threads: function (k) { return Promise.resolve({ name: k.user, handle: 'threads.net', foot: 'View this post on Threads' }); }
  };
  // A link whose words are its own address (a pasted link) becomes a card
  // under its paragraph; a link in words stays a link. Until (or unless)
  // the service answers, the card names the address and still links to it.
  function start(root) {
    each((root || document).querySelectorAll('[data-dnui-link-cards] a[href]'), function (a) {
      if (a.closest('.dnui-card,.dnui-lite')) return;
      var k = kind(a.href), t = bare(a.textContent);
      if (!k || t.length < 6 || bare(a.href).indexOf(t) !== 0) return;
      var block = a.closest('p,li') || a, c = card(a.href, k);
      block.parentNode.insertBefore(c, block.nextSibling);
      var after = a.nextSibling;
      if (after && after.nodeType === 3) after.textContent = after.textContent.replace(/^\s+/, '');
      a.remove();
      if (block !== a && !block.textContent.trim() && !block.querySelector('img,video,iframe')) block.remove();
      if (window.fetch && window.Promise) load[k.service](k).then(function (o) { fill(c, o); }, function () {});
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { start(); }); else start();
  // At once when a page is swapped in, before it's pictured: the cards
  // (from what's kept of the services' answers) are there as it arrives,
  // not drawn in under the visitor after.
  document.addEventListener('dnui:viewswap', function (e) { start(e.target); });
  document.addEventListener('dnui:viewadded', function (e) { start(e.target); });
  document.addEventListener('dnui:viewshow', function () { start(); });
})();