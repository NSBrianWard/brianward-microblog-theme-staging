(function () {
  if (window.__dnuiReplies) return;
  window.__dnuiReplies = true;
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  // Come back to from signing in: the address says who, for the form.
  function signedIn() { return /^#(.*&)?microblog_reply=/.test(location.hash); }

  // What Micro.blog's script writes, without it going in the page. Run in
  // one go, so nothing else on the page writes meanwhile.
  function written(code) {
    var out = '', had = Object.prototype.hasOwnProperty.call(document, 'write'), write = document.write, writeln = document.writeln, s = el('script');
    document.write = function () { out += Array.prototype.join.call(arguments, ''); };
    document.writeln = function () { out += Array.prototype.join.call(arguments, '') + '\n'; };
    try {
      s.textContent = code;
      document.head.appendChild(s);
      s.remove();
    } finally {
      if (had) { document.write = write; document.writeln = writeln; } else { delete document.write; delete document.writeln; }
    }
    var t = document.createElement('template');
    t.innerHTML = out;
    return t.content;
  }
  var kept = {};
  function read(address) {
    var was = kept[address];
    if (was && Date.now() - was.at < 60000 && !signedIn()) return Promise.resolve(was.code);
    return fetch('https://micro.blog/conversation.js?url=' + encodeURIComponent(address)).then(function (r) {
      // (A post it doesn't know: no such page.)
      if (r.status === 404 || r.status === 410) return '';
      if (!r.ok) throw r.status;
      return r.text();
    }).then(function (code) {
      code = /document\.write/.test(code) ? code : '';
      kept[address] = { at: Date.now(), code: code };
      return code;
    });
  }

  // Their words, as written: the markup of writing, and nothing that acts.
  function tidy(box) {
    each(box.querySelectorAll('script,style,iframe,object,embed,form,input,button,link,meta,base'), function (n) { n.remove(); });
    each(box.querySelectorAll('*'), function (n) {
      each(Array.prototype.slice.call(n.attributes), function (a) {
        if (/^(on|style$|id$|class$|srcdoc$)/i.test(a.name) || (/^(href|src|action)$/i.test(a.name) && !/^(https?:|mailto:|\/)/i.test(a.value.trim()))) n.removeAttribute(a.name);
      });
      if (n.tagName === 'A') n.rel = 'nofollow ugc noopener';
      if (n.tagName === 'IMG') n.loading = 'lazy';
    });
    // ("@you " taken off the front leaves its space.)
    var first = box.querySelector('p');
    if (first && first.firstChild && first.firstChild.nodeType === 3) first.firstChild.textContent = first.firstChild.textContent.replace(/^\s+/, '');
    return box;
  }
  // Where a reply was written, and whose page that is.
  function origin(href) {
    var u; try { u = new URL(href); } catch (_) { return {}; }
    var host = u.hostname.replace(/^www\./, ''), p = u.pathname.split('/').filter(Boolean);
    if (host === 'micro.blog' && p[0]) return { user: p[0], page: 'https://micro.blog/' + p[0], place: p[0].indexOf('@') > 0 ? 'Mastodon' : 'Micro.blog' };
    if (host === 'bsky.app' && p[0] === 'profile' && p[1]) return { page: 'https://bsky.app/profile/' + p[1], place: 'Bluesky' };
    if (/^threads\.(net|com)$/.test(host)) return { page: u.origin + '/' + (p[0] || ''), place: 'Threads' };
    return { page: u.origin + '/', place: host };
  }
  // The blog's own: its author's address on Micro.blog, in the head.
  function own() {
    var me = document.querySelector('link[rel~=me][href*="//micro.blog/"]');
    return me ? me.href.replace(/^.*\/\/micro\.blog\//, '').replace(/\/.*$/, '').toLowerCase() : '';
  }
  function item(post) {
    var li = el('li', 'h-cite u-comment'), pic = post.querySelector('.microblog_avatar'), name = post.querySelector('.microblog_fullname'), words = post.querySelector('.microblog_text'), at = post.querySelector('.microblog_time a');
    var from = origin(at ? at.href : ''), face = el('img', 'dnui-replies-avatar u-photo'), main = el('div', 'dnui-replies-main'), head = el('p', 'dnui-replies-head');
    face.alt = ''; face.loading = 'lazy'; face.width = face.height = 40;
    face.addEventListener('error', function () { face.style.visibility = 'hidden'; }, { once: true });
    if (pic && /^https:/.test(pic.getAttribute('src') || '')) face.src = pic.getAttribute('src'); else face.style.visibility = 'hidden';
    var who = head.appendChild(el(from.page ? 'a' : 'span', 'dnui-replies-name p-author', name ? name.textContent.trim() : ''));
    if (from.page) { who.href = from.page; who.rel = 'nofollow ugc noopener'; }
    if (from.user && from.user.toLowerCase() === own()) head.appendChild(el('span', 'dnui-replies-own', 'Author'));
    if (at) {
      // (Only the time: one of today's.)
      var said = at.textContent.trim(), day = new Date(said.replace(' ', 'T')), when = head.appendChild(el('a', 'dnui-replies-when u-url'));
      when.href = at.href; when.rel = 'nofollow ugc noopener';
      var time = when.appendChild(el('time', 'dt-published', /^\d{1,2}:\d\d$/.test(said) ? 'Today' : isNaN(day) ? said : day.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })));
      if (!isNaN(day)) time.setAttribute('datetime', said.replace(' ', 'T'));
      if (from.place) when.appendChild(document.createTextNode(' · ' + from.place));
    }
    main.appendChild(head);
    var text = main.appendChild(el('div', 'dnui-replies-text e-content'));
    if (words) { tidy(words); while (words.firstChild) text.appendChild(words.firstChild); }
    li.appendChild(face); li.appendChild(main);
    return li;
  }

  var MARKS = {
    'micro.blog': '<path d="M12 3c5.2 0 9 3.4 9 7.9s-3.800 7.900-9 7.900c-1 0-2-.1-2.900-.4-.9.800-2.300 1.500-4.100 1.600.7-.9 1-1.900 1-2.900C4.200 15.600 3 13.400 3 10.900 3 6.400 6.800 3 12 3Zm0 3.700-1.200 2.700-2.900.3 2.200 2-.6 2.900 2.500-1.500 2.500 1.500-.6-2.900 2.200-2-2.900-.3L12 6.700Z"/>',
    'mastodon': '<path d="M21 8.600c0-3.900-2.500-5-2.500-5C17.200 3 15 2.700 12.100 2.700h-.1C9.100 2.700 6.900 3 5.600 3.600c0 0-2.500 1.100-2.500 5 0 .9 0 2 .0 3.100.1 3.700.7 7.400 4.100 8.300 1.600.4 3 .5 4.100.4 2-.1 3.100-.7 3.100-.7l-.1-1.500s-1.400.5-3 .4c-1.600-.1-3.300-.2-3.500-2.100a4 4 0 0 1 0-.6s1.600.4 3.500.5c1.200.1 2.300-.1 3.500-.2 2.200-.3 4.100-1.600 4.400-2.900.4-2 .3-4.700.3-4.700ZM18 13.500h-1.900V9c0-1-.4-1.400-1.200-1.400-.9 0-1.300.6-1.300 1.700v2.400h-1.800V9.300c0-1.100-.5-1.700-1.300-1.700S9.300 8 9.300 9v4.500H7.400V8.900c0-1 .2-1.700.7-2.200.5-.6 1.200-.9 2.100-.9 1 0 1.700.4 2.200 1.100l.5.800.5-.8c.5-.7 1.200-1.100 2.200-1.100.8 0 1.500.3 2 .9.500.5.7 1.300.7 2.200v4.600Z"/>',
    'bluesky': '<path d="M6.300 4.200C8.600 5.900 11 9.400 12 11.200c1-1.800 3.400-5.300 5.700-7 1.600-1.200 4.300-2.200 4.300.8 0 .6-.3 5-.6 5.800-.7 2.500-3.300 3.200-5.600 2.800 4 .7 5 3 2.800 5.200-4.200 4.300-6-1.100-6.500-2.400l-.1-.4-.1.400c-.5 1.300-2.300 6.700-6.500 2.400-2.200-2.200-1.200-4.500 2.800-5.200-2.300.4-4.900-.3-5.600-2.800C2.300 10 2 5.600 2 5c0-3 2.700-2 4.300-.8Z"/>'
  };
  // Their form: the ways to sign in or, signed in, somewhere to write.
  function join(form, any) {
    var write = form.querySelector('textarea'), post = form.querySelector('[type=submit],button'), ask = form.querySelector('.microblog_reply_signin'), ways = ask ? ask.querySelectorAll('a[href]') : [];
    if (write && !write.disabled) {
      form.classList.add('dnui-replies-join');
      if (ask && !ask.children.length) ask.textContent = ask.textContent.trim().replace(/:$/, '');
      write.className = 'dnui-replies-write'; write.removeAttribute('cols'); write.rows = 4; write.required = true;
      write.placeholder = 'Write a reply…'; write.setAttribute('aria-label', 'Your reply');
      if (post) {
        post.className = 'dnui-replies-post';
        var ready = function () { post.disabled = !write.value.trim(); };
        write.addEventListener('input', ready); ready();
        // (Once. The browser keeps the button's say until it has gone.)
        form.addEventListener('submit', function () { setTimeout(function () { post.disabled = true; }, 0); });
        window.addEventListener('pageshow', function (e) { if (e.persisted) ready(); });
      }
      return form;
    }
    if (!ways.length) return form;
    var box = el('div', 'dnui-replies-join'), words = box.appendChild(el('p', 'dnui-replies-ask', any ? 'Join the conversation' : 'Be the first to reply')), row = box.appendChild(el('div', 'dnui-replies-ways'));
    words.appendChild(el('small', '', 'Sign in with an account you already have.'));
    each(ways, function (a) {
      var b = row.appendChild(el('a', '', a.textContent.trim())), mark = MARKS[a.textContent.trim().toLowerCase()];
      b.href = a.href; b.rel = 'nofollow'; b.setAttribute('aria-label', 'Reply with ' + a.textContent.trim());
      if (mark) b.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + mark + '</svg>');
    });
    return box;
  }

  function title(n) {
    var h = el('h2', 'dnui-replies-title', 'Replies');
    if (n) h.appendChild(el('span', 'dnui-replies-count', String(n)));
    return h;
  }
  function show(s, code) {
    s.classList.remove('dnui-replies-wait');
    s.textContent = '';
    if (!code) { s.hidden = true; return; }
    var back = signedIn(), came = written(code), list = el('ol', 'dnui-replies-list'), seen = {}, n = 0;
    each(came.querySelectorAll('.microblog_post'), function (p) {
      // (One that reached Micro.blog twice is here twice.)
      var at = p.querySelector('.microblog_time a'), key = at ? at.getAttribute('href') : '';
      if (key && seen[key]) return;
      seen[key] = true;
      list.appendChild(item(p)); n++;
    });
    var form = came.querySelector('form');
    if (!n && !form) { s.hidden = true; return; }
    s.appendChild(title(n));
    if (n) s.appendChild(list);
    if (form) s.appendChild(join(document.adoptNode(form), n));
    each(s.children, function (c) { if (!c.classList.contains('dnui-replies-title')) c.classList.add('dnui-replies-in'); });
    if (back && form) {
      var write = s.querySelector('textarea');
      s.lastElementChild.scrollIntoView({ block: 'center', behavior: 'instant' });
      if (write) write.focus({ preventScroll: true });
    }
  }
  function load(s) {
    if (s.dnuiAsked) return;
    s.dnuiAsked = true;
    read(s.getAttribute('data-dnui-replies')).then(function (code) { show(s, code); }, function () {
      s.textContent = '';
      s.appendChild(title());
      var p = s.appendChild(el('p', 'dnui-replies-join')), words = p.appendChild(el('span', 'dnui-replies-ask', 'Replies aren’t loading right now.')), again = p.appendChild(el('button', 'dnui-replies-again', 'Try again'));
      again.type = 'button';
      again.addEventListener('click', function () { s.dnuiAsked = false; words.textContent = 'Loading…'; load(s); });
    });
  }
  // As the end of the post comes near (or at once, back from signing in).
  var near = window.IntersectionObserver ? new IntersectionObserver(function (list) {
    list.forEach(function (e) {
      var s = e.target;
      clearTimeout(s.dnuiStay);
      if (!e.isIntersecting) return;
      function now() { near.unobserve(s); if (s.isConnected) load(s); }
      // (In Time Machine, posts go by: once the visitor stays on one.)
      if (document.documentElement.classList.contains('dnui-tm-on') || document.documentElement.hasAttribute('data-dnui-vt')) s.dnuiStay = setTimeout(now, 900); else now();
    });
  }, { rootMargin: '0px 0px 500px 0px' }) : null;
  function start(root) {
    each((root && root.querySelectorAll ? root : document).querySelectorAll('[data-dnui-replies]'), function (s) {
      if (s.dnuiReplies || !/^https?:/.test(s.getAttribute('data-dnui-replies'))) return;
      s.dnuiReplies = true;
      s.classList.add('dnui-replies-wait');
      s.appendChild(title());
      if (signedIn() || !near) load(s); else near.observe(s);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { start(); }); else start();
  document.addEventListener('dnui:viewswap', function (e) { start(e.target); });
  document.addEventListener('dnui:viewadded', function (e) { start(e.target); });
})();