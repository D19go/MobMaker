/* ForjaSculpt: escultura orgânica editável, sem DOM e sem Three.js (por isso testável isoladamente).
   Uma escultura é uma lista de volumes (elipsoide, cápsula afilada, caixa arredondada) que se somam ou se subtraem
   com união suave. A malha sai de uma grade de distâncias (campo de distância com sinal) por "surface nets":
   vértices compartilhados, normais calculadas pelo gradiente do campo, portanto superfície lisa e contínua.
   Escrito do zero; a técnica de operadores sobre primitivas (soma, subtração, espelho, ruído) é a ideia do kkrieger,
   mas aqui cada volume continua editável depois de criado. */
(function (root) {
  "use strict";

  var DEG = Math.PI / 180;
  var LIMITS = { chains: 12, chainPtsMin: 2, chainPtsMax: 16, blobs: 64, resMin: 10, resMax: 72, pos: 20, radMin: 0.005, radMax: 4, kMax: 0.8, noiseAmp: 0.15, noiseFreqMin: 0.5, noiseFreqMax: 40, maxVertices: 400000 };
  var TYPES = { sph: "Esfera / elipsoide", cap: "Cápsula (membro afilado)", box: "Caixa arredondada" };
  var OPS = { add: "Somar", sub: "Subtrair" };

  function num(v, lo, hi, def) { v = parseFloat(v); if (!isFinite(v)) return def; return Math.min(hi, Math.max(lo, v)); }
  function rd(v) { return Math.round(v * 10000) / 10000; }
  function vec(a, lo, hi, def) {
    var o = [], i;
    for (i = 0; i < 3; i++) o.push(rd(num(Array.isArray(a) ? a[i] : undefined, lo, hi, def[i])));
    return o;
  }
  // pontos de cadeia usam 1e-6 de precisão: arredondar a 1e-4 faria os comprimentos dos trechos "andarem" a cada edição
  function vec6(a, lo, hi, def) {
    var o = [], i;
    for (i = 0; i < 3; i++) o.push(Math.round(num(Array.isArray(a) ? a[i] : undefined, lo, hi, def[i]) * 1e6) / 1e6);
    return o;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // ---------- limpeza de dados ----------
  function cleanBlob(b) {
    b = b && typeof b === "object" ? b : {};
    var t = TYPES[b.t] ? b.t : "sph";
    return {
      t: t, op: b.op === "sub" ? "sub" : "add",
      a: vec(b.a, -LIMITS.pos, LIMITS.pos, [0, 0, 0]),
      b: vec(b.b, -LIMITS.pos, LIMITS.pos, [0, 0.3, 0]),
      r: vec(b.r, LIMITS.radMin, LIMITS.radMax, [0.15, 0.15, 0.15]),
      ra: rd(num(b.ra, LIMITS.radMin, LIMITS.radMax, 0.1)), rb: rd(num(b.rb, LIMITS.radMin, LIMITS.radMax, 0.05)),
      rot: vec(b.rot, -360, 360, [0, 0, 0]),
      k: rd(num(b.k, 0, LIMITS.kMax, 0.08)), rd: rd(num(b.rd, 0, LIMITS.radMax, 0.03))
    };
  }
  // cadeia articulada: pontos ligados em sequência (base = ponto 0, ponta = último). Cada trecho entre dois pontos é uma
  // cápsula afilada, então a superfície é contínua por construção e a seção é sempre perpendicular ao trecho.
  function cleanChain(c) {
    c = c && typeof c === "object" ? c : {};
    var pts = (Array.isArray(c.pts) ? c.pts : []).slice(0, LIMITS.chainPtsMax).map(function (q, i) {
      q = q && typeof q === "object" ? q : {};
      return { p: vec6(q.p, -LIMITS.pos, LIMITS.pos, [0, i * 0.2, 0]), r: rd(num(q.r, LIMITS.radMin, LIMITS.radMax, 0.05)), lock: !!q.lock };
    });
    while (pts.length < LIMITS.chainPtsMin) pts.push({ p: [0, pts.length * 0.2, 0], r: 0.05, lock: false });
    return { op: c.op === "sub" ? "sub" : "add", pts: pts, k: rd(num(c.k, 0, LIMITS.kMax, 0.04)), free: !!c.free };
  }
  function clean(src) {
    src = src && typeof src === "object" ? src : {};
    var chains = (Array.isArray(src.chains) ? src.chains : []).slice(0, LIMITS.chains).map(cleanChain);
    var blobs = (Array.isArray(src.blobs) ? src.blobs : []).slice(0, LIMITS.blobs).map(cleanBlob);
    if (!blobs.length && !chains.length) blobs = [cleanBlob({ t: "sph", r: [0.3, 0.3, 0.3] })];
    var n = src.noise || {};
    return {
      type: "sculpt", blobs: blobs, chains: chains, res: Math.round(num(src.res, LIMITS.resMin, LIMITS.resMax, 40)), mirror: !!src.mirror,
      noise: { amp: rd(num(n.amp, 0, LIMITS.noiseAmp, 0)), freq: rd(num(n.freq, LIMITS.noiseFreqMin, LIMITS.noiseFreqMax, 8)), seed: Math.round(num(n.seed, 1, 999999, 1)) }
    };
  }

  // ---------- campo de distância ----------
  function rotMatrix(rot) {
    var cx = Math.cos(rot[0] * DEG), sx = Math.sin(rot[0] * DEG), cy = Math.cos(rot[1] * DEG), sy = Math.sin(rot[1] * DEG), cz = Math.cos(rot[2] * DEG), sz = Math.sin(rot[2] * DEG);
    // R = Rz * Ry * Rx (a transposta leva o ponto do mundo para o espaço do volume)
    return [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
            sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
            -sy, cy * sx, cy * cx];
  }
  function hasRot(rot) { return rot[0] || rot[1] || rot[2]; }
  function smin(a, b, k) { if (k <= 1e-9) return Math.min(a, b); var h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
  function smax(a, b, k) { return -smin(-a, -b, k); }

  // devolve uma função distância(x,y,z) para o volume; negativo = dentro
  function blobFn(b) {
    var ax = b.a[0], ay = b.a[1], az = b.a[2], M = hasRot(b.rot) ? rotMatrix(b.rot) : null;
    function local(x, y, z, out) {
      var px = x - ax, py = y - ay, pz = z - az;
      if (!M) { out[0] = px; out[1] = py; out[2] = pz; return; }
      // transposta de R: colunas viram linhas
      out[0] = M[0] * px + M[3] * py + M[6] * pz;
      out[1] = M[1] * px + M[4] * py + M[7] * pz;
      out[2] = M[2] * px + M[5] * py + M[8] * pz;
    }
    var q = [0, 0, 0];
    if (b.t === "sph") {
      var rx = b.r[0], ry = b.r[1], rz = b.r[2], mn = Math.min(rx, ry, rz);
      return function (x, y, z) {
        local(x, y, z, q);
        var k0 = Math.sqrt((q[0] / rx) * (q[0] / rx) + (q[1] / ry) * (q[1] / ry) + (q[2] / rz) * (q[2] / rz));
        var k1 = Math.sqrt((q[0] / (rx * rx)) * (q[0] / (rx * rx)) + (q[1] / (ry * ry)) * (q[1] / (ry * ry)) + (q[2] / (rz * rz)) * (q[2] / (rz * rz)));
        if (k1 < 1e-12) return -mn;
        return k0 * (k0 - 1) / k1;
      };
    }
    if (b.t === "box") {
      var hx = b.r[0], hy = b.r[1], hz = b.r[2], rr = Math.min(b.rd, Math.min(hx, hy, hz) * 0.999);
      return function (x, y, z) {
        local(x, y, z, q);
        var dx = Math.abs(q[0]) - hx + rr, dy = Math.abs(q[1]) - hy + rr, dz = Math.abs(q[2]) - hz + rr;
        var ox = Math.max(dx, 0), oy = Math.max(dy, 0), oz = Math.max(dz, 0);
        return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(dx, dy, dz), 0) - rr;
      };
    }
    // cápsula afilada (cone arredondado entre a e b, raios ra e rb)
    var bx = b.b[0] - ax, by = b.b[1] - ay, bz = b.b[2] - az, r1 = b.ra, r2 = b.rb;
    var l2 = bx * bx + by * by + bz * bz, rr2 = r1 - r2, a2 = l2 - rr2 * rr2;
    if (l2 < 1e-10 || a2 <= 1e-10) {
      // pontas coincidentes ou uma esfera contém a outra: união das duas esferas
      return function (x, y, z) {
        var d1 = Math.sqrt((x - ax) * (x - ax) + (y - ay) * (y - ay) + (z - az) * (z - az)) - r1;
        var d2 = Math.sqrt((x - b.b[0]) * (x - b.b[0]) + (y - b.b[1]) * (y - b.b[1]) + (z - b.b[2]) * (z - b.b[2])) - r2;
        return Math.min(d1, d2);
      };
    }
    var il2 = 1 / l2;
    return function (x, y, z) {
      var pax = x - ax, pay = y - ay, paz = z - az;
      var yy = pax * bx + pay * by + paz * bz, zz = yy - l2;
      var wx = pax * l2 - bx * yy, wy = pay * l2 - by * yy, wz = paz * l2 - bz * yy;
      var x2 = wx * wx + wy * wy + wz * wz, y2 = yy * yy * l2, z2 = zz * zz * l2;
      var k = (rr2 < 0 ? -1 : 1) * rr2 * rr2 * x2;
      if ((zz < 0 ? -1 : 1) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
      if ((yy < 0 ? -1 : 1) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr2) * il2 - r1;
    };
  }

  function mirrored(b) {
    var m = clone(b);
    m.a[0] = -m.a[0]; m.b[0] = -m.b[0];
    m.rot = [m.rot[0], -m.rot[1], -m.rot[2]];
    return m;
  }
  function mirroredChain(c) {
    var m = clone(c);
    m.pts.forEach(function (q) { q.p[0] = -q.p[0]; });
    return m;
  }
  // lista única de entradas {fn, op, k, grow}: volumes soltos e cadeias, já com o espelho aplicado
  function entries(src) {
    var out = [];
    var blobs = src.blobs.slice(), chains = src.chains.slice();
    if (src.mirror) { src.blobs.forEach(function (b) { blobs.push(mirrored(b)); }); src.chains.forEach(function (c) { chains.push(mirroredChain(c)); }); }
    blobs.forEach(function (b) {
      out.push({ fn: blobFn(b), op: b.op, k: b.k, grow: function (g) {
        if (b.t === "cap") { g(b.a, b.ra + b.k); g(b.b, b.rb + b.k); }
        else if (b.t === "box") g(b.a, Math.sqrt(b.r[0] * b.r[0] + b.r[1] * b.r[1] + b.r[2] * b.r[2]) + b.k);
        else g(b.a, Math.max(b.r[0], b.r[1], b.r[2]) + b.k);
      } });
    });
    chains.forEach(function (c) {
      var segs = [], i;
      for (i = 0; i + 1 < c.pts.length; i++) segs.push(blobFn({ t: "cap", a: c.pts[i].p, b: c.pts[i + 1].p, ra: c.pts[i].r, rb: c.pts[i + 1].r, rot: [0, 0, 0], r: [1, 1, 1], rd: 0, k: 0, op: "add" }));
      out.push({ op: c.op, k: c.k, fn: function (x, y, z) { var d = segs[0](x, y, z); for (var n = 1; n < segs.length; n++) { var v = segs[n](x, y, z); if (v < d) d = v; } return d; },
        grow: function (g) { c.pts.forEach(function (q) { g(q.p, q.r + c.k); }); } });
    });
    return out;
  }

  // ruído de valor 3D, suave e determinístico
  function hash3(i, j, k, seed) {
    var h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) + Math.imul(seed, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }
  function noise3(x, y, z, seed) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    function L(a, b, t) { return a + (b - a) * t; }
    var c00 = L(hash3(xi, yi, zi, seed), hash3(xi + 1, yi, zi, seed), u), c10 = L(hash3(xi, yi + 1, zi, seed), hash3(xi + 1, yi + 1, zi, seed), u);
    var c01 = L(hash3(xi, yi, zi + 1, seed), hash3(xi + 1, yi, zi + 1, seed), u), c11 = L(hash3(xi, yi + 1, zi + 1, seed), hash3(xi + 1, yi + 1, zi + 1, seed), u);
    return L(L(c00, c10, v), L(c01, c11, v), w) * 2 - 1;
  }

  function compile(src) {
    src = clean(src);
    var list = entries(src), fns = list.map(function (e) { return e.fn; }), ops = list.map(function (e) { return e.op; }), ks = list.map(function (e) { return e.k; });
    var amp = src.noise.amp, fr = src.noise.freq, seed = src.noise.seed;
    var first = -1, i;
    for (i = 0; i < list.length; i++) if (ops[i] === "add") { first = i; break; }
    function field(x, y, z) {
      if (first < 0) return 1;
      var d = fns[first](x, y, z), n;
      for (n = 0; n < fns.length; n++) {
        if (n === first) continue;
        var v = fns[n](x, y, z);
        d = ops[n] === "add" ? smin(d, v, ks[n]) : smax(d, -v, ks[n]);
      }
      if (amp > 0) d += amp * noise3(x * fr, y * fr, z * fr, seed);
      return d;
    }
    // caixa envolvente só dos volumes que somam
    var mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity], any = false;
    function grow(p, r) { for (var j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], p[j] - r); mx[j] = Math.max(mx[j], p[j] + r); } any = true; }
    list.forEach(function (e) { if (e.op === "add") e.grow(grow); });
    return { field: field, src: src, bounds: any ? { min: mn, max: mx } : null, margin: amp };
  }

  // ---------- malha: surface nets ----------
  // opts.res substitui src.res (prévia de arraste usa resolução menor)
  function mesh(srcIn, opts) {
    var C = compile(srcIn), src = C.src, res = Math.round(num(opts && opts.res, LIMITS.resMin, LIMITS.resMax, src.res));
    if (!C.bounds) return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0), vertexCount: 0, triangleCount: 0, empty: true };
    var mn = C.bounds.min, mx = C.bounds.max, ext = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    var longest = Math.max(ext[0], ext[1], ext[2]);
    var h = longest / res, pad = h * 2 + C.margin;
    var o = [mn[0] - pad, mn[1] - pad, mn[2] - pad];
    var nx = Math.ceil((ext[0] + 2 * pad) / h), ny = Math.ceil((ext[1] + 2 * pad) / h), nz = Math.ceil((ext[2] + 2 * pad) / h);
    var sx = nx + 1, sy = ny + 1, sz = nz + 1, field = C.field;
    var vals = new Float32Array(sx * sy * sz), i, j, k, idx = 0;
    for (k = 0; k < sz; k++) for (j = 0; j < sy; j++) for (i = 0; i < sx; i++) vals[idx++] = field(o[0] + i * h, o[1] + j * h, o[2] + k * h);
    var cellId = new Int32Array(nx * ny * nz).fill(-1);
    var pos = [], CE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    var cx = [0, 1, 0, 1, 0, 1, 0, 1], cy = [0, 0, 1, 1, 0, 0, 1, 1], cz = [0, 0, 0, 0, 1, 1, 1, 1], cv = new Array(8);
    function S(a, b, c) { return vals[(c * sy + b) * sx + a]; }
    var count = 0;
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var mask = 0, n;
      for (n = 0; n < 8; n++) { cv[n] = S(i + cx[n], j + cy[n], k + cz[n]); if (cv[n] < 0) mask |= 1 << n; }
      if (mask === 0 || mask === 255) continue;
      var ex = 0, ey = 0, ez = 0, ec = 0;
      for (n = 0; n < 12; n++) {
        var a = CE[n][0], b = CE[n][1], va = cv[a], vb = cv[b];
        if ((va < 0) === (vb < 0)) continue;
        var t = va / (va - vb);
        ex += cx[a] + (cx[b] - cx[a]) * t; ey += cy[a] + (cy[b] - cy[a]) * t; ez += cz[a] + (cz[b] - cz[a]) * t; ec++;
      }
      cellId[(k * ny + j) * nx + i] = count++;
      pos.push(o[0] + (i + ex / ec) * h, o[1] + (j + ey / ec) * h, o[2] + (k + ez / ec) * h);
      if (count > LIMITS.maxVertices) return { error: "Escultura detalhada demais: reduza a resolução.", positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0), vertexCount: 0, triangleCount: 0 };
    }
    function cell(a, b, c) { return cellId[(c * ny + b) * nx + a]; }
    var tris = [];
    function quad(v0, v1, v2, v3, dirSign, axis) {
      if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return;
      // normal do quadrilátero pelas diagonais; vira o ciclo se não apontar para fora
      var p0 = v0 * 3, p1 = v1 * 3, p2 = v2 * 3, p3 = v3 * 3;
      var d1x = pos[p2] - pos[p0], d1y = pos[p2 + 1] - pos[p0 + 1], d1z = pos[p2 + 2] - pos[p0 + 2];
      var d2x = pos[p3] - pos[p1], d2y = pos[p3 + 1] - pos[p1 + 1], d2z = pos[p3 + 2] - pos[p1 + 2];
      var nxv = d1y * d2z - d1z * d2y, nyv = d1z * d2x - d1x * d2z, nzv = d1x * d2y - d1y * d2x;
      var along = axis === 0 ? nxv : axis === 1 ? nyv : nzv;
      if (along * dirSign < 0) { var tmp = v1; v1 = v3; v3 = tmp; }
      // diagonal mais curta, para triângulos mais regulares
      var l02 = d1x * d1x + d1y * d1y + d1z * d1z, l13 = d2x * d2x + d2y * d2y + d2z * d2z;
      if (l02 <= l13) tris.push(v0, v1, v2, v0, v2, v3); else tris.push(v1, v2, v3, v1, v3, v0);
    }
    for (k = 1; k < nz; k++) for (j = 1; j < ny; j++) for (i = 1; i < nx; i++) {
      var s0 = S(i, j, k) < 0;
      // arestas que saem do canto (i,j,k) em +x, +y, +z
      if (s0 !== (S(i + 1, j, k) < 0)) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), s0 ? 1 : -1, 0);
      if (s0 !== (S(i, j + 1, k) < 0)) quad(cell(i - 1, j, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i - 1, j, k), s0 ? 1 : -1, 1);
      if (s0 !== (S(i, j, k + 1) < 0)) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), s0 ? 1 : -1, 2);
    }
    // projeta cada vértice na superfície (um passo de Newton) e calcula a normal pelo gradiente
    var vc = count, P = new Float32Array(pos), N = new Float32Array(vc * 3), e = h * 0.5;
    var v;
    for (v = 0; v < vc; v++) {
      var x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      for (var it = 0; it < 2; it++) {
        var gx = field(x + e, y, z) - field(x - e, y, z), gy = field(x, y + e, z) - field(x, y - e, z), gz = field(x, y, z + e) - field(x, y, z - e);
        var gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
        if (gl < 1e-12) break;
        var g2 = gl / (2 * e), dv = field(x, y, z), step = Math.max(-h * 0.6, Math.min(h * 0.6, dv / g2));
        if (it === 0) { x -= gx / gl * step; y -= gy / gl * step; z -= gz / gl * step; }
        else { N[v * 3] = gx / gl; N[v * 3 + 1] = gy / gl; N[v * 3 + 2] = gz / gl; }
      }
      if (N[v * 3] === 0 && N[v * 3 + 1] === 0 && N[v * 3 + 2] === 0) {
        var hx = field(x + e, y, z) - field(x - e, y, z), hy = field(x, y + e, z) - field(x, y - e, z), hz = field(x, y, z + e) - field(x, y, z - e), hl = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
        N[v * 3] = hx / hl; N[v * 3 + 1] = hy / hl; N[v * 3 + 2] = hz / hl;
      }
      P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
    }
    // descarta vértices sem uso e reindexa
    var used = new Int32Array(vc).fill(-1), outP = [], outN = [], outI = new Uint32Array(tris.length), m = 0, t;
    for (t = 0; t < tris.length; t++) {
      var id = tris[t];
      if (used[id] < 0) { used[id] = m++; outP.push(P[id * 3], P[id * 3 + 1], P[id * 3 + 2]); outN.push(N[id * 3], N[id * 3 + 1], N[id * 3 + 2]); }
      outI[t] = used[id];
    }
    return { positions: new Float32Array(outP), normals: new Float32Array(outN), indices: outI, vertexCount: m, triangleCount: tris.length / 3, cell: h, resolution: res };
  }

  // ---------- edição (funções puras que devolvem uma escultura nova) ----------
  function withBlobs(src, fn) { var n = clean(src); fn(n.blobs); return clean(n); }
  function addBlob(src, spec) { return withBlobs(src, function (bl) { if (bl.length < LIMITS.blobs) bl.push(cleanBlob(spec)); }); }
  function removeBlob(src, i) { var hasCh = clean(src).chains.length > 0; return withBlobs(src, function (bl) { if ((bl.length > 1 || hasCh) && i >= 0 && i < bl.length) bl.splice(i, 1); }); }
  function updateBlob(src, i, patch) {
    return withBlobs(src, function (bl) { if (i >= 0 && i < bl.length) bl[i] = cleanBlob(Object.assign({}, bl[i], patch)); });
  }
  function duplicateBlob(src, i) {
    return withBlobs(src, function (bl) {
      if (i < 0 || i >= bl.length || bl.length >= LIMITS.blobs) return;
      var c = clone(bl[i]); c.a[0] += 0.08; c.b[0] += 0.08; bl.push(cleanBlob(c));
    });
  }
  // cadeia de cápsulas que afila de r0 a r1 e curva: tentáculo, chifre, cauda, perna
  function chain(from, dir, len, r0, r1, segs, bend, k) {
    var d = Math.hypot(dir[0], dir[1], dir[2]) || 1, dx = dir[0] / d, dy = dir[1] / d, dz = dir[2] / d, out = [], p = from.slice(), n;
    // eixo de curvatura: perpendicular à direção, no plano mais vertical possível
    var ux = -dy, uy = dx, uz = 0, ul = Math.hypot(ux, uy, uz);
    if (ul < 1e-6) { ux = 1; uy = 0; uz = 0; ul = 1; }
    ux /= ul; uy /= ul; uz /= ul;
    var step = len / segs, ang = bend * DEG / segs;
    for (n = 0; n < segs; n++) {
      var q = [p[0] + dx * step, p[1] + dy * step, p[2] + dz * step];
      out.push({ t: "cap", op: "add", a: p.slice(), b: q.slice(), ra: r0 + (r1 - r0) * (n / segs), rb: r0 + (r1 - r0) * ((n + 1) / segs), k: k == null ? 0.01 : k });
      p = q;
      // gira a direção em torno do eixo u (Rodrigues)
      var c = Math.cos(ang), s = Math.sin(ang), dot = ux * dx + uy * dy + uz * dz;
      var cx = uy * dz - uz * dy, cy = uz * dx - ux * dz, cz = ux * dy - uy * dx;
      var nx = dx * c + cx * s + ux * dot * (1 - c), ny = dy * c + cy * s + uy * dot * (1 - c), nz = dz * c + cz * s + uz * dot * (1 - c);
      dx = nx; dy = ny; dz = nz;
    }
    return out;
  }
  function addChain(src, from, dir, len, r0, r1, segs, bend) {
    return withBlobs(src, function (bl) { chain(from, dir, len, r0, r1, segs, bend).forEach(function (b) { if (bl.length < LIMITS.blobs) bl.push(cleanBlob(b)); }); });
  }


  // ---------- cadeias articuladas: solver ----------
  // Uma cadeia é uma hierarquia base → ponta. Mover um ponto arrasta os vizinhos como uma coluna/cauda:
  //  - lado livre (sem trava): "seguir o líder" — cada ponto fica a distância fixa do anterior, na direção em que já estava;
  //  - lado com trava: FABRIK entre o ponto arrastado e a âncora travada (comprimentos preservados, âncora imóvel);
  //  - pontos além de uma trava não são tocados.
  // Todas as funções são puras: recebem a cadeia (já limpa) e devolvem uma cadeia nova. Para arrastos contínuos, sempre
  // chame com a cadeia do início do gesto — o resultado depende só do alvo atual, sem acumular erro nem oscilar.
  function v3sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function v3len(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function restLengths(pts) { var d = [], i; for (i = 0; i + 1 < pts.length; i++) d.push(v3len(v3sub(pts[i + 1].p, pts[i].p))); return d; }
  // ponto a distância len de `from`, na direção de `to` (se coincidirem, mantém a direção `fb`)
  function stepToward(from, to, len, fb) {
    var v = v3sub(to, from), l = v3len(v);
    if (l < 1e-9) { v = fb || [0, 1, 0]; l = v3len(v) || 1; }
    return [from[0] + v[0] / l * len, from[1] + v[1] / l * len, from[2] + v[2] / l * len];
  }
  function nearestLock(pts, m, dir) { for (var i = m + dir; i >= 0 && i < pts.length; i += dir) if (pts[i].lock) return i; return -1; }
  function spanLen(d, a, b) { var lo = Math.min(a, b), hi = Math.max(a, b), t = 0, i; for (i = lo; i < hi; i++) t += d[i]; return t; }
  function clampBall(t, c, r) { var v = v3sub(t, c), l = v3len(v); if (l <= r || l < 1e-12) return t; return [c[0] + v[0] / l * r, c[1] + v[1] / l * r, c[2] + v[2] / l * r]; }
  // FABRIK com as duas pontas fixas: Q[0] (alvo) e Q[n] (âncora). Termina pela passada a partir da âncora → âncora e comprimentos exatos.
  function fabrik(Q, d, head, anchor) {
    var n = Q.length - 1, it, j;
    for (it = 0; it < 100; it++) {
      Q[0] = head.slice();
      for (j = 1; j <= n; j++) Q[j] = stepToward(Q[j - 1], Q[j], d[j - 1], v3sub(Q[j], Q[j - 1]));
      Q[n] = anchor.slice();
      for (j = n - 1; j >= 0; j--) Q[j] = stepToward(Q[j + 1], Q[j], d[j], v3sub(Q[j], Q[j + 1]));
      if (v3len(v3sub(Q[0], head)) < 1e-7) break;
    }
    Q.residual = v3len(v3sub(Q[0], head));
    return Q;
  }
  function withPts(c, pts) { return clean({ chains: [Object.assign({}, c, { pts: pts })] }).chains[0]; }
  function copyPts(c) { return c.pts.map(function (q) { return { p: q.p.slice(), r: q.r, lock: q.lock }; }); }

  function chainMove(cIn, m, target) {
    var c = cleanChain(cIn), pts = copyPts(c), n = pts.length;
    if (m < 0 || m >= n || pts[m].lock) return c;
    target = vec6(target, -LIMITS.pos, LIMITS.pos, pts[m].p);
    if (c.free) { pts[m].p = target; return withPts(c, pts); }
    var d = restLengths(c.pts), dirs = [-1, 1], locks = [], t = target, a, k;
    dirs.forEach(function (dir) { locks.push(nearestLock(c.pts, m, dir)); });
    // o alvo precisa estar ao alcance de cada âncora (soma dos trechos entre elas)
    // trava vizinha: o ponto fica numa esfera exata (distância = comprimento do trecho); trava distante: bola de 98,5% do alcance
    // (esticar até o limite exato deixaria o FABRIK sem folga para convergir)
    for (k = 0; k < 40; k++) locks.forEach(function (L) {
      if (L < 0) return;
      var span = spanLen(d, m, L), v = v3sub(t, c.pts[L].p), l = v3len(v);
      if (Math.abs(L - m) === 1) t = l < 1e-9 ? [c.pts[L].p[0], c.pts[L].p[1] + span, c.pts[L].p[2]] : [c.pts[L].p[0] + v[0] / l * span, c.pts[L].p[1] + v[1] / l * span, c.pts[L].p[2] + v[2] / l * span];
      else t = clampBall(t, c.pts[L].p, span * 0.985);
    });
    // sem interseção entre as âncoras (cadeia esticada entre duas travas): não há como mover sem quebrar comprimentos → fica parado
    for (a = 0; a < 2; a++) if (locks[a] >= 0 && v3len(v3sub(t, c.pts[locks[a]].p)) > spanLen(d, m, locks[a]) * 0.9851 + 1e-6 && Math.abs(locks[a] - m) > 1) return c;
    var stuck = false;
    pts[m].p = t.slice();
    dirs.forEach(function (dir, di) {
      var L = locks[di], i;
      if (L < 0) {
        var prevDir = null;
        for (i = m + dir; i >= 0 && i < n; i += dir) {
          var ref = pts[i - dir].p, fb = v3sub(c.pts[i].p, c.pts[i - dir].p);
          pts[i].p = stepToward(ref, c.pts[i].p, d[Math.min(i, i - dir)], fb.some(function (x) { return Math.abs(x) > 1e-9; }) ? fb : prevDir);
          prevDir = v3sub(pts[i].p, ref);
        }
      } else if (Math.abs(L - m) > 1) {
        var lo = Math.min(m, L), hi = Math.max(m, L), Q = [], dd = [];
        // ordena de m até L
        for (i = m; i !== L + dir; i += dir) Q.push(c.pts[i].p.slice());
        for (i = m; i !== L; i += dir) dd.push(d[Math.min(i, i + dir)]);
        fabrik(Q, dd, t, c.pts[L].p);
        if (Q.residual > 1e-4) { stuck = true; return; }   // esticada ao limite entre âncoras: não cabe → fica parada
        for (i = 1; i < Q.length - 1; i++) pts[m + dir * i].p = Q[i];
      }
    });
    return stuck ? c : withPts(c, pts);
  }

  // arrasto contínuo: aplica chainMove em passos de no máximo meio trecho, assim um salto grande do cursor/dedo não faz a cadeia
  // "pular" para o outro lado (o seguir-o-líder é contínuo só para passos pequenos). Use sempre sobre o resultado do quadro anterior.
  function chainMoveSmooth(cIn, m, target) {
    var c = cleanChain(cIn);
    if (m < 0 || m >= c.pts.length) return c;
    var d = restLengths(c.pts), minD = Math.max(1e-3, Math.min.apply(null, d)), from = c.pts[m].p;
    var dist = v3len(v3sub(target, from)), steps = Math.min(120, Math.max(1, Math.ceil(dist / (minD * 0.25)))), i;
    for (i = 1; i <= steps; i++) {
      var f = i / steps;
      c = chainMove(c, m, [from[0] + (target[0] - from[0]) * f, from[1] + (target[1] - from[1]) * f, from[2] + (target[2] - from[2]) * f]);
    }
    return c;
  }

  // quaternion [x,y,z,w] aplicado a um vetor
  function qrot(q, v) {
    var x = q[0], y = q[1], z = q[2], w = q[3];
    var tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
  }
  // gira o ponto i: o trecho depois dele (ou, na ponta, o anterior) gira rigidamente em torno de i, até a próxima trava
  function chainRotate(cIn, i, quat) {
    var c = cleanChain(cIn), pts = copyPts(c), n = pts.length;
    if (i < 0 || i >= n) return c;
    var ql = Math.hypot(quat[0], quat[1], quat[2], quat[3]);
    if (!(ql > 1e-9)) return c;
    var q = [quat[0] / ql, quat[1] / ql, quat[2] / ql, quat[3] / ql];
    var dir = i < n - 1 ? 1 : -1, piv = c.pts[i].p, j;
    var L = nearestLock(c.pts, i, dir), end = L >= 0 ? L : (dir > 0 ? n : -1);
    for (j = i + dir; j !== end; j += dir) pts[j].p = (function (p) { var r = qrot(q, v3sub(p, piv)); return [piv[0] + r[0], piv[1] + r[1], piv[2] + r[2]]; })(c.pts[j].p);
    if (L >= 0 && Math.abs(L - i) > 1 && !c.free) {
      var d = restLengths(c.pts), Q = [], dd = [];
      for (j = i; j !== L + dir; j += dir) Q.push(pts[j].p.slice());
      for (j = i; j !== L; j += dir) dd.push(d[Math.min(j, j + dir)]);
      // a âncora pode ter ficado fora de alcance depois do giro rígido: FABRIK a recoloca mantendo comprimentos
      fabrik(Q, dd, c.pts[i].p, c.pts[L].p);
      if (Q.residual > 1e-4) return c;
      for (j = 1; j < Q.length - 1; j++) pts[i + dir * j].p = Q[j];
    }
    return withPts(c, pts);
  }

  function withChain(src, ci, fn) {
    var n = clean(src);
    if (ci < 0 || ci >= n.chains.length) return n;
    var r = fn(n.chains[ci]);
    if (r === null) n.chains.splice(ci, 1); else n.chains[ci] = r;
    return clean(n);
  }
  function moveChainPoint(src, ci, k, target) { return withChain(src, ci, function (c) { return chainMoveSmooth(c, k, target); }); }
  function rotateChainPoint(src, ci, k, quat) { return withChain(src, ci, function (c) { return chainRotate(c, k, quat); }); }
  function setChainLock(src, ci, k, on) { return withChain(src, ci, function (c) { var x = clone(c); if (x.pts[k]) x.pts[k].lock = !!on; return x; }); }
  function updateChain(src, ci, patch) { return withChain(src, ci, function (c) { return Object.assign({}, c, patch); }); }
  function setChainPointRadius(src, ci, k, r) { return withChain(src, ci, function (c) { var x = clone(c); if (x.pts[k]) x.pts[k].r = r; return x; }); }
  function removeChain(src, ci) { var nn = clean(src); if (!nn.blobs.length && nn.chains.length <= 1) return nn; return withChain(src, ci, function () { return null; }); }
  function insertChainPoint(src, ci, k) {
    return withChain(src, ci, function (c) {
      if (c.pts.length >= LIMITS.chainPtsMax || k < 0 || k >= c.pts.length - 1) return c;
      var x = clone(c), a = x.pts[k], b = x.pts[k + 1];
      x.pts.splice(k + 1, 0, { p: [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2, (a.p[2] + b.p[2]) / 2], r: (a.r + b.r) / 2, lock: false });
      return x;
    });
  }
  function removeChainPoint(src, ci, k) {
    return withChain(src, ci, function (c) { if (c.pts.length <= LIMITS.chainPtsMin || k < 0 || k >= c.pts.length) return c; var x = clone(c); x.pts.splice(k, 1); return x; });
  }
  // cadeia curva (mesma geometria do antigo chain(), agora como pontos ligados)
  function chainSpec(from, dir, len, r0, r1, segs, bend, k) {
    var caps = chain(from, dir, len, r0, r1, segs, bend, k), pts = [], i;
    caps.forEach(function (b, n) { if (!n) pts.push({ p: b.a, r: b.ra, lock: false }); pts.push({ p: b.b, r: b.rb, lock: false }); });
    return { op: "add", pts: pts, k: k == null ? 0.01 : k, free: false };
  }
  function addChainObj(src, spec) { var n = clean(src); if (n.chains.length < LIMITS.chains) n.chains.push(cleanChain(spec)); return clean(n); }
  function addChainCurve(src, from, dir, len, r0, r1, segs, bend) { return addChainObj(src, chainSpec(from, dir, len, r0, r1, segs, bend)); }

  // modelos iniciais
  var TEMPLATES = {
    esfera: { label: "Esfera (começar do zero)", lift: 0.3, src: function () { return clean({ blobs: [{ t: "sph", r: [0.3, 0.3, 0.3], k: 0.08 }], res: 36 }); } },
    criatura: { label: "Criatura bípede (exemplo completo)", lift: 0.84, src: function () {
      var bl = [
        { t: "sph", a: [0, 1.0, 0], r: [0.34, 0.42, 0.26], k: 0.14 },            // tórax
        { t: "sph", a: [0, 0.62, 0.02], r: [0.28, 0.26, 0.24], k: 0.14 },         // barriga
        { t: "sph", a: [0, 0.38, 0], r: [0.3, 0.2, 0.24], k: 0.12 },              // pelve
        { t: "cap", a: [0, 1.38, 0.02], b: [0, 1.52, 0.1], ra: 0.12, rb: 0.1, k: 0.1 }, // pescoço
        { t: "sph", a: [0, 1.7, 0.14], r: [0.2, 0.2, 0.24], k: 0.1 },             // crânio
        { t: "cap", a: [0, 1.62, 0.3], b: [0, 1.6, 0.42], ra: 0.1, rb: 0.07, k: 0.06 }, // focinho
        { t: "sph", a: [0, 1.57, 0.43], r: [0.055, 0.035, 0.06], op: "sub", k: 0.03 },  // boca
        { t: "cap", a: [0.34, 1.2, 0], b: [0.66, 0.8, 0.12], ra: 0.11, rb: 0.08, k: 0.1 },  // braço
        { t: "cap", a: [0.66, 0.8, 0.12], b: [0.74, 0.5, 0.3], ra: 0.08, rb: 0.07, k: 0.08 }, // antebraço
        { t: "cap", a: [0.16, 0.38, 0], b: [0.22, -0.1, 0.06], ra: 0.17, rb: 0.1, k: 0.12 },  // coxa
        { t: "cap", a: [0.22, -0.1, 0.06], b: [0.2, -0.7, -0.04], ra: 0.1, rb: 0.07, k: 0.08 }, // canela
        { t: "sph", a: [0.2, -0.78, 0.1], r: [0.1, 0.06, 0.18], k: 0.06 },        // pé
        { t: "cap", a: [0.1, 1.84, 0.1], b: [0.3, 2.14, 0], ra: 0.05, rb: 0.012, k: 0.05 } // chifre
      ];
      var s = clean({ blobs: bl, chains: [chainSpec([0, 0.38, -0.2], [0, -0.2, -1], 0.9, 0.14, 0.02, 6, -40, 0.01)], res: 64, mirror: true, noise: { amp: 0.006, freq: 14, seed: 7 } });
      return s;
    } },
    tentaculos: { label: "Polvo / água-viva (vários tentáculos)", lift: 0.15, src: function () {
      var bl = [{ t: "sph", a: [0, 1.2, 0], r: [0.5, 0.42, 0.5], k: 0.15 }, { t: "sph", a: [0, 0.98, 0.3], r: [0.12, 0.1, 0.1], op: "sub", k: 0.04 }], n;
      var chs = [];
      for (n = 0; n < 6; n++) {
        var ang = n / 6 * Math.PI * 2;
        chs.push(chainSpec([Math.cos(ang) * 0.34, 1.0, Math.sin(ang) * 0.34], [Math.cos(ang) * 0.6, -1, Math.sin(ang) * 0.6], 1.1, 0.12, 0.02, 5, 50, 0.01));
      }
      return clean({ blobs: bl, chains: chs, res: 56, noise: { amp: 0.004, freq: 12, seed: 3 } });
    } }
  };

  var api = {
    LIMITS: LIMITS, TYPES: TYPES, OPS: OPS, TEMPLATES: TEMPLATES,
    clean: clean, cleanBlob: cleanBlob, compile: compile, mesh: mesh, noise3: noise3,
    addBlob: addBlob, removeBlob: removeBlob, updateBlob: updateBlob, duplicateBlob: duplicateBlob, chain: chain, addChain: addChain, mirrored: mirrored,
    cleanChain: cleanChain, chainMove: chainMove, chainMoveSmooth: chainMoveSmooth, chainRotate: chainRotate, moveChainPoint: moveChainPoint, rotateChainPoint: rotateChainPoint,
    setChainLock: setChainLock, updateChain: updateChain, setChainPointRadius: setChainPointRadius, removeChain: removeChain, insertChainPoint: insertChainPoint,
    removeChainPoint: removeChainPoint, chainSpec: chainSpec, addChainObj: addChainObj, addChainCurve: addChainCurve, restLengths: restLengths
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ForjaSculpt = api;
})(typeof window !== "undefined" ? window : this);
