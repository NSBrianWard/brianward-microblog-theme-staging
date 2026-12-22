(function () {
  var S = window.dnuiScene = window.dnuiScene || {};
  if (S.ready) return;
  S.ready = true;
  var editor = !!window.dnuiSceneEditor, all = [], loop = 0, born = Date.now();
  var pointer = { x: 0, y: 0, on: false }, scrub = 0.5;
  // How far into its own motion a still frame is (seconds at speed 1).
  var STILL = 6;
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function reduced() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function num(v, d) { v = parseFloat(v); return isNaN(v) ? d : v; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rgb(hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex.replace(/./g, '$&$&');
    var n = parseInt(hex, 16);
    return isNaN(n) ? [1, 1, 1] : [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }
  // The saved form: "particles; colors: #7aa2ff #ff7ad9 #fff; count: 1500".
  function parse(spec) {
    var parts = (spec || '').split(';'), o = { kind: parts[0].trim() };
    for (var i = 1; i < parts.length; i++) {
      var j = parts[i].indexOf(':');
      if (j > 0) o[parts[i].slice(0, j).trim()] = parts[i].slice(j + 1).trim();
    }
    o.colors = (o.colors || '').split(/\s+/).filter(Boolean).map(rgb);
    while (o.colors.length < 3) o.colors.push([1, 1, 1]);
    // Colors for a dark page, if it has its own.
    o.dark = (o['dark-colors'] || '').split(/\s+/).filter(Boolean).map(rgb);
    while (o.dark.length && o.dark.length < 3) o.dark.push(o.colors[o.dark.length]);
    o.speed = num(o.speed, 1); o.scroll = num(o.scroll, 1); o.pointer = num(o.pointer, 0.3);
    return o;
  }
  // A dark page: the site's dark mode, or the device's when it has none.
  var darkQuery = window.matchMedia && matchMedia('(prefers-color-scheme: dark)');
  function isDark() {
    var t = document.documentElement.getAttribute('data-theme');
    return t ? t === 'dark' : !!(darkQuery && darkQuery.matches);
  }
  // A repeatable random sequence, so a scene looks the same each time.
  function random(seed) {
    return function () {
      seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // How far through the scroll timeline: the scroll scene it's in (its
  // pinned stretch, or its pass), else its own pass through the window.
  function top(el) { var y = 0; while (el) { y += el.offsetTop; el = el.offsetParent; } return y; }
  function progress(el) {
    var scene = el.parentElement && el.parentElement.closest('[data-dnui-scene]');
    var contain = !!scene && !/^free/.test(scene.getAttribute('data-dnui-scene'));
    var box = scene || el, t = top(box), h = box.offsetHeight, vh = window.innerHeight, a, b;
    var y = window.scrollY || window.pageYOffset || 0;
    if (contain) { a = Math.min(t, t + h - vh); b = Math.max(t, t + h - vh); } else { a = t - vh; b = t + h; }
    return b > a ? clamp((y - a) / (b - a), 0, 1) : (y >= b ? 1 : 0);
  }

  // Matrices (4×4, column by column).
  function mul(a, b) {
    var o = new Array(16);
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
      var s = 0;
      for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      o[i * 4 + j] = s;
    }
    return o;
  }
  function chain() { var m = arguments[0]; for (var i = 1; i < arguments.length; i++) m = mul(m, arguments[i]); return m; }
  function perspective(fov, aspect) {
    var f = 1 / Math.tan(fov / 2), n = 0.1, z = 100;
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (z + n) / (n - z), -1, 0, 0, 2 * z * n / (n - z), 0];
  }
  function move(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; }
  function scale(s) { return [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]; }
  function turnX(r) { var c = Math.cos(r), s = Math.sin(r); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
  function turnY(r) { var c = Math.cos(r), s = Math.sin(r); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; }

  // GL helpers.
  var HEAD = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
  var NOISE = 'float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}' +
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);' +
    'return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}';
  function shader(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(gl, vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, HEAD + vs));
    gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, HEAD + fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, a = {}, i, info, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (i = 0; i < n; i++) { info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (i = 0; i < n; i++) { info = gl.getActiveAttrib(p, i); a[info.name] = gl.getAttribLocation(p, info.name); }
    return { p: p, u: u, a: a };
  }
  function buffer(gl, data, index) {
    var b = gl.createBuffer(), target = index ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
    gl.bindBuffer(target, b);
    gl.bufferData(target, index ? new Uint16Array(data) : new Float32Array(data), gl.STATIC_DRAW);
    return b;
  }
  // Uses a program with its attributes ([name, buffer, size]) and uniforms.
  function use(gl, prog, attribs, uniforms) {
    gl.useProgram(prog.p);
    for (var i = 0; i < 4; i++) gl.disableVertexAttribArray(i);
    attribs.forEach(function (a) {
      var loc = prog.a[a[0]];
      if (loc === undefined) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, a[1]);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, a[2], gl.FLOAT, false, 0, 0);
    });
    for (var name in uniforms) {
      var loc = prog.u[name], v = uniforms[name];
      if (!loc) continue;
      if (typeof v === 'number') gl.uniform1f(loc, v);
      else if (v.length === 16) gl.uniformMatrix4fv(loc, false, new Float32Array(v));
      else gl['uniform' + v.length + 'fv'](loc, new Float32Array(v));
    }
  }
  function colors(o) { var c = o.dark.length && isDark() ? o.dark : o.colors; return { C0: c[0], C1: c[1], C2: c[2] }; }
  function extend(a, b) { for (var k in b) a[k] = b[k]; return a; }
  var FULL = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FLAT_VS = 'attribute vec3 a;uniform mat4 V;void main(){gl_Position=V*vec4(a,1.);}';
  var FLAT_FS = 'uniform vec4 K;void main(){gl_FragColor=vec4(K.rgb*K.a,K.a);}';

  var kinds = {};
  // Further back in a narrow or tall scene, so what's in it still fits across.
  function fit(f) { return Math.max(1, 1.6 / f.aspect); }

  // A flowing field of colour: noise folded into itself.
  kinds.gradient = function (gl, o) {
    var prog = program(gl, FULL, 'uniform vec2 R,M;uniform float T,P,SC,WP;uniform vec3 C0,C1,C2;' + NOISE +
      'float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(3.1,1.7);a*=.5;}return v;}' +
      'void main(){vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;vec2 p=uv*SC+M*.35+vec2(P*.4,P*1.6);float t=T*.1;' +
      'vec2 q=vec2(fbm(p+vec2(0.,t)),fbm(p+vec2(5.2,1.3)-vec2(t,0.)));' +
      'vec2 r=vec2(fbm(p+WP*2.5*q+vec2(1.7,9.2)+.6*t),fbm(p+WP*2.5*q+vec2(8.3,2.8)-.4*t));' +
      'float f=fbm(p+WP*2.5*r);vec3 c=mix(C0,C1,smoothstep(.2,.8,f));' +
      'c=mix(c,C2,smoothstep(.45,.95,f*(.6+length(r)*.6))*.9);gl_FragColor=vec4(c*(.8+.35*f),1.);}');
    var tri = buffer(gl, [-1, -1, 3, -1, -1, 3]), sc = num(o.scale, 2.5), wp = num(o.warp, 1);
    return function (f) {
      use(gl, prog, [['a', tri, 2]], extend(colors(o), { R: [f.w, f.h], M: [f.mx * o.pointer, f.my * o.pointer], T: f.t, P: f.p * o.scroll, SC: sc, WP: wp }));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  };

  // Points of light in a cloud the camera turns around as you scroll.
  kinds.particles = function (gl, o) {
    var prog = program(gl,
      'attribute vec3 a;attribute vec2 b;uniform mat4 V;uniform float T,S,D;varying float c,f;' +
      'void main(){vec3 q=a+.08*vec3(sin(T*.7+b.x*6.28),cos(T*.5+b.x*9.),sin(T*.6+b.x*4.));' +
      'vec4 v=V*vec4(q,1.);gl_Position=v;gl_PointSize=S*D*7./v.w;c=b.y;f=clamp(1.5-v.w*.2,.25,1.);}',
      'uniform vec3 C0,C1,C2;varying float c,f;void main(){vec2 d=gl_PointCoord-.5;float r=dot(d,d)*4.;if(r>1.)discard;' +
      'float a=exp(-r*2.4)*f*1.4;vec3 k=c<.94?mix(C0,C1,c/.94):C2;gl_FragColor=vec4(k*a,a);}');
    var rand = random(7), count = clamp(Math.round(num(o.count, 1500)), 50, 6000), pos = [], seed = [];
    for (var i = 0; i < count; i++) {
      // A sphere, thicker at the middle and a little flattened.
      var u = rand() * 2 - 1, th = rand() * Math.PI * 2, r = 2.3 * Math.pow(rand(), 0.6), s = Math.sqrt(1 - u * u);
      pos.push(r * s * Math.cos(th), r * u * 0.62, r * s * Math.sin(th));
      seed.push(rand(), rand());
    }
    var pb = buffer(gl, pos), sb = buffer(gl, seed), size = num(o.size, 3);
    return function (f) {
      var model = chain(turnX(0.35 + (f.p - 0.5) * o.scroll * 0.9 - f.my * o.pointer * 0.5), turnY(f.t * 0.06 + f.p * o.scroll * 2.4 + f.mx * o.pointer * 0.8));
      var view = chain(perspective(0.9, f.aspect), move(0, 0, -(4.6 - f.p * o.scroll * 1.4) * fit(f)), model);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      use(gl, prog, [['a', pb, 3], ['b', sb, 2]], extend(colors(o), { V: view, T: f.t, S: size, D: f.dpr }));
      gl.drawArrays(gl.POINTS, 0, count);
      gl.disable(gl.BLEND);
    };
  };

  // Shapes: corners and faces (each a loop of corners), drawn as flat
  // triangles and as edges.
  var T = (1 + Math.sqrt(5)) / 2;
  var shapes = {
    icosahedron: [[-1, T, 0, 1, T, 0, -1, -T, 0, 1, -T, 0, 0, -1, T, 0, 1, T, 0, -1, -T, 0, 1, -T, T, 0, -1, T, 0, 1, -T, 0, -1, -T, 0, 1],
      [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]],
    cube: [[-1, -1, -1, -1, -1, 1, -1, 1, -1, -1, 1, 1, 1, -1, -1, 1, -1, 1, 1, 1, -1, 1, 1, 1],
      [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]],
    octahedron: [[1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1],
      [[0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 4, 2], [1, 3, 4], [1, 5, 3], [1, 2, 5]]]
  };
  function torus() {
    var v = [], f = [], R = 1, r = 0.42, m = 28, k = 12;
    for (var i = 0; i < m; i++) for (var j = 0; j < k; j++) {
      var a = i / m * Math.PI * 2, b = j / k * Math.PI * 2;
      v.push((R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a));
      f.push([i * k + j, i * k + (j + 1) % k, ((i + 1) % m) * k + (j + 1) % k, ((i + 1) % m) * k + j]);
    }
    return [v, f];
  }
  function geometry(gl, name) {
    var g = name === 'torus' ? torus() : shapes[name] || shapes.icosahedron, v = g[0], big = 0, i;
    for (i = 0; i < v.length; i += 3) big = Math.max(big, Math.hypot(v[i], v[i + 1], v[i + 2]));
    function at(n) { return [v[n * 3] / big, v[n * 3 + 1] / big, v[n * 3 + 2] / big]; }
    var tris = [], normals = [], edges = [], seen = {};
    g[1].forEach(function (face) {
      var p = face.map(at), c = [0, 0, 0];
      p.forEach(function (q) { c[0] += q[0] / p.length; c[1] += q[1] / p.length; c[2] += q[2] / p.length; });
      var e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
      var nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      // Outward: away from the middle (of the tube, for a torus).
      var out = c;
      if (name === 'torus') { var l = Math.hypot(c[0], c[2]) || 1; out = [c[0] - c[0] / l / big, c[1], c[2] - c[2] / l / big]; }
      if (nx * out[0] + ny * out[1] + nz * out[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (var t = 1; t + 1 < p.length; t++) {
        [p[0], p[t], p[t + 1]].forEach(function (q) { tris.push(q[0], q[1], q[2]); normals.push(nx, ny, nz); });
      }
      for (var e = 0; e < face.length; e++) {
        var x = face[e], y = face[(e + 1) % face.length], key = Math.min(x, y) + ',' + Math.max(x, y);
        if (seen[key]) continue;
        seen[key] = 1;
        edges.push.apply(edges, at(x).concat(at(y)));
      }
    });
    return { tris: buffer(gl, tris), normals: buffer(gl, normals), count: tris.length / 3, edges: buffer(gl, edges), lines: edges.length / 3 };
  }
  kinds.shapes = function (gl, o) {
    var lit = program(gl,
      'attribute vec3 a,b;uniform mat4 V,W;varying vec3 vn,vp;void main(){vec4 w=W*vec4(a,1.);vp=w.xyz;vn=(W*vec4(b,0.)).xyz;gl_Position=V*w;}',
      'uniform vec3 K,L,E;varying vec3 vn,vp;void main(){vec3 n=normalize(vn),l=normalize(vec3(.5,.8,.6)),v=normalize(E-vp);' +
      'float d=max(dot(n,l),0.),s=pow(max(dot(n,normalize(l+v)),0.),40.),r=pow(1.-max(dot(n,v),0.),3.);' +
      'gl_FragColor=vec4(K*(.18+.82*d)+L*(s*.7+r*.45),1.);}');
    var flat = program(gl, FLAT_VS, FLAT_FS);
    var main = geometry(gl, o.shape), others = ['octahedron', 'cube', 'icosahedron', 'torus', 'octahedron'].map(function (name) { return geometry(gl, name); });
    var look = o.look || 'both', c = o.colors;
    function draw(g, model, view, eye, color, edge) {
      if (look !== 'wire') {
        use(gl, lit, [['a', g.tris, 3], ['b', g.normals, 3]], { V: view, W: model, K: color, L: c[1], E: eye });
        gl.drawArrays(gl.TRIANGLES, 0, g.count);
      }
      if (look !== 'solid') {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        use(gl, flat, [['a', g.edges, 3]], { V: chain(view, model, scale(1.004)), K: edge });
        gl.drawArrays(gl.LINES, 0, g.lines);
        gl.disable(gl.BLEND);
      }
    }
    return function (f) {
      var d = (5.4 - f.p * o.scroll * 1.4) * fit(f), view = chain(perspective(0.8, f.aspect), move(0, 0, -d)), eye = [0, 0, d];
      gl.enable(gl.DEPTH_TEST);
      var spin = chain(turnX(f.t * 0.17 + (f.p - 0.5) * o.scroll * 1.3 - f.my * o.pointer * 0.7),
        turnY(f.t * 0.3 + f.p * o.scroll * Math.PI + f.mx * o.pointer * 1.1), scale(1.25));
      draw(main, spin, view, eye, c[0], look === 'wire' ? c[0].concat(1) : c[1].concat(0.55));
      others.forEach(function (g, i) {
        var a = i / others.length * Math.PI * 2 + f.t * 0.12 + f.p * o.scroll * 1.6;
        var model = chain(turnY(a), move(2.3, Math.sin(f.t * 0.8 + i * 1.7) * 0.25 + (i % 2 ? 0.5 : -0.4), 0),
          turnX(f.t * 0.9 + i), turnY(f.t * 0.6 + i), scale(0.22));
        draw(g, model, view, eye, c[2], look === 'wire' ? c[2].concat(1) : c[1].concat(0.4));
      });
      gl.disable(gl.DEPTH_TEST);
    };
  };

  // A surface z = f(x, y, t), drawn as a grid of lines over a faint fill,
  // with a floor; scrolling plays it on and turns the camera around it.
  kinds.surface = function (gl, o) {
    var plots = { waves: 0, ripple: 1, saddle: 2, peaks: 3 };
    var vs = 'attribute vec2 a;uniform mat4 V;uniform float T,H,F;varying float z;' +
      'float f(vec2 p){if(F<.5)return sin(3.*p.x+T)*cos(3.*p.y+.8*T)*.5;' +
      'if(F<1.5){float r=length(p);return sin(13.*r-2.5*T)*.55*exp(-1.6*r);}' +
      'if(F<2.5)return (p.x*p.x-p.y*p.y)*.75*cos(.6*T);' +
      'vec2 u=vec2(sin(T*.7),cos(T*.5))*.5,w=vec2(cos(T*.6),sin(T*.8))*-.5;' +
      'return exp(-7.*dot(p-u,p-u))*.85-exp(-7.*dot(p-w,p-w))*.6+exp(-5.*dot(p,p))*.3*sin(T);}' +
      'void main(){z=f(a)*H;gl_Position=V*vec4(a.x*1.6,z,a.y*1.6,1.);}';
    var prog = program(gl, vs, 'uniform vec3 C0,C1;uniform float A;varying float z;void main(){vec3 c=mix(C0,C1,clamp(z+.5,0.,1.));gl_FragColor=vec4(c*A,A);}');
    var flat = program(gl, FLAT_VS, FLAT_FS);
    var n = clamp(Math.round(num(o.grid, 48)), 8, 120), grid = [], lines = [], tris = [], i, j;
    for (j = 0; j < n; j++) for (i = 0; i < n; i++) grid.push(i / (n - 1) * 2 - 1, j / (n - 1) * 2 - 1);
    for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
      var k = j * n + i;
      if (i + 1 < n) lines.push(k, k + 1);
      if (j + 1 < n) lines.push(k, k + n);
      if (i + 1 < n && j + 1 < n) tris.push(k, k + 1, k + n, k + 1, k + n + 1, k + n);
    }
    var floor = [], y = -0.85, s = 1.6;
    for (i = 0; i <= 8; i++) {
      var x = -s + i / 4 * s;
      floor.push(x, y, -s, x, y, s, -s, y, x, s, y, x);
    }
    var gb = buffer(gl, grid), lb = buffer(gl, lines, true), tb = buffer(gl, tris, true), fb = buffer(gl, floor);
    var plot = plots[o.plot] || 0, height = num(o.height, 1), c = o.colors;
    return function (f) {
      var t = f.t + f.p * o.scroll * 4;
      var view = chain(perspective(0.75, f.aspect), move(0, 0.3, (-4.9 + f.p * o.scroll * 0.6) * fit(f)),
        turnX(0.5 + (0.5 - f.p) * o.scroll * 0.35 - f.my * o.pointer * 0.3),
        turnY(0.7 + f.t * 0.05 + f.p * o.scroll * 2.2 + f.mx * o.pointer));
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      use(gl, flat, [['a', fb, 3]], { V: view, K: c[2].concat(0.22) });
      gl.drawArrays(gl.LINES, 0, floor.length / 3);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      use(gl, prog, [['a', gb, 2]], { V: view, T: t, H: height, F: plot, C0: c[0], C1: c[1], A: 0.2 });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tb);
      gl.drawElements(gl.TRIANGLES, tris.length, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      use(gl, prog, [['a', gb, 2]], { A: 1 });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lb);
      gl.drawElements(gl.LINES, lines.length, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
    };
  };

  // An image that ripples, waves or swims; calm in the middle of its pass.
  kinds.distort = function (gl, o, scene) {
    var effects = { ripple: 0, wave: 1, noise: 2 };
    var prog = program(gl, FULL, 'uniform sampler2D I;uniform vec2 R,M;uniform float T,A,E,IA;' + NOISE +
      'void main(){vec2 uv=gl_FragCoord.xy/R;float ca=R.x/R.y;vec2 s=ca>IA?vec2(1.,IA/ca):vec2(ca/IA,1.);vec2 t=(uv-.5)*s+.5;' +
      'vec2 p=(uv-.5)*vec2(ca,1.),m=M*.5*vec2(ca,1.),d;' +
      'if(E<.5){vec2 q=p-m;float r=length(q)+1e-4;d=q/r*sin(r*30.-T*3.)*exp(-r*2.2)*.03;}' +
      'else if(E<1.5){d=vec2(sin(uv.y*9.+T*1.6),cos(uv.x*7.+T*1.3))*.02;}' +
      'else{d=(vec2(n(p*3.+T*.25),n(p*3.+vec2(7.,3.)-T*.2))-.5)*.09;}' +
      'gl_FragColor=texture2D(I,clamp(t+d*A,0.,1.));}');
    var tri = buffer(gl, [-1, -1, 3, -1, -1, 3]), texture = null, aspect = 1, effect = effects[o.effect] || 0;
    var strength = num(o.strength, 0.5), src = scene.el.getAttribute('data-dnui-gl-image');
    if (src) {
      var img = new Image();
      if (/^https?:/.test(src) && new URL(src, location.href).origin !== location.origin) img.crossOrigin = 'anonymous';
      img.onload = function () {
        if (gl.isContextLost()) return;
        try {
          texture = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          aspect = img.naturalWidth / (img.naturalHeight || 1);
        } catch (e) {
          // A file the page can't read pixels from (opened from disk): the image as it is.
          texture = null;
          scene.fallback();
          return;
        }
        scene.changed();
      };
      img.onerror = function () { scene.fallback(); };
      img.src = src;
    }
    return function (f) {
      if (!texture) return;
      // Strongest as it comes in and goes out, calm in the middle.
      var calm = 1 - Math.min(1, Math.abs(f.p - 0.5) * 2);
      var amount = strength * clamp(1 - o.scroll * 0.8 * calm, 0.1, 1) * 2;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      use(gl, prog, [['a', tri, 2]], { R: [f.w, f.h], M: [f.mx * o.pointer, f.my * o.pointer], T: f.t, A: amount, E: effect, IA: aspect });
      gl.uniform1i(prog.u.I, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  };

  function Scene(el) {
    var self = this, c = this.canvas = document.createElement('canvas');
    this.el = el;
    this.o = parse(el.getAttribute('data-dnui-gl'));
    this.p = 0.5; this.mx = 0; this.my = 0; this.visible = false; this.shown = '';
    c.className = 'dnui-gl-canvas';
    c.setAttribute('aria-hidden', 'true');
    el.insertBefore(c, el.firstChild);
    c.addEventListener('webglcontextlost', function (e) { if (!self.gone) e.preventDefault(); self.draw = null; }, false);
    c.addEventListener('webglcontextrestored', function () { self.setup(); self.changed(); }, false);
    this.setup();
  }
  Scene.prototype.setup = function () {
    var options = { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' };
    if (!this.gl) {
      try { this.gl = this.canvas.getContext('webgl', options) || this.canvas.getContext('experimental-webgl', options); } catch (e) { this.gl = null; }
    }
    if (!this.gl || !kinds[this.o.kind]) return this.fallback();
    try { this.draw = kinds[this.o.kind](this.gl, this.o, this); } catch (e) { this.fallback(); }
  };
  // No WebGL: the poster (or the distorted image as it is).
  Scene.prototype.fallback = function () {
    this.draw = null;
    this.failed = true;
    this.canvas.style.display = 'none';
    var src = this.el.getAttribute('data-dnui-gl-poster') || this.el.getAttribute('data-dnui-gl-image');
    if (src && !this.poster) {
      var img = this.poster = document.createElement('img');
      img.className = 'dnui-gl-poster';
      img.alt = '';
      img.src = src;
      this.el.insertBefore(img, this.el.firstChild);
    }
  };
  // Draws a frame; false if it can't.
  Scene.prototype.render = function (p, t, mx, my) {
    var gl = this.gl, c = this.canvas;
    if (!this.draw || !gl || gl.isContextLost()) return false;
    // Shaders that fill every pixel get less density than lines and points.
    var full = this.o.kind === 'gradient' || this.o.kind === 'distort';
    var dpr = Math.min(window.devicePixelRatio || 1, full ? 1.5 : 2);
    var w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    var most = full ? 1.6e6 : 3e6;
    if (w * h > most) { var k = Math.sqrt(most / (w * h)); w = Math.round(w * k); h = Math.round(h * k); dpr *= k; }
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.draw({ p: p, t: t, mx: mx, my: my, w: w, h: h, dpr: dpr, aspect: w / h });
    return true;
  };
  Scene.prototype.time = function () { return (Date.now() - born) / 1000 * this.o.speed; };
  // One still frame (the editor, and less motion), drawn again only when
  // it would look different.
  Scene.prototype.still = function (p) {
    var c = this.canvas, key = p + '|' + c.clientWidth + 'x' + c.clientHeight;
    if (key === this.shown) return;
    if (this.render(p, STILL * this.o.speed, 0, 0)) this.shown = key;
  };
  // Something it draws arrived (an image) or came back (the context).
  Scene.prototype.changed = function () {
    this.shown = '';
    if (editor) this.still(scrub); else if (reduced()) this.still(0.5); else wake();
  };
  Scene.prototype.dispose = function () {
    // Down to nothing first: the canvas's own memory (a hundred megabytes
    // or more at a large window's size) goes at once, not whenever the
    // browser next tidies up.
    this.gone = true;
    this.draw = null;
    if (seen) seen.unobserve(this.el);
    if (sized) sized.unobserve(this.el);
    var gl = this.gl, lose = gl && gl.getExtension('WEBGL_lose_context');
    this.canvas.width = this.canvas.height = 1;
    if (lose) lose.loseContext();
    this.gl = null;
    if (this.el.__dnuiGL === this) this.el.__dnuiGL = null;
  };

  function frame() {
    loop = 0;
    var any = false;
    if (reduced()) { all.forEach(function (s) { s.still(0.5); }); return; }
    all.forEach(function (s) {
      if (!s.visible || !s.draw) return;
      any = true;
      var tx = 0, ty = 0;
      if (s.o.pointer > 0 && pointer.on) {
        var r = s.el.getBoundingClientRect();
        tx = clamp((pointer.x - r.left) / (r.width || 1) * 2 - 1, -1, 1);
        ty = clamp(1 - (pointer.y - r.top) / (r.height || 1) * 2, -1, 1);
      }
      s.mx += (tx - s.mx) * 0.06;
      s.my += (ty - s.my) * 0.06;
      s.p += (progress(s.el) - s.p) * 0.2;
      // A scene that doesn't move on its own draws only when something changed.
      var key = s.o.speed ? '' : s.p.toFixed(4) + s.mx.toFixed(3) + s.my.toFixed(3) + s.canvas.clientWidth + 'x' + s.canvas.clientHeight;
      if (key && key === s.shown) return;
      if (s.render(s.p, s.time(), s.mx, s.my)) s.shown = key;
    });
    if (any) loop = requestAnimationFrame(frame);
  }
  function wake() { if (!loop) loop = requestAnimationFrame(frame); }

  var seen = window.IntersectionObserver && new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.target.__dnuiGL) e.target.__dnuiGL.visible = e.isIntersecting; });
    wake();
  }, { rootMargin: '80px' });
  var sized = window.ResizeObserver && new ResizeObserver(function (entries) {
    entries.forEach(function (e) {
      var s = e.target.__dnuiGL;
      if (!s) return;
      s.shown = '';
      if (editor) s.still(scrub); else if (reduced()) s.still(0.5); else wake();
    });
  });
  function collect(root) {
    // Scenes taken out of the page (the editor replaces them) give their context back.
    all = all.filter(function (s) {
      if (document.documentElement.contains(s.el)) return true;
      s.dispose();
      return false;
    });
    each((root || document).querySelectorAll('[data-dnui-gl]'), function (el) {
      if (el.__dnuiGL) return;
      var s = el.__dnuiGL = new Scene(el);
      all.push(s);
      if (sized) sized.observe(el);
      if (editor) return;
      if (seen) seen.observe(el); else s.visible = true;
      s.p = progress(el);
      if (reduced()) s.still(0.5);
    });
  }
  S.parse = parse;
  // Draws a scene at a point of its timeline and reads back its pixels:
  // how many of a grid of points have colour, and a checksum of them.
  S.sample = function (el, p) {
    var s = el.__dnuiGL;
    if (!s || !s.render(p === undefined ? progress(el) : p, STILL * s.o.speed, 0, 0)) return null;
    var gl = s.gl, w = s.canvas.width, h = s.canvas.height, px = new Uint8Array(w * h * 4), lit = 0, sum = 0;
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (var j = 1; j < 16; j++) for (var i = 1; i < 16; i++) {
      var at = (Math.floor(h * j / 16) * w + Math.floor(w * i / 16)) * 4;
      if (px[at + 3] > 0) lit++;
      sum = (sum * 31 + px[at] + px[at + 1] * 3 + px[at + 2] * 7) % 1000000007;
    }
    s.shown = '';
    return { lit: lit, sum: sum };
  };

  if (editor) {
    // The editor's preview: one still frame at the "Preview at" point.
    S.editor = function (at) {
      scrub = at === null || at === undefined ? 0.5 : clamp(at, 0, 1);
      collect(document);
      all.forEach(function (s) { s.still(scrub); });
    };
    // Hands the scene's still frame back to the app, as a poster.
    S.poster = function (id) {
      var el = document.querySelector('[data-dnui-id="' + id + '"]'), s = el && el.__dnuiGL, data = '';
      if (s && s.render(scrub, STILL * s.o.speed, 0, 0)) {
        var opaque = s.o.kind === 'gradient' || s.o.kind === 'distort';
        try { data = s.canvas.toDataURL(opaque ? 'image/jpeg' : 'image/png', 0.88); } catch (e) { data = ''; }
        s.shown = '';
        s.still(scrub);
      }
      var m = JSON.stringify({ type: 'poster', id: id, data: data, token: window.dnuiToken });
      var wk = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.dnui;
      if (wk) wk.postMessage(m); else if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage(m);
      else location.href = 'about:blank#dnui-message=' + encodeURIComponent(m);
    };
    return;
  }
  document.addEventListener('pointermove', function (e) { pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true; }, { passive: true });
  document.addEventListener('pointerleave', function () { pointer.on = false; });
  window.addEventListener('scroll', wake, { passive: true });
  document.addEventListener('dnui:viewadded', function (e) { collect(e.target); wake(); });
  if (window.matchMedia) {
    var query = matchMedia('(prefers-reduced-motion: reduce)');
    if (query.addEventListener) query.addEventListener('change', function () { all.forEach(function (s) { s.shown = ''; }); wake(); frame(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { collect(); wake(); });
  else { collect(); wake(); }
})();