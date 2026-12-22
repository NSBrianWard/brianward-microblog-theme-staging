(function () {
  if (window.__dnuiPostKinds) return;
  window.__dnuiPostKinds = true;
  // Each kind's name in an address (?show=articles&page=2), and in words.
  var NAMES = { article: 'articles', post: 'posts' }, state = null, asked = 0;
  // The site's search index, beside this script: which posts are which
  // kind, in the list's order, so only the pages holding the kind chosen
  // are read.
  var me = document.currentScript && document.currentScript.src, order = null;
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  // (For the stack of items too: the kind it steps through.)
  function store(v) { window.__dnuiPostKind = v || ''; }
  // An article has a title; a post doesn't.
  function kindOf(c) { return c.querySelector('.p-name, h1') ? 'article' : 'post'; }
  function path(u) { try { return new URL(u, location.href).pathname.replace(/(index)?\.html?$/, '').replace(/\/?$/, '/'); } catch (_) { return ''; } }
  function linkOf(c) { var a = c.querySelector('a.u-url[href]') || c.querySelector('a[href]'); return a ? path(a.getAttribute('href')) : ''; }
  function listOf(control) {
    var sel = control.getAttribute('data-dnui-kinds'), l = null;
    try { l = sel ? document.querySelector(sel) : null; } catch (_) {}
    return l || control.ownerDocument.querySelector('[data-dnui-main]') || document.body;
  }
  // The list's items (not one inside another).
  function itemsOf(list) {
    return Array.prototype.filter.call(list.querySelectorAll('.h-entry'), function (c) {
      var up = c.parentElement && c.parentElement.closest('.h-entry');
      return !(up && list.contains(up));
    });
  }
  // What the address asks for.
  function asks() {
    var q = new URLSearchParams(location.search), show = q.get('show'), kind = show === 'articles' ? 'article' : show === 'posts' ? 'post' : '';
    return { kind: kind, page: kind ? Math.max(1, parseInt(q.get('page'), 10) || 1) : 1 };
  }
  // (Read afresh, `no-cache`, here and in the other scripts that read the
  // site's own pages: a server that doesn't say how long a page lasts, as
  // Micro.blog, leaves browsers to show a copy from before the last update.)
  function json(url) {
    return fetch(url, { credentials: 'same-origin', cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  // Every post, in order: { path, kind }.
  function postOrder() {
    if (order) return order;
    if (!me) return order = Promise.resolve(null);
    var at = new URL('search.json', me).href;
    return order = json(at).then(function (index) {
      var out = [];
      function add(items, feed) {
        (items || []).forEach(function (o) {
          var kind = o.kind === 'article' || o.kind === 'post' ? o.kind : feed ? (o.title ? 'article' : 'post') : '';
          if (kind && o.url) out.push({ path: path(o.url), kind: kind });
        });
      }
      add(index.items, false);
      return Promise.all((index.more || []).map(function (u) {
        return json(new URL(u, at).href).then(function (feed) { add(feed.items, true); }, function () {});
      })).then(function () { return out.length ? out : null; });
    }).catch(function () { return null; });
  }
  // A page of the whole list read: its items, and the page after it (the
  // last several kept).
  var pages = {}, kept = [];
  function read(url) {
    if (pages[url]) return pages[url];
    var p = pages[url] = fetch(url, { credentials: 'same-origin', cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.text().then(function (text) {
        var doc = new DOMParser().parseFromString(text, 'text/html'), main = doc.querySelector('[data-dnui-main]') || doc.body;
        var next = main.querySelector('a[rel~="next"]');
        return { url: url, items: itemsOf(main), next: next ? new URL(next.getAttribute('href'), r.url || url).href : null };
      });
    });
    p.catch(function () { delete pages[url]; });
    kept.push(url);
    while (kept.length > 14) delete pages[kept.shift()];
    return p;
  }
  // The list's page n (as its pages' links name them: …/page/2/).
  function pageURL(s, n) { return n === 1 ? s.base : s.template.replace(/(\d+)(\/?)$/, n + '$2'); }
  // The address of a kind's page n, at the list's own address.
  function address(s, kind, n) { return s.base + (kind ? '?show=' + NAMES[kind] + (n > 1 ? '&page=' + n : '') : ''); }

  // A page of the kind: { items, total (0: not known), more, first, last
  // (the pages of the whole list its first and last items are on) }.
  // Looked up in the index, only the pages holding them read, together;
  // without one, page after page from the first.
  var ready = {}, readied = [];
  function gather(s, kind, n) {
    var key = s.base + ' ' + kind + ' ' + n;
    if (ready[key]) return ready[key];
    var entry = ready[key] = { value: null };
    entry.promise = postOrder().then(function (posts) {
      var first = s.items[0];
      if (!posts || !first || posts[0].path !== linkOf(first) || (!s.template && posts.length > s.items.length)) return null;
      var want = [];
      posts.forEach(function (o, i) { if (o.kind === kind) want.push({ path: o.path, page: Math.floor(i / s.size) + 1 }); });
      var total = Math.max(1, Math.ceil(want.length / s.size)), mine = want.slice((n - 1) * s.size, n * s.size), on = [];
      if (!mine.length) return { items: [], total: total, more: false, first: 1, last: 1 };
      mine.forEach(function (o) { if (on.indexOf(o.page) < 0) on.push(o.page); });
      return Promise.all(on.map(function (k) { return read(pageURL(s, k)); })).then(function (got) {
        var by = {};
        got.forEach(function (page) { page.items.forEach(function (c) { by[linkOf(c)] = c; }); });
        // (The index and the list don't agree, one newer than the other.)
        if (!mine.every(function (o) { return by[o.path]; })) return null;
        return { items: mine.map(function (o) { return by[o.path]; }), total: total, more: n < total, first: on[0], last: on[on.length - 1] };
      });
    }).then(function (found) { return found || inTurn(s, kind, n); }).then(function (found) { entry.value = found; return found; });
    entry.promise.catch(function () { delete ready[key]; });
    readied.push(key);
    while (readied.length > 8) delete ready[readied.shift()];
    return entry;
  }
  function inTurn(s, kind, n) {
    var skip = (n - 1) * s.size, out = [], seen = {}, at = 0, first = 1, last = 1, left = 60;
    function on(url) {
      return read(url).then(function (page) {
        at++;
        var more = false;
        page.items.forEach(function (c) {
          var p = linkOf(c);
          if (seen[p] || kindOf(c) !== kind) return;
          seen[p] = true;
          if (skip > 0) { skip--; return; }
          if (out.length >= s.size) { more = true; return; }
          if (!out.length) first = at;
          last = at;
          out.push(c);
        });
        if (more || !page.next || --left <= 0) return { items: out, total: 0, more: more, first: first, last: last };
        return on(page.next);
      });
    }
    return on(s.base);
  }

  // The links to the pages before and after, as the list's own.
  function pager(s, n, found) {
    if (s.nav) { s.nav.remove(); s.nav = null; }
    if (s.empty) { s.empty.remove(); s.empty = null; }
    if (!s.kind || !found) return;
    function put(el) { if (s.pager) s.pager.parentNode.insertBefore(el, s.pager); else s.host.parentNode.insertBefore(el, s.host.nextSibling); }
    if (!found.items.length) {
      s.empty = document.createElement('p');
      s.empty.className = 'dnui-kinds-empty';
      s.empty.textContent = found.waiting ? 'Loading…' : 'No ' + NAMES[s.kind] + ' here yet.';
      put(s.empty);
      if (n === 1 || found.waiting) return;
    }
    if (n === 1 && !found.more) return;
    var nav = s.nav = document.createElement('nav');
    nav.className = 'dnui-pagination dnui-kinds-pager';
    nav.setAttribute('aria-label', 'Pages');
    function link(way, to, label) {
      var a = document.createElement('a');
      a.className = 'dnui-pagination-' + way;
      a.href = address(s, s.kind, to);
      a.textContent = label;
      nav.appendChild(a);
    }
    if (n > 1) link('previous', found.items.length ? n - 1 : 1, s.newer);
    var at = document.createElement('span');
    at.className = 'dnui-pagination-status';
    at.textContent = 'Page ' + n + (found.total ? ' of ' + found.total : '');
    nav.appendChild(at);
    if (found.more) link('next', n + 1, s.older);
    put(nav);
  }
  // Where the stack of items reads on from, either way: the pages of the
  // whole list the first and last items shown are on.
  function ends(s, n, found) {
    if (s.prevLink) { s.prevLink.remove(); s.prevLink = null; }
    if (s.nextLink) s.nextLink.setAttribute('href', s.firstNext);
    if (!s.kind || !found || !found.items.length) return;
    if (s.nextLink && found.last > 1) s.nextLink.setAttribute('href', pageURL(s, found.last));
    if (n > 1) {
      var a = s.prevLink = document.createElement('a');
      a.rel = 'prev';
      a.hidden = true;
      a.href = pageURL(s, found.first);
      s.list.appendChild(a);
    }
  }
  // The list's items in its place: the page's own ones where they're
  // among them (as they are, their pictures already drawn), copies of the
  // others.
  function put(s, items) {
    var own = {}, added = [];
    s.items.forEach(function (c) { own[linkOf(c)] = c; });
    var now = items ? items.map(function (c) {
      var mine = own[linkOf(c)];
      if (mine) return mine;
      var el = document.importNode(c, true);
      // (Shown as they are: a reveal waiting on a scroll would leave them blank.)
      el.removeAttribute('data-dnui-reveal');
      each(el.querySelectorAll('[data-dnui-reveal]'), function (x) { x.removeAttribute('data-dnui-reveal'); });
      added.push(el);
      return el;
    }) : s.items;
    (s.showing || s.items).forEach(function (c) { if (now.indexOf(c) < 0) c.remove(); });
    // (Those staying aren't taken out and put back: a player would stop.)
    var at = s.mark;
    now.forEach(function (c) {
      c.hidden = false;
      if (at.nextSibling !== c) s.host.insertBefore(c, at.nextSibling);
      at = c;
    });
    s.showing = now;
    added.forEach(function (el) { try { el.dispatchEvent(new CustomEvent('dnui:viewadded', { bubbles: true })); } catch (_) {} });
  }
  function show(s, kind, n) {
    var token = s.token = ++asked;
    s.kind = kind;
    s.page = n;
    store(kind);
    each(s.control.querySelectorAll('[data-dnui-kind]'), function (b) {
      b.setAttribute('aria-pressed', (b.getAttribute('data-dnui-kind') || '') === kind ? 'true' : 'false');
    });
    if (kind) s.list.setAttribute('data-dnui-showing', kind); else s.list.removeAttribute('data-dnui-showing');
    if (s.pager) s.pager.setAttribute('data-dnui-kinds-pager', '');
    s.list.removeAttribute('aria-busy');
    s.host.parentNode.style.minHeight = '';
    if (!kind) { put(s, null); pager(s, 1, null); ends(s, 1, null); return; }
    function land(found) {
      s.list.removeAttribute('aria-busy');
      s.host.parentNode.style.minHeight = '';
      put(s, found.items);
      pager(s, n, found);
      ends(s, n, found);
      // The page after, read while this one is.
      if (found.more) (window.requestIdleCallback || function (f) { setTimeout(f, 400); })(function () {
        if (state === s && s.token === token && !(navigator.connection && navigator.connection.saveData)) gather(s, kind, n + 1);
      });
    }
    var entry = gather(s, kind, n);
    if (entry.value) { land(entry.value); return; }
    // Until it's read: what this page has of the kind (the first page
    // starts with them), and room below.
    s.list.setAttribute('aria-busy', 'true');
    s.host.parentNode.style.minHeight = '100vh';
    put(s, n === 1 ? s.items.filter(function (c) { return kindOf(c) === kind; }) : []);
    pager(s, n, null);
    ends(s, n, null);
    setTimeout(function () {
      if (state !== s || s.token !== token || !s.list.hasAttribute('aria-busy')) return;
      pager(s, n, { items: [], waiting: true });
    }, 600);
    entry.promise.then(function (found) { if (state === s && s.token === token) land(found); }, function () {
      if (state === s && s.token === token) land({ items: s.showing, total: 0, more: false, first: 1, last: 1 });
    });
  }
  // The address changed under the list (a page link, Back): what it asks for.
  function follow() {
    var s = state, now = asks();
    if (!s || !s.control.isConnected || s.raw > 1 || (now.kind === s.kind && now.page === s.page)) return;
    show(s, now.kind, now.page);
  }
  function setAddress(href) {
    if (window.__dnuiListAt) { window.__dnuiListAt(href); return; }
    try { history.replaceState(history.state, '', href); } catch (_) {}
    document.dispatchEvent(new CustomEvent('dnui:address'));
  }
  // The list's own address: its section's, on a page with two (a landing
  // with the blog below it); without its page number.
  function baseOf(control) {
    var t = document.querySelector('template[data-dnui-places]'), found = '';
    if (t && t.content) each(t.content.querySelectorAll('a[href]'), function (a) {
      var u = new URL(a.getAttribute('href'), location.href), el = u.hash && document.getElementById(decodeURIComponent(u.hash.slice(1)));
      if (el && el.contains(control)) found = u.pathname;
    });
    return location.origin + (found || location.pathname.replace(/page\/\d+\/?$/, ''));
  }
  function start() {
    var control = document.querySelector('[data-dnui-kinds]');
    if (!control) { state = null; return; }
    if (state && state.control === control) { follow(); return; }
    // (The site has the choice: the stack of items shows it too.)
    try { sessionStorage.setItem('dnui-post-kinds-site', '1'); } catch (_) {}
    var list = listOf(control), items = itemsOf(list), first = items[0];
    var next = list.querySelector('a[rel~="next"]'), prev = list.querySelector('a[rel~="prev"]'), link = next || prev;
    var num = link && /(\d+)\/?$/.exec(new URL(link.href).pathname), raw = /\/page\/(\d+)\/?$/.exec(location.pathname);
    var host = first ? first.parentNode : list, mark = document.createComment('');
    host.insertBefore(mark, first || null);
    state = { control: control, list: list, host: host, mark: mark, items: items.filter(function (c) { return c.parentNode === host; }), size: Math.max(items.length, 1),
              base: baseOf(control), raw: raw ? +raw[1] : 1,
              nextLink: next, firstNext: next ? next.href : null, template: num ? link.href : null,
              newer: prev ? prev.textContent.trim() : next && /^next/i.test(next.textContent.trim()) ? 'Previous' : 'Newer', older: next ? next.textContent.trim() : 'Older',
              pager: link ? link.parentElement.closest('nav, .pagination, [class*="pagination"]') || link.parentElement : null, kind: '', page: 1 };
    // (Chosen in the stack of items, then come back here: the list follows.)
    var picked = window.__dnuiPostKindPicked, now = asks();
    window.__dnuiPostKindPicked = false;
    if (state.raw > 1) { if (!picked) store(''); return; }
    if (picked && (window.__dnuiPostKind || '') !== now.kind) {
      now = { kind: window.__dnuiPostKind || '', page: 1 };
      setAddress(address(state, now.kind, 1));
    }
    if (now.kind) show(state, now.kind, now.page); else store('');
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-dnui-kinds] [data-dnui-kind]');
    if (!b) return;
    start();
    var s = state, kind = b.getAttribute('data-dnui-kind') || '';
    if (!s || (kind === s.kind && s.raw === 1)) return;
    if (s.raw > 1) {
      // From a later page of them all: the first of the kind, at the
      // list's own address, as a link there goes.
      if (!kind) return;
      var a = document.createElement('a');
      a.href = address(s, kind, 1);
      a.hidden = true;
      s.control.parentNode.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    // The choice stays where it is in the window as the list changes
    // under it.
    var was = s.control.getBoundingClientRect().top;
    setAddress(address(s, kind, 1));
    follow();
    var moved = s.control.getBoundingClientRect().top - was;
    if (Math.abs(moved) > 1) scrollBy({ top: moved, left: 0, behavior: 'instant' });
  });
  document.addEventListener('dnui:viewswap', function () { state = null; start(); });
  document.addEventListener('dnui:address', follow);
  window.addEventListener('popstate', function () { if (!window.__dnuiListAt) follow(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();