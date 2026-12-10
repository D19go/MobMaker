/* ForjaSculpt: escultura orgânica editável, sem DOM e sem Three.js (por isso testável isoladamente).
   Uma escultura é uma lista de volumes (elipsoide, cápsula afilada, caixa arredondada) que se somam ou se subtraem
   com união suave. A malha sai de uma grade de distâncias (campo de distância com sinal) por "surface nets":
   vértices compartilhados, normais calculadas pelo gradiente do campo, portanto superfície lisa e contínua.
   Escrito do zero; a técnica de operadores sobre primitivas (soma, subtração, espelho, ruído) é a ideia do kkrieger,
   mas aqui cada volume continua editável depois de criado. */
(function (root) {
  "use strict";

  var DEG = Math.PI / 180;
  var LIMITS = { blobs: 64, resMin: 10, resMax: 72, pos: 20, radMin: 0.005, radMax: 4, kMax: 0.8, noiseAmp: 0.15, noiseFreqMin: 0.5, noiseFreqMax: 40, maxVertices: 400000 };
  var TYPES = { sph: "Esfera / elipsoide", cap: "Cápsula (membro afilado)", box: "Caixa arredondada" };
  var OPS = { add: "Somar", sub: "Subtrair" };

  function num(v, lo, hi, def) { v = parseFloat(v); if (!isFinite(v)) return def; return Math.min(hi, Math.max(lo, v)); }
  function rd(v) { return Math.round(v * 10000) / 10000; }
  function vec(a, lo, hi, def) {
    var o = [], i;
    for (i = 0; i < 3; i++) o.push(rd(num(Array.isArray(a) ? a[i] : undefined, lo, hi, def[i])));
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
  function clean(src) {
    src = src && typeof src === "object" ? src : {};
    var blobs = (Array.isArray(src.blobs) ? src.blobs : []).slice(0, LIMITS.blobs).map(cleanBlob);
    if (!blobs.length) blobs = [cleanBlob({ t: "sph", r: [0.3, 0.3, 0.3] })];
    var n = src.noise || {};
    return {
      type: "sculpt", blobs: blobs, res: Math.round(num(src.res, LIMITS.resMin, LIMITS.resMax, 40)), mirror: !!src.mirror,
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
  function expand(src) {
    var list = src.blobs.slice();
    if (src.mirror) src.blobs.forEach(function (b) { list.push(mirrored(b)); });
    return list;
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
    var list = expand(src), fns = list.map(blobFn), ops = list.map(function (b) { return b.op; }), ks = list.map(function (b) { return b.k; });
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
    list.forEach(function (b) {
      if (b.op !== "add") return;
      if (b.t === "cap") { grow(b.a, b.ra + b.k); grow(b.b, b.rb + b.k); }
      else if (b.t === "box") grow(b.a, Math.sqrt(b.r[0] * b.r[0] + b.r[1] * b.r[1] + b.r[2] * b.r[2]) + b.k);
      else grow(b.a, Math.max(b.r[0], b.r[1], b.r[2]) + b.k);
    });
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
  function removeBlob(src, i) { return withBlobs(src, function (bl) { if (bl.length > 1 && i >= 0 && i < bl.length) bl.splice(i, 1); }); }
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
      ].concat(chain([0, 0.38, -0.2], [0, -0.2, -1], 0.9, 0.14, 0.02, 6, -40, 0.01));
      var s = clean({ blobs: bl, res: 64, mirror: true, noise: { amp: 0.006, freq: 14, seed: 7 } });
      return s;
    } },
    tentaculos: { label: "Polvo / água-viva (vários tentáculos)", lift: 0.15, src: function () {
      var bl = [{ t: "sph", a: [0, 1.2, 0], r: [0.5, 0.42, 0.5], k: 0.15 }, { t: "sph", a: [0, 0.98, 0.3], r: [0.12, 0.1, 0.1], op: "sub", k: 0.04 }], n;
      for (n = 0; n < 6; n++) {
        var ang = n / 6 * Math.PI * 2;
        bl = bl.concat(chain([Math.cos(ang) * 0.34, 1.0, Math.sin(ang) * 0.34], [Math.cos(ang) * 0.6, -1, Math.sin(ang) * 0.6], 1.1, 0.12, 0.02, 5, 50, 0.01));
      }
      return clean({ blobs: bl, res: 56, noise: { amp: 0.004, freq: 12, seed: 3 } });
    } }
  };

  var api = {
    LIMITS: LIMITS, TYPES: TYPES, OPS: OPS, TEMPLATES: TEMPLATES,
    clean: clean, cleanBlob: cleanBlob, compile: compile, mesh: mesh, noise3: noise3,
    addBlob: addBlob, removeBlob: removeBlob, updateBlob: updateBlob, duplicateBlob: duplicateBlob, chain: chain, addChain: addChain, mirrored: mirrored
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ForjaSculpt = api;
})(typeof window !== "undefined" ? window : this);
