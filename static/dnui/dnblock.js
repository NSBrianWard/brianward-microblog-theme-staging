(function () {
  if (window.__dnuiBlockFiles) return;
  window.__dnuiBlockFiles = true;
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  var shown = [], loads = {};
  var watcher = window.IntersectionObserver ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { watcher.unobserve(e.target); open(e.target); } });
  }, { rootMargin: '800px 0px' }) : null;

  // The zip: its central directory, each file stored or deflated.
  function u16(b, o) { return b[o] | b[o + 1] << 8; }
  function u32(b, o) { return (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0; }
  function inflate(data) {
    if (!window.DecompressionStream) return Promise.reject(new Error('This browser can’t unpack block files.'));
    var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function unzip(b) {
    var end = -1;
    for (var i = b.length - 22; i >= 0 && i >= b.length - 65557; i--) if (u32(b, i) === 0x06054b50) { end = i; break; }
    if (end < 0) return Promise.reject(new Error('It isn’t a block file.'));
    var files = {}, waits = [], at = u32(b, end + 16), names = new TextDecoder();
    for (var n = u16(b, end + 10); n > 0; n--) {
      if (u32(b, at) !== 0x02014b50) return Promise.reject(new Error('The block file is damaged.'));
      var method = u16(b, at + 10), size = u32(b, at + 20), length = u16(b, at + 28), local = u32(b, at + 42);
      var name = names.decode(b.subarray(at + 46, at + 46 + length));
      var start = local + 30 + u16(b, local + 26) + u16(b, local + 28), data = b.subarray(start, start + size);
      at += 46 + length + u16(b, at + 30) + u16(b, at + 32);
      if (method === 0) files[name] = data;
      else if (method === 8) waits.push(inflate(data).then(function (name, d) { files[name] = d; }.bind(null, name)));
      else return Promise.reject(new Error(name + ' is packed in a way this page can’t read.'));
    }
    return Promise.all(waits).then(function () { return files; });
  }
  function fetchBlock(url) {
    if (!loads[url]) {
      loads[url] = fetch(url).then(function (r) {
        if (!r.ok) throw new Error('The block file couldn’t be loaded (' + r.status + ').');
        return r.arrayBuffer();
      }).then(function (buffer) {
        var b = new Uint8Array(buffer);
        return b[0] === 0x50 && b[1] === 0x4b ? unzip(b) : { 'block.json': b };
      }).then(function (files) {
        var json = files['block.json'], block = json && JSON.parse(new TextDecoder().decode(json));
        if (!block || block.format !== 'dnblock') throw new Error('It isn’t a block file.');
        if ((block.version || 1) > 1) throw new Error('It was made by a newer version of the app.');
        return { block: block, files: files, urls: {}, modules: {} };
      });
      loads[url].catch(function () { delete loads[url]; });
    }
    return loads[url];
  }
  function fileURL(pkg, path, type) {
    if (!pkg.urls[path]) {
      if (!pkg.files[path]) return null;
      pkg.urls[path] = URL.createObjectURL(new Blob([pkg.files[path]], { type: type || 'application/octet-stream' }));
    }
    return pkg.urls[path];
  }
  function engineModule(pkg, id) {
    if (!pkg.modules[id]) {
      var url = /^[\w-]+$/.test(id || '') && fileURL(pkg, 'engines/' + id + '/object.js', 'text/javascript');
      pkg.modules[id] = url ? import(url) : Promise.reject(new Error('The block file has no “' + id + '” engine.'));
    }
    return pkg.modules[id];
  }

  function number(o, key, fallback) { var v = parseFloat(o.props && o.props[key]); return isNaN(v) ? fallback : v; }
  function format(o, v) {
    var d = parseInt(o.props && o.props.decimals, 10);
    if (d >= 0) return v.toFixed(Math.min(d, 10));
    return v === Math.round(v) ? String(v) : String(+v.toFixed(2));
  }

  function show(box, pkg) {
    var block = pkg.block, W = +block.width || 480, H = +block.height || 200;
    var stage = document.createElement('div');
    stage.className = 'dnui-block-stage';
    stage.style.width = W + 'px';
    stage.style.height = H + 'px';
    if (block.background) stage.style.background = block.background;
    stage.setAttribute('role', 'group');
    if (block.title) stage.setAttribute('aria-label', block.title);
    box.style.maxWidth = W + 'px';
    box.style.aspectRatio = W + ' / ' + H;
    box.textContent = '';
    box.appendChild(stage);
    function fit() {
      var s = Math.min(1, box.clientWidth / W);
      stage.style.transform = s < 0.999 ? 'scale(' + s + ')' : '';
    }
    var resize = window.ResizeObserver ? new ResizeObserver(fit) : null;
    if (resize) resize.observe(box); else window.addEventListener('resize', fit);
    fit();

    var objects = {}, engines = [], waits = [];
    function fire(sender, event, depth) {
      if (depth >= 8) return;
      (block.connections || []).forEach(function (c) {
        var target = objects[c.to];
        if (c.from !== sender.id || c.event !== event || !target) return;
        target.act(c.action, { value: sender.value(), fraction: sender.fraction(), sender: sender.id }, depth);
      });
    }
    // Something with a value: a label, slider or number field.
    function valued(o, el, read, write) {
      var start = number(o, 'value', o.kind === 'slider' ? 50 : 0), min = number(o, 'min', 0), max = number(o, 'max', 100), step = number(o, 'step', 1);
      var self = { id: o.id, el: el, value: read,
        fraction: function () { return o.kind === 'slider' && max > min ? Math.min(Math.max((read() - min) / (max - min), 0), 1) : undefined; },
        act: function (action, sent, depth) {
          var old = read(), v = old;
          if (action === 'takeValue') v = +sent.value || 0;
          else if (action === 'increment') v = old + (step || 1);
          else if (action === 'decrement') v = old - (step || 1);
          else if (action === 'reset') v = start;
          else return;
          if (o.kind === 'slider') v = Math.min(Math.max(v, min), max);
          write(v);
          if (read() !== old) fire(self, 'change', depth + 1);
        } };
      write(start);
      return self;
    }
    function engine(o) {
      var el = document.createElement('div'), id = o.props && o.props.engine, impl = null, queue = [], gone = false, self;
      el.className = 'dnui-block-engine';
      function run(action, sent) {
        var f = impl.actions && impl.actions[action];
        if (f) try { f(sent); } catch (e) { if (window.console) console.warn(e); }
      }
      self = { id: o.id, el: el,
        value: function () { return impl && impl.value ? +impl.value() || 0 : 0; },
        fraction: function () { return undefined; },
        // At once when it's ready, so it's still in the click (sound needs one).
        act: function (action, sent) { if (impl) run(action, sent); else queue.push([action, sent]); },
        dispose: function () { gone = true; if (impl && impl.dispose) try { impl.dispose(); } catch (e) {} } };
      waits.push(engineModule(pkg, id).then(function (m) {
        if (gone) return;
        var folder = 'engines/' + id + '/';
        function path(p) { return pkg.files[p] ? p : folder + p; }
        impl = (m.default || m.create)({ element: el, props: o.props || {}, folder: folder,
          bytes: function (p) { var d = pkg.files[path(p)]; return d ? Promise.resolve(d) : Promise.reject(new Error(p + ' isn’t in the block file.')); },
          url: function (p, type) { return fileURL(pkg, path(p), type); },
          emit: function (event) { fire(self, event, 0); } }) || {};
        el.setAttribute('data-ready', '');
        queue.splice(0).forEach(function (q) { run(q[0], q[1]); });
      }).catch(function (error) {
        el.textContent = String(error && error.message || error);
        el.classList.add('dnui-block-error');
      }));
      engines.push(self);
      return self;
    }
    function make(o) {
      var el, self, kind = o.kind;
      if (kind === 'label') {
        el = document.createElement('div');
        el.className = 'dnui-block-label';
        el.style.fontSize = number(o, 'size', 17) + 'px';
        if (o.props && o.props.align) el.style.justifyContent = { center: 'center', right: 'flex-end' }[o.props.align] || 'flex-start';
        var shownValue = null;
        el.textContent = (o.props && o.props.text) || '';
        self = valued(o, el, function () { return shownValue === null ? 0 : shownValue; }, function (v) {
          if (shownValue === null && !(o.props && o.props.value)) { shownValue = 0; return; }
          shownValue = v; el.textContent = ((o.props && o.props.before) || '') + format(o, v) + ((o.props && o.props.after) || '');
        });
        return self;
      }
      if (kind === 'slider' || kind === 'number') {
        el = document.createElement('input');
        el.type = kind === 'slider' ? 'range' : 'number';
        if (kind === 'slider') { el.min = number(o, 'min', 0); el.max = number(o, 'max', 100); }
        el.step = number(o, 'step', 1) || 'any';
        el.setAttribute('aria-label', o.name || kind);
        // How far a slider's filled with the accent (its track is drawn by the stylesheet).
        var paint = function () {
          if (kind !== 'slider') return;
          var lo = +el.min, hi = +el.max;
          el.style.setProperty('--dnui-fill', (hi > lo ? (el.value - lo) / (hi - lo) * 100 : 0).toFixed(2) + '%');
        };
        self = valued(o, el, function () { return parseFloat(el.value) || 0; }, function (v) { el.value = kind === 'slider' ? v : format(o, v); paint(); });
        el.addEventListener('input', function () { paint(); fire(self, 'change', 0); });
        return self;
      }
      if (kind === 'button') {
        el = document.createElement('button');
        el.type = 'button';
        el.textContent = (o.props && o.props.title) || 'Button';
        self = { id: o.id, el: el, value: function () { return 0; }, fraction: function () { return undefined; }, act: function () {} };
        el.addEventListener('click', function () { fire(self, 'click', 0); });
        return self;
      }
      if (kind === 'engine') return engine(o);
      return null;
    }
    (block.objects || []).forEach(function (o) {
      var object = make(o);
      if (!object) return;
      objects[o.id] = object;
      var s = object.el.style;
      s.left = (+o.x || 0) + 'px'; s.top = (+o.y || 0) + 'px';
      s.width = (+o.width || 0) + 'px'; s.height = (+o.height || 0) + 'px';
      stage.appendChild(object.el);
    });
    box.setAttribute('data-dnui-block-ready', '');
    var handle = { box: box, stage: stage, objects: objects, ready: Promise.all(waits), dispose: function () {
      engines.forEach(function (e) { e.dispose(); });
      if (resize) resize.disconnect(); else window.removeEventListener('resize', fit);
    } };
    shown.push(handle);
    return handle;
  }
  // DukeNukemUI's Block Builder draws its canvas with this: a block shown
  // from its contents exactly as a page shows it. `cache` keeps the files'
  // addresses and engines between showings of the same files.
  window.dnuiBlockFiles = {
    show: function (box, block, files, cache) {
      return show(box, { block: block, files: files, urls: cache.urls, modules: cache.modules });
    }
  };

  function open(box) {
    var url = new URL(box.__dnuiLink.getAttribute('href'), document.baseURI);
    url.hash = '';
    box.classList.add('dnui-block-loading');
    box.setAttribute('aria-busy', 'true');
    function arrived() {
      box.classList.remove('dnui-block-waiting', 'dnui-block-loading');
      box.removeAttribute('aria-busy');
    }
    fetchBlock(url.href).then(function (pkg) {
      if (!box.isConnected) return;
      // It's shown once its engines are in place; a slow one isn't waited for long.
      return Promise.race([show(box, pkg).ready, new Promise(function (done) { setTimeout(done, 4000); })]).then(function () {
        arrived();
        box.classList.add('dnui-block-arriving');
        setTimeout(function () { box.classList.remove('dnui-block-arriving'); }, 400);
      });
    }).catch(function (error) {
      arrived();
      var message = String(error && error.message || error);
      box.style.aspectRatio = ''; box.style.maxWidth = '';
      box.classList.add('dnui-block-failed');
      box.title = message;
      if (window.console) console.warn('Block file ' + url.href + ': ' + message);
    });
  }
  function isBlockFile(a) {
    try { return /\.dnblock$/i.test(new URL(a.getAttribute('href'), document.baseURI).pathname); } catch (e) { return false; }
  }
  // A block file's link alone in its paragraph becomes the block; a link
  // in words stays a link.
  function start(root) {
    each((root || document).querySelectorAll('[data-dnui-block-files] a[href]'), function (a) {
      var p = a.parentNode;
      if (a.__dnuiBlock || !isBlockFile(a) || !p || p.nodeName !== 'P' || p.parentNode.closest('.dnui-block')) return;
      if (p.textContent.trim() !== a.textContent.trim() || p.querySelectorAll('a').length !== 1) return;
      a.__dnuiBlock = true;
      var box = document.createElement('div'), size = /#(\d+)x(\d+)$/.exec(a.getAttribute('href'));
      box.className = 'dnui-block dnui-block-waiting';
      if (size) { box.style.maxWidth = size[1] + 'px'; box.style.aspectRatio = size[1] + ' / ' + size[2]; }
      box.__dnuiLink = a;
      p.parentNode.insertBefore(box, p);
      box.appendChild(p);
      if (watcher) watcher.observe(box); else open(box);
    });
    document.documentElement.setAttribute('data-dnui-blocks', '');
    // Blocks no longer on the page (swapped out) stop.
    shown = shown.filter(function (s) { if (s.box.isConnected) return true; s.dispose(); return false; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { start(); }); else start();
  document.addEventListener('dnui:viewswap', function (e) { start(e.target); });
  document.addEventListener('dnui:viewadded', function (e) { start(e.target); });
  document.addEventListener('dnui:viewshow', function () { start(); });
})();