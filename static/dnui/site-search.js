(function () {
  if (window.__dnuiSiteSearch) return;
  window.__dnuiSiteSearch = true;
  var me = document.currentScript, base = me && me.src ? me.src : null;
  var SEL = '[data-dnui-site-search]', LIMIT = 50;
  var items = null, cats = [], years = [], archive = '', loading = null, dlg, input, list, status, chips, filters, active = -1, shown = [], before = null, followed = false, held = 0, pinned = null;
  // What's found, by kind: a post (no title, as on a microblog), an
  // article (a post with a title), a page, a category, a year of posts.
  var KINDS = [['post', 'Posts', 'Post'], ['article', 'Articles', 'Article'], ['page', 'Pages', 'Page'], ['category', 'Categories', 'Category'], ['year', 'Years', 'Year']];
  // A section of a page is a kind of its own, named by the page: the
  // sections of Projects are projects (before pages, in the page's order).
  function grouped(o) {
    if (!o.group) return o;
    var k = 'in-' + fold(o.group).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!named(k)) {
      var one = /[^s]s$/i.test(o.group) ? o.group.slice(0, -1) : o.group;
      KINDS.splice(KINDS.length - 3, 0, [k, o.group, one]);
    }
    o.kind = k; o.n = o.n || 0;
    return o;
  }
  function isGroup(k) { return k.slice(0, 3) === 'in-'; }
  var filter = 'all', EACH = 5;
  function named(k, one) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i][0] === k) return KINDS[i][one ? 2 : 1]; return ''; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  // Lower case without accents, the same length as what it folds.
  function fold(s) { return (s || '').toLowerCase().replace(/[^\u0000-\u007f]/g, function (c) { return c.normalize ? c.normalize('NFD')[0] : c; }); }
  // In a page, the index is beside the site's first page (a page in a
  // folder has this made relative to it on export).
  function indexURL(b) {
    var v = b && b.getAttribute('data-dnui-site-search');
    return new URL(v || (base ? 'search.json' : 'dnui/search.json'), v || !base ? location.href : base).href;
  }
  function json(u) { return fetch(u, { cache: 'no-cache', headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw r.status; return r.json(); }); }
  function load(b) {
    if (loading) return loading;
    var out = [], seen = {}, u = indexURL(b);
    function add(o, from) {
      try { o.url = new URL(o.url, from).href; } catch (e) { return; }
      // (A place on a page, `/projects/#oscars-party`, is its own result.)
      var key = o.url.replace(/[?#].*$/, '').replace(/\/index\.html$/, '/').replace(/\.html$/, '') + (o.url.match(/#.+$/) || [''])[0];
      if (!o.url || seen[key]) return;
      seen[key] = 1;
      o.text = o.text || ''; o.t = fold(o.title); o.x = fold(o.text); o.g = fold((o.tags || []).join(' '));
      out.push(o);
    }
    loading = json(u).then(function (d) {
      (d.pages || []).forEach(function (p, i) { add(grouped({ kind: 'page', title: p.title, url: p.url, text: p.text, group: p.group, n: i }), u); });
      return Promise.all((d.more || []).map(function (m) {
        var mu = new URL(m, u).href;
        return json(mu).then(function (f) { return [mu, f]; }, function () { return null; });
      }));
    }).then(function (feeds) {
      feeds.forEach(function (pair) {
        if (!pair) return;
        var mu = pair[0], f = pair[1];
        (f._dnui_categories || []).forEach(function (c) { var o = { kind: 'category', title: c.name, url: c.url, count: c.count }; add(o, mu); if (o.t) cats.push(o); });
        (f._dnui_years || []).forEach(function (y) { var o = { kind: 'year', title: String(y.name), url: y.url, count: y.count }; add(o, mu); if (o.t) years.push(o); });
        if (f._dnui_archive) archive = new URL(f._dnui_archive, mu).href;
        (f._dnui_pages || []).forEach(function (p, i) { add(grouped({ kind: 'page', title: p.title, url: p.url, text: p.text, group: p.group, n: i }), mu); });
        (f.items || []).forEach(function (i) {
          add({ kind: i.title ? 'article' : 'post', title: i.title || '', url: i.url || i.id, text: i.content_text || '', date: i.date_published, tags: i.tags, image: i.image }, mu);
        });
      });
      items = out;
      return out;
    }, function (e) { loading = null; throw e; });
    return loading;
  }
  function wordAt(s, w) {
    for (var i = s.indexOf(w); i >= 0; i = s.indexOf(w, i + 1)) if (i === 0 || /[^a-z0-9]/.test(s.charAt(i - 1))) return true;
    return false;
  }
  // Every word must be somewhere; a title counts most, then categories.
  function find(q) {
    var terms = fold(q).split(/\s+/).filter(Boolean), hits = [];
    if (!terms.length || !items) return { terms: terms, hits: hits };
    items.forEach(function (o) {
      var score = 0;
      for (var i = 0; i < terms.length; i++) {
        var w = terms[i], s = 0;
        if (o.t.indexOf(w) >= 0) s += wordAt(o.t, w) ? (o.t === w ? 14 : 8) : 5;
        if (o.g.indexOf(w) >= 0) s += wordAt(o.g, w) ? 5 : 3;
        if (o.x.indexOf(w) >= 0) s += wordAt(o.x, w) ? 2 : 1;
        if (!s) return;
        score += s;
      }
      if (o.kind === 'page' || o.kind === 'category' || o.kind === 'year' || isGroup(o.kind)) score += 3;
      hits.push([score, o]);
    });
    hits.sort(function (a, b) { return b[0] - a[0] || String(b[1].date || '').localeCompare(String(a[1].date || '')); });
    return { terms: terms, hits: hits.map(function (h) { return h[1]; }) };
  }
  // Text with the words found marked.
  function marked(parent, text, terms) {
    var f = fold(text), spans = [];
    terms.forEach(function (w) { for (var i = f.indexOf(w); i >= 0; i = f.indexOf(w, i + w.length)) spans.push([i, i + w.length]); });
    spans.sort(function (a, b) { return a[0] - b[0]; });
    var at = 0;
    spans.forEach(function (s) {
      if (s[1] <= at) return;
      var start = Math.max(s[0], at);
      if (start > at) parent.appendChild(document.createTextNode(text.slice(at, start)));
      parent.appendChild(el('mark', '', text.slice(start, s[1])));
      at = s[1];
    });
    if (at < text.length) parent.appendChild(document.createTextNode(text.slice(at)));
    return parent;
  }
  // Some words around the first one found.
  function around(o, terms) {
    var at = -1, text = o.text;
    for (var i = 0; i < terms.length && at < 0; i++) at = o.x.indexOf(terms[i]);
    var start = Math.max(0, at - 60);
    if (start > 0) { var sp = text.indexOf(' ', start); if (sp >= 0 && sp < at) start = sp + 1; }
    var end = Math.min(text.length, start + 220);
    return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }
  function when(s) { var d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); }
  function rowsOf() { return list.querySelectorAll('[role=option]'); }
  function select(i) {
    var rows = rowsOf();
    if (active >= 0 && rows[active]) rows[active].setAttribute('aria-selected', 'false');
    active = i;
    if (i >= 0 && rows[i]) {
      rows[i].setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', rows[i].id);
      rows[i].scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }
  // Everything of a kind, to look through with nothing typed: the newest
  // posts first, pages and categories by name.
  function all(k) {
    var of = items.filter(function (o) { return o.kind === k; });
    return k === 'post' || k === 'article'
      ? of.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); })
      : k === 'year' ? of.sort(function (a, b) { return b.title.localeCompare(a.title); })
      : isGroup(k) ? of.sort(function (a, b) { return a.n - b.n; })
      : of.sort(function (a, b) { return a.title.localeCompare(b.title); });
  }
  // A tile for a result without a picture, marked with what it is.
  var GLYPHS = {
    post: '<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5V16.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5Z"/>',
    article: '<path d="M7 3.5h7l4.5 4.5v11A1.5 1.5 0 0 1 17 20.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M13.5 3.5V8.5h5M8.5 12.5h7M8.5 16h5"/>',
    page: '<path d="M7 3.5h10A1.5 1.5 0 0 1 18.5 5v14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M8.5 8h7M8.5 11.5h7M8.5 15h4"/>',
    category: '<path d="M4 4.5h7.2l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-4.6 4.6a1.5 1.5 0 0 1-2.1 0L4.5 11.2V4.5Z"/><circle cx="8.3" cy="8.3" r="1.3"/>',
    year: '<path d="M5 5.5h14A1.5 1.5 0 0 1 20.5 7v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V7A1.5 1.5 0 0 1 5 5.5ZM3.5 10h17M8 3.5v4M16 3.5v4"/>',
    group: '<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4.2l2 2H19a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5Z"/>'
  };
  function glyph(kind) {
    var t = el('span', 'dnui-search-thumb dnui-search-glyph');
    t.setAttribute('aria-hidden', 'true');
    t.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'
      + (GLYPHS[kind] || (isGroup(kind) ? GLYPHS.group : GLYPHS.page)) + '</svg>';
    return t;
  }
  function row(o, terms, n) {
    var li = el('li'), a = el('a', 'dnui-search-hit dnui-search-' + o.kind), main = el('span', 'dnui-search-main');
    li.id = 'dnui-search-' + n; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false');
    a.href = o.url; a.tabIndex = -1;
    // Every row alike, on one grid: its picture, or a tile marked with
    // its kind, then a line for its kind and date, one for its title and
    // two for its words (three, without a title).
    if (o.image) {
      var img = el('img', 'dnui-search-thumb'); img.src = o.image; img.alt = ''; img.loading = 'lazy';
      // (A picture that doesn't load leaves the tile.)
      img.addEventListener('error', function () { if (img.parentNode) img.parentNode.replaceChild(glyph(o.kind), img); });
      a.appendChild(img);
    } else a.appendChild(glyph(o.kind));
    var about = o.kind === 'category' || o.kind === 'year' ? (o.count ? o.count + (o.count === 1 ? ' post' : ' posts') : '')
      : o.kind === 'page' || isGroup(o.kind) ? '' : [when(o.date)].concat(o.tags || []).filter(Boolean).join(' · ');
    var kind = [filter === 'all' ? '' : named(o.kind, true), about].filter(Boolean).join(' · ');
    main.appendChild(el('span', 'dnui-search-kind', kind || named(o.kind, true) || '\u00a0'));
    if (o.title) main.appendChild(marked(el('span', 'dnui-search-title'), o.title, terms));
    if (o.text) main.appendChild(marked(el('span', 'dnui-search-snippet' + (o.title ? '' : ' dnui-search-long')), terms.length ? around(o, terms) : o.text.slice(0, 220), terms));
    a.appendChild(main); li.appendChild(a);
    return li;
  }
  // The kinds to choose from, each with how many it has for what's typed.
  function choices(counts, total) {
    filters.textContent = '';
    var some = KINDS.filter(function (k) { return items && items.some(function (o) { return o.kind === k[0]; }); });
    filters.hidden = some.length < 2;
    [['all', 'All']].concat(some).forEach(function (k) {
      var b = el('button', 'dnui-search-filter', k[1]);
      b.type = 'button'; b.setAttribute('aria-pressed', filter === k[0] ? 'true' : 'false');
      var n = k[0] === 'all' ? total : counts[k[0]] || 0;
      b.appendChild(el('span', 'dnui-search-count', String(n)));
      if (!n && filter !== k[0]) b.disabled = true;
      b.addEventListener('click', function () { filter = k[0]; render(); input.focus({ preventScroll: true }); });
      filters.appendChild(b);
    });
  }
  function render() {
    var q = input.value, r = find(q);
    if (input.parentNode) input.parentNode.classList.toggle('dnui-search-typed', !!q);
    list.textContent = ''; chips.textContent = ''; active = -1; input.removeAttribute('aria-activedescendant');
    // (A new list starts at its top, however far down the last one was.)
    if (list.parentNode) list.parentNode.scrollTop = 0;
    shown = [];
    if (!items) { if (filters) filters.hidden = true; return; }
    var counts = {}, hits = r.terms.length ? r.hits : items;
    hits.forEach(function (o) { counts[o.kind] = (counts[o.kind] || 0) + 1; });
    if (filter !== 'all' && !counts[filter] && r.terms.length && r.hits.length) filter = 'all';
    choices(counts, r.terms.length ? r.hits.length : items.length);
    var n = 0;
    function add(parent, o) { shown.push(o); parent.appendChild(row(o, r.terms, n++)); }
    // A long list a pageful at a time: the next ones follow as the end
    // comes into sight, or from Show More (clicked, or chosen with Enter).
    function page(parent, rest) {
      rest.slice(0, LIMIT).forEach(function (o) { add(parent, o); });
      rest = rest.slice(LIMIT);
      if (!rest.length) return;
      var li = el('li'), b = el('a', 'dnui-search-hit dnui-search-more dnui-search-next', 'Show ' + Math.min(LIMIT, rest.length) + ' more'), io = null;
      li.id = 'dnui-search-' + n++; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false');
      b.href = '#'; b.tabIndex = -1;
      function next(e) {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        if (io) io.disconnect();
        if (!li.parentNode) return;
        var was = li.getAttribute('aria-selected') === 'true', at = Array.prototype.indexOf.call(rowsOf(), li);
        li.remove();
        page(parent, rest);
        // (Chosen from the keyboard: the first of the new ones is.)
        if (was && at >= 0) select(at);
        if (e) input.focus({ preventScroll: true });
      }
      b.addEventListener('click', next);
      li.appendChild(b); parent.appendChild(li);
      var scroller = list.closest('.dnui-search-body');
      if (window.IntersectionObserver && scroller) {
        io = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) next(); }, { root: scroller, rootMargin: '0px 0px 240px 0px' });
        io.observe(li);
      }
    }
    status.classList.remove('dnui-search-quiet');
    if (!r.terms.length) {
      input.setAttribute('aria-expanded', filter === 'all' ? 'false' : 'true');
      if (filter === 'all') {
        // Places to look through: the categories, then the years (and
        // everything, in the archive) on one line, whose years slide
        // sideways when they are too many for it.
        status.textContent = '';
        function section(title, of) {
          chips.appendChild(el('p', 'dnui-search-status', title));
          var line = chips.appendChild(el('p', 'dnui-search-chips'));
          of.forEach(function (c) { line.appendChild(el('a', '', c.title)).href = c.url; });
          return line;
        }
        if (cats.length) section('Categories', cats.slice().sort(function (a, b) { return a.title.localeCompare(b.title); }));
        if (years.length || archive) {
          var dated = section(years.length ? 'Years' : 'Everything', []), run = dated.appendChild(el('span', 'dnui-search-years'));
          dated.classList.add('dnui-search-dated');
          years.slice().sort(function (a, b) { return b.title.localeCompare(a.title); }).forEach(function (y) { run.appendChild(el('a', '', y.title)).href = y.url; });
          if (!years.length) run.remove();
          else if (window.ResizeObserver) new ResizeObserver(function () { run.classList.toggle('dnui-search-over', run.scrollWidth > run.clientWidth + 1); }).observe(dated);
          if (archive) {
            var a = dated.appendChild(el('a', 'dnui-search-archive'));
            a.href = archive;
            a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v4H4ZM5.5 9v9.5A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4"/></svg>';
            a.setAttribute('aria-label', 'Open the Archive');
            a.appendChild(el('span', 'dnui-search-wide', 'Open the'));
            a.appendChild(document.createTextNode('Archive'));
          }
        }
        return;
      }
      // (How many there are is on its button already.)
      status.textContent = '';
      page(list, all(filter));
      return;
    }
    var found = filter === 'all' ? r.hits : r.hits.filter(function (o) { return o.kind === filter; }), total = found.length;
    status.textContent = total ? (total === 1 ? '1 result' : total + ' results')
      : 'Nothing found for “' + q.trim() + '”' + (filter === 'all' ? '' : ' in ' + named(filter).toLowerCase());
    status.classList.toggle('dnui-search-quiet', total > 0);
    input.setAttribute('aria-expanded', total ? 'true' : 'false');
    if (filter !== 'all') { page(list, found); return; }
    // All of them: in a group for each kind, the best first, a few of each.
    var order = [], groups = {};
    found.forEach(function (o) { if (!groups[o.kind]) { groups[o.kind] = []; order.push(o.kind); } groups[o.kind].push(o); });
    order.forEach(function (k) {
      var g = el('li', 'dnui-search-group'), head = el('p', 'dnui-search-group-title', named(k)), inner = el('ul');
      g.setAttribute('role', 'group'); head.id = 'dnui-search-group-' + k; g.setAttribute('aria-labelledby', head.id);
      inner.setAttribute('role', 'presentation');
      g.appendChild(head); g.appendChild(inner); list.appendChild(g);
      if (order.length > 1) groups[k].slice(0, EACH).forEach(function (o) { add(inner, o); }); else page(inner, groups[k]);
      if (order.length > 1 && groups[k].length > EACH) {
        var more = el('li'), b = el('a', 'dnui-search-hit dnui-search-more', 'Show all ' + groups[k].length + ' ' + named(k).toLowerCase());
        more.id = 'dnui-search-' + n++; more.setAttribute('role', 'option'); more.setAttribute('aria-selected', 'false');
        b.href = '#'; b.tabIndex = -1;
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); filter = k; render(); input.focus({ preventScroll: true }); });
        more.appendChild(b); inner.appendChild(more);
      }
    });
  }
  function build() {
    dlg = el('dialog', 'dnui-search');
    // A result opens with the card swap, not in front of the list behind.
    dlg.setAttribute('data-dnui-swap', '');
    dlg.setAttribute('aria-label', 'Search');
    var field = el('div', 'dnui-search-field'), body = el('div', 'dnui-search-body');
    // The magnifier, until something's typed: then a way to clear it.
    var lead = el('span', 'dnui-search-lead'), clear = el('button', 'dnui-search-clear');
    lead.innerHTML = '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/></svg>';
    clear.type = 'button'; clear.setAttribute('aria-label', 'Clear search');
    clear.innerHTML = '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>';
    clear.addEventListener('click', function () { input.value = ''; render(); input.focus({ preventScroll: true }); });
    lead.appendChild(clear);
    field.appendChild(lead);
    input = el('input', 'dnui-search-input');
    input.type = 'search'; input.placeholder = 'Search'; input.autocomplete = 'off'; input.spellcheck = false;
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-label', 'Search'); input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', 'dnui-search-results'); input.setAttribute('aria-expanded', 'false');
    // Close (Esc too).
    var close = el('button', 'dnui-search-close'); close.type = 'button'; close.setAttribute('aria-label', 'Close search'); close.title = 'Close (Esc)';
    close.innerHTML = '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>';
    close.addEventListener('click', shut);
    field.appendChild(input); field.appendChild(close);
    filters = el('div', 'dnui-search-filters'); filters.setAttribute('role', 'group'); filters.setAttribute('aria-label', 'Show'); filters.hidden = true;
    status = el('p', 'dnui-search-status'); status.setAttribute('aria-live', 'polite');
    list = el('ul', 'dnui-search-results'); list.id = 'dnui-search-results'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Results');
    chips = el('div', 'dnui-search-browse');
    body.appendChild(status); body.appendChild(list); body.appendChild(chips);
    dlg.appendChild(field); dlg.appendChild(filters); dlg.appendChild(body);
    input.addEventListener('input', render);
    // Esc closes, even from a search field (which would only clear itself).
    dlg.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); shut(); } });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var n = rowsOf().length;
        if (n) select(e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n : active) - 1);
      } else if (e.key === 'Enter' && !e.isComposing) {
        var row = rowsOf()[active >= 0 ? active : 0];
        if (row) { e.preventDefault(); row.firstChild.click(); }
      }
    });
    // A result followed: the panel goes, then the page (in place or not).
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) { shut(); return; }
      if (e.target.closest && e.target.closest('a[href]:not(.dnui-search-more)')) { followed = true; shut(); }
    });
    // On a phone: scrolling the results puts the keyboard away (so they
    // have the screen), once the finger lifts. Put away as the drag began,
    // the panel grew under it and iOS dropped the scroll, so the results
    // seemed not to scroll until the keyboard had gone. The CSS keeps a
    // drag anywhere else in the panel from scrolling the page behind it
    // (touch-action), with no blocking touchmove listener: one made iOS
    // Safari hand the results' scroll a few pixels at a time.
    var dragged = false;
    body.addEventListener('touchstart', function () { dragged = false; }, { passive: true });
    body.addEventListener('touchmove', function () { dragged = true; }, { passive: true });
    body.addEventListener('touchend', function () { if (dragged && document.activeElement === input) input.blur(); dragged = false; }, { passive: true });
    body.addEventListener('scrollend', function () { settle(body); });
    if (window.ResizeObserver) {
      var sized = new ResizeObserver(function () { settle(body); });
      [body, list, chips].forEach(function (e) { sized.observe(e); });
    }
    dlg.addEventListener('close', closed);
    document.body.appendChild(dlg);
  }
  // Once, whichever way the panel went: by shut() or by the dialog itself.
  function closed() {
    if (!document.documentElement.classList.contains('dnui-search-open')) return;
    document.documentElement.classList.remove('dnui-search-open');
    if (window.visualViewport) visualViewport.removeEventListener('resize', fit);
    unpin();
    // Back to the button, unless a result took the visitor elsewhere.
    if (!followed && before && before.focus && document.contains(before)) before.focus({ preventScroll: true });
    followed = false;
  }
  // The panel fits what the keyboard leaves of the screen, so the last
  // results aren't under it with nothing to scroll.
  function fit() {
    if (dlg && window.visualViewport) dlg.style.setProperty('--dnui-search-room', Math.round(visualViewport.height) + 'px');
  }
  // Scrolled with the keyboard up, then given its room as it goes: iOS
  // leaves the list as far up as it was, even when all of it fits now, and
  // what's above can't be scrolled back to. So it's put back in range, and
  // once more when a fling that was still going has ended.
  function settle(body) {
    var most = Math.max(0, body.scrollHeight - body.clientHeight);
    if (body.scrollTop > most) body.scrollTop = most;
  }
  // The page is pinned where it is while the panel is open: fixed in
  // place, so there's nothing to scroll (iOS otherwise hands part of a
  // fling on the results to it, most of all as the keyboard goes). Its
  // colour is held too: a scroll-driven background has no scroll now.
  function pin() {
    var s = document.body.style;
    held = window.scrollY;
    pinned = [s.position, s.top, s.left, s.right, s.backgroundColor];
    var colour = getComputedStyle(document.body).backgroundColor;
    // Measured, not assumed: margins that met the body's stop meeting it.
    var mark = document.body.firstElementChild, was = mark ? mark.getBoundingClientRect().top : 0;
    s.position = 'fixed'; s.top = -held + 'px'; s.left = '0'; s.right = '0'; s.backgroundColor = colour;
    if (mark) s.top = (-held + was - mark.getBoundingClientRect().top) + 'px';
  }
  function unpin() {
    if (!pinned) return;
    var s = document.body.style;
    s.position = pinned[0]; s.top = pinned[1]; s.left = pinned[2]; s.right = pinned[3]; s.backgroundColor = pinned[4];
    pinned = null;
    var root = document.documentElement.style, behavior = root.scrollBehavior;
    root.scrollBehavior = 'auto';
    window.scrollTo({ top: held, left: 0, behavior: 'instant' });
    root.scrollBehavior = behavior;
  }
  function shut() { if (dlg && dlg.open) { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); closed(); } }
  function open(b) {
    if (!dlg || !dlg.isConnected) build();
    if (dlg.open) { input.focus(); return; }
    before = document.activeElement;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    document.documentElement.classList.add('dnui-search-open');
    pin();
    if (window.visualViewport) { visualViewport.addEventListener('resize', fit); fit(); }
    input.focus(); input.select();
    filter = 'all';
    render();
    if (!items) {
      status.textContent = 'Loading…';
      load(b).then(render, function () { status.textContent = 'Search isn’t available right now.'; });
    }
  }
  function editing(t) { return t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName)); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest(SEL);
    if (!b) return;
    e.preventDefault();
    open(b);
  });
  // For a page that wasn't found (LostPage): the index, and the panel with
  // words in it.
  window.__dnuiSearch = {
    load: function () { return load(document.querySelector(SEL)); },
    finds: function (words) { return find(words).hits.length; },
    open: function (words) { open(document.querySelector(SEL)); if (words && input) { input.value = words; if (items) render(); } }
  };
  // Read ahead, so results come at the first key.
  function warm(e) { var b = e.target.closest && e.target.closest(SEL); if (b && !items) load(b).catch(function () {}); }
  document.addEventListener('pointerover', warm);
  document.addEventListener('focusin', warm);
  document.addEventListener('keydown', function (e) {
    var b = document.querySelector(SEL);
    if (!b || (dlg && dlg.open)) return;
    if (((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) ||
        (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !editing(e.target))) {
      e.preventDefault();
      open(b);
    }
  });
})();