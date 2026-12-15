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
    var vol = b.t === "vol" ? cleanVol(b.vol) : null;
    var t = vol ? "vol" : TYPES[b.t] ? b.t : "sph";
    var out = cleanBlobBase(b, t);
    if (vol) { out.vol = vol; if (b.fx) out.fx = true; }
    return out;
  }
  function cleanBlobBase(b, t) {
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
    var links = cleanLinks(src.links, blobs, chains);
    return {
      type: "sculpt", blobs: blobs, chains: chains, links: links, res: Math.round(num(src.res, LIMITS.resMin, LIMITS.resMax, 40)), mirror: !!src.mirror,
      noise: { amp: rd(num(n.amp, 0, LIMITS.noiseAmp, 0)), freq: rd(num(n.freq, LIMITS.noiseFreqMin, LIMITS.noiseFreqMax, 8)), seed: Math.round(num(n.seed, 1, 999999, 1)) }
    };
  }


  // ---------- malha convertida ("vol") ----------
  // Qualquer peça pronta (primitiva, catálogo, GLB) pode virar um volume "vol": uma grade de distâncias com sinal
  // calculada a partir dos triângulos. Daí em diante ela é um volume como os outros: soma, subtrai, espelha, escala,
  // ganha ruído, recebe cápsulas e cadeias por cima, tudo pelo mesmo motor. A grade guarda inteiros em 1/VOLQ de célula,
  // limitados a ±5 células da superfície, previstos linha a linha (extrapolação linear), com o resíduo em 2 bits, runs
  // repetidos comprimidos e base64, para caber no JSON do projeto.
  var VOLQ = 10, VOLCLAMP = 50, VOLMAX = 120000, VOLN_MIN = 2, VOLN_MAX = 96;
  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function b64enc(u8) {
    var out = "", i;
    for (i = 0; i < u8.length; i += 3) {
      var a = u8[i], b = i + 1 < u8.length ? u8[i + 1] : 0, c = i + 2 < u8.length ? u8[i + 2] : 0, n = (a << 16) | (b << 8) | c;
      out += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63) + (i + 1 < u8.length ? B64.charAt((n >> 6) & 63) : "=") + (i + 2 < u8.length ? B64.charAt(n & 63) : "=");
    }
    return out;
  }
  function b64dec(str) {
    if (typeof str !== "string" || str.length % 4 !== 0 || /[^A-Za-z0-9+\/=]/.test(str)) return null;
    var pad = str.length ? (str.charAt(str.length - 1) === "=" ? (str.charAt(str.length - 2) === "=" ? 2 : 1) : 0) : 0;
    var out = new Uint8Array(str.length / 4 * 3 - pad), o = 0, i;
    for (i = 0; i < str.length; i += 4) {
      var n = 0, j;
      for (j = 0; j < 4; j++) { var ch = str.charAt(i + j); n = (n << 6) | (ch === "=" ? 0 : B64.indexOf(ch)); }
      if (o < out.length) out[o++] = (n >> 16) & 255;
      if (o < out.length) out[o++] = (n >> 8) & 255;
      if (o < out.length) out[o++] = n & 255;
    }
    return out;
  }
  function rleBytes(u8) {
    var out = [], i = 0;
    while (i < u8.length) {
      var v = u8[i], run = 1;
      while (i + run < u8.length && u8[i + run] === v && run < 255) run++;
      out.push(run, v);
      i += run;
    }
    return out;
  }
  function unrleBytes(u8, from, total) {
    var out = new Uint8Array(total), o = 0, i;
    if ((u8.length - from) % 2) return null;
    for (i = from; i < u8.length; i += 2) {
      var run = u8[i], k;
      if (!run || o + run > total) return null;
      for (k = 0; k < run; k++) out[o++] = u8[i + 1];
    }
    return o === total ? out : null;
  }
  // q: Int8Array em ordem x-menor; nx: tamanho da linha. Resíduo da previsão linear: 0, +1, -1 ou escape (valor cru).
  function volPack(q, nx) {
    var n = q.length, sym = new Uint8Array((n + 3) >> 2), esc = [], i;
    for (i = 0; i < n; i++) {
      var c = i % nx, p = c >= 2 ? 2 * q[i - 1] - q[i - 2] : c === 1 ? q[i - 1] : 0, r = q[i] - p, sy = r === 0 ? 0 : r === 1 ? 1 : r === -1 ? 2 : 3;
      if (sy === 3) esc.push(q[i] & 255);
      sym[i >> 2] |= sy << ((i & 3) * 2);
    }
    var head = [esc.length & 255, (esc.length >> 8) & 255, (esc.length >> 16) & 255, (esc.length >> 24) & 255];
    return new Uint8Array(head.concat(esc, rleBytes(sym)));
  }
  function volUnpack(u8, n, nx) {
    if (u8.length < 4) return null;
    var ne = u8[0] | (u8[1] << 8) | (u8[2] << 16) | (u8[3] * 16777216);
    if (ne > n || 4 + ne > u8.length) return null;
    var sym = unrleBytes(u8, 4 + ne, (n + 3) >> 2);
    if (!sym) return null;
    var q = new Int8Array(n), ei = 0, i;
    for (i = 0; i < n; i++) {
      var c = i % nx, p = c >= 2 ? 2 * q[i - 1] - q[i - 2] : c === 1 ? q[i - 1] : 0, sy = (sym[i >> 2] >> ((i & 3) * 2)) & 3, v;
      if (sy === 3) { if (ei >= ne) return null; v = u8[4 + ei++]; if (v > 127) v -= 256; }
      else v = p + (sy === 0 ? 0 : sy === 1 ? 1 : -1);
      if (v < -127 || v > 127) return null;
      q[i] = v;
    }
    return ei === ne ? q : null;
  }
  var volCache = {}, volCacheN = 0;
  // decodifica e guarda por texto (a mesma grade é lida muitas vezes durante um arrasto)
  function volDecode(v) {
    if (volCache[v.d]) return volCache[v.d];
    var raw = b64dec(v.d), n = v.n[0] * v.n[1] * v.n[2], q = raw ? volUnpack(raw, n, v.n[0]) : null;
    if (!q) return null;
    var vals = new Float32Array(n), i, k = v.h / VOLQ;
    for (i = 0; i < n; i++) vals[i] = q[i] * k;
    if (volCacheN > 24) { volCache = {}; volCacheN = 0; }
    volCacheN++;
    return (volCache[v.d] = { nx: v.n[0], ny: v.n[1], nz: v.n[2], h: v.h, o: v.o, vals: vals });
  }
  function cleanVol(v) {
    if (!v || typeof v !== "object" || !Array.isArray(v.n) || !Array.isArray(v.o) || typeof v.d !== "string") return null;
    var n = [], i;
    for (i = 0; i < 3; i++) {
      var x = Math.round(Number(v.n[i]));
      if (!isFinite(x) || x < VOLN_MIN || x > VOLN_MAX) return null;
      n.push(x);
    }
    if (n[0] * n[1] * n[2] > VOLMAX) return null;
    var h = Number(v.h);
    if (!isFinite(h) || h < 1e-4 || h > 2) return null;
    var o = [];
    for (i = 0; i < 3; i++) { var ov = Number(v.o[i]); if (!isFinite(ov) || Math.abs(ov) > LIMITS.pos * 2) return null; o.push(Math.round(ov * 1e6) / 1e6); }
    if (v.d.length > 400000) return null;
    var out = { n: n, h: Math.round(h * 1e6) / 1e6, o: o, d: v.d };
    return volDecode(out) ? out : null;
  }
  // leitura trilinear; cx,cy,cz em coordenadas de grade já dentro de [0, n-1]
  function volSample(V, cx, cy, cz) {
    var nx = V.nx, ny = V.ny, i = Math.min(Math.floor(cx), nx - 2), j = Math.min(Math.floor(cy), ny - 2), k = Math.min(Math.floor(cz), V.nz - 2);
    if (i < 0) i = 0; if (j < 0) j = 0; if (k < 0) k = 0;
    var fx = cx - i, fy = cy - j, fz = cz - k, a = V.vals, base = (k * ny + j) * nx + i, sy = nx, sz = nx * ny;
    var c000 = a[base], c100 = a[base + 1], c010 = a[base + sy], c110 = a[base + sy + 1];
    var c001 = a[base + sz], c101 = a[base + sz + 1], c011 = a[base + sz + sy], c111 = a[base + sz + sy + 1];
    var x00 = c000 + (c100 - c000) * fx, x10 = c010 + (c110 - c010) * fx, x01 = c001 + (c101 - c001) * fx, x11 = c011 + (c111 - c011) * fx;
    var y0 = x00 + (x10 - x00) * fy, y1 = x01 + (x11 - x01) * fy;
    return y0 + (y1 - y0) * fz;
  }
  function volFn(b, local, q) {
    var V = volDecode(b.vol);
    if (!V) return function () { return 1; };
    var sx = b.r[0], sy = b.r[1], sz = b.r[2], sf = Math.min(sx, sy, sz), fx = b.fx ? -1 : 1, ih = 1 / V.h;
    var ox = V.o[0], oy = V.o[1], oz = V.o[2], mx = V.nx - 1, my = V.ny - 1, mz = V.nz - 1;
    return function (x, y, z) {
      local(x, y, z, q);
      var gx = (fx * q[0] / sx - ox) * ih, gy = (q[1] / sy - oy) * ih, gz = (q[2] / sz - oz) * ih;
      var cx = gx < 0 ? 0 : gx > mx ? mx : gx, cy = gy < 0 ? 0 : gy > my ? my : gy, cz = gz < 0 ? 0 : gz > mz ? mz : gz;
      var ex = gx - cx, ey = gy - cy, ez = gz - cz, out = (ex || ey || ez) ? Math.sqrt(ex * ex + ey * ey + ez * ez) * V.h : 0;
      return (volSample(V, cx, cy, cz) + out) * sf;
    };
  }
  // caixa envolvente da grade (com rotação, escala e espelho) para a malha usar só o espaço necessário
  function volGrow(b, g) {
    var V = volDecode(b.vol);
    if (!V) { g(b.a, 0.1 + b.k); return; }
    var M = hasRot(b.rot) ? rotMatrix(b.rot) : [1, 0, 0, 0, 1, 0, 0, 0, 1], fx = b.fx ? -1 : 1, i;
    for (i = 0; i < 8; i++) {
      var lx = fx * ((i & 1 ? V.nx - 1 : 0) * V.h + V.o[0]) * b.r[0], ly = ((i & 2 ? V.ny - 1 : 0) * V.h + V.o[1]) * b.r[1], lz = ((i & 4 ? V.nz - 1 : 0) * V.h + V.o[2]) * b.r[2];
      g([b.a[0] + M[0] * lx + M[1] * ly + M[2] * lz, b.a[1] + M[3] * lx + M[4] * ly + M[5] * lz, b.a[2] + M[6] * lx + M[7] * ly + M[8] * lz], b.k);
    }
  }
  // menor distância de P ao triângulo ABC (Ericson, "Real-Time Collision Detection")
  function distPointTri(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
    var abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
    var apx = px - ax, apy = py - ay, apz = pz - az;
    var d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz, qx, qy, qz, v, w;
    if (d1 <= 0 && d2 <= 0) { qx = ax; qy = ay; qz = az; }
    else {
      var bpx = px - bx, bpy = py - by, bpz = pz - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) { qx = bx; qy = by; qz = bz; }
      else {
        var vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); qx = ax + v * abx; qy = ay + v * aby; qz = az + v * abz; }
        else {
          var cpx = px - cx, cpy = py - cy, cpz = pz - cz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
          if (d6 >= 0 && d5 <= d6) { qx = cx; qy = cy; qz = cz; }
          else {
            var vb = d5 * d2 - d1 * d6;
            if (vb <= 0 && d2 >= 0 && d6 <= 0) { w = d2 / (d2 - d6); qx = ax + w * acx; qy = ay + w * acy; qz = az + w * acz; }
            else {
              var va = d3 * d6 - d5 * d4;
              if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); qx = bx + w * (cx - bx); qy = by + w * (cy - by); qz = bz + w * (cz - bz); }
              else { var den = 1 / (va + vb + vc); v = vb * den; w = vc * den; qx = ax + abx * v + acx * w; qy = ay + aby * v + acy * w; qz = az + abz * v + acz * w; }
            }
          }
        }
      }
    }
    var dx = px - qx, dy = py - qy, dz = pz - qz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  // tri: 9 números por triângulo (x,y,z dos três vértices) no espaço da peça. Devolve { blob } ou { error }.
  function volFromTriangles(tri, opts) {
    opts = opts || {};
    var T = Math.floor(tri.length / 9), i, j;
    if (!T) return { error: "A peça não tem triângulos para converter." };
    if (T > 400000) return { error: "A peça tem triângulos demais para converter (" + T + ")." };
    var mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (i = 0; i < T * 3; i++) for (j = 0; j < 3; j++) {
      var c = tri[i * 3 + j];
      if (!isFinite(c)) return { error: "A malha tem coordenadas inválidas." };
      if (c < mn[j]) mn[j] = c; if (c > mx[j]) mx[j] = c;
    }
    var ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
    if (!(ext > 1e-5)) return { error: "A peça é pequena demais para converter." };
    var cells = Math.round(num(opts.cells, 16, 64, 36)), PAD = 3, h = ext / cells, n, N;
    for (;;) {
      n = [0, 1, 2].map(function (d) { return Math.ceil((mx[d] - mn[d]) / h) + 1 + 2 * PAD; });
      N = n[0] * n[1] * n[2];
      if (N <= VOLMAX && n[0] <= VOLN_MAX && n[1] <= VOLN_MAX && n[2] <= VOLN_MAX) break;
      h *= 1.05;
    }
    var o = [mn[0] - PAD * h, mn[1] - PAD * h, mn[2] - PAD * h], nx = n[0], ny = n[1], nz = n[2];
    var INF = 1e9, ud = new Float32Array(N).fill(INF), BAND = 2, t, x, y, z;
    for (t = 0; t < T; t++) {
      var b9 = t * 9, lo = [], hi = [];
      for (j = 0; j < 3; j++) {
        var m0 = Math.min(tri[b9 + j], tri[b9 + 3 + j], tri[b9 + 6 + j]), m1 = Math.max(tri[b9 + j], tri[b9 + 3 + j], tri[b9 + 6 + j]);
        lo.push(Math.max(0, Math.floor((m0 - o[j]) / h) - BAND)); hi.push(Math.min(n[j] - 1, Math.ceil((m1 - o[j]) / h) + BAND));
      }
      for (z = lo[2]; z <= hi[2]; z++) for (y = lo[1]; y <= hi[1]; y++) for (x = lo[0]; x <= hi[0]; x++) {
        var d = distPointTri(o[0] + x * h, o[1] + y * h, o[2] + z * h, tri[b9], tri[b9 + 1], tri[b9 + 2], tri[b9 + 3], tri[b9 + 4], tri[b9 + 5], tri[b9 + 6], tri[b9 + 7], tri[b9 + 8]);
        var id = (z * ny + y) * nx + x;
        if (d < ud[id]) ud[id] = d;
      }
    }
    // distância aproximada longe da superfície (duas varreduras de chanfro): só importa perto dela, mas precisa ser contínua
    var offs = [], dx, dy, dz;
    for (dz = -1; dz <= 1; dz++) for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) {
      if (!dx && !dy && !dz) continue;
      offs.push({ dx: dx, dy: dy, dz: dz, w: h * Math.sqrt(dx * dx + dy * dy + dz * dz), fwd: dz < 0 || (dz === 0 && (dy < 0 || (dy === 0 && dx < 0))) });
    }
    function sweep(forward) {
      var list = offs.filter(function (q) { return q.fwd === forward; });
      var z0 = forward ? 0 : nz - 1, z1 = forward ? nz : -1, st = forward ? 1 : -1, y0 = forward ? 0 : ny - 1, y1 = forward ? ny : -1, x0 = forward ? 0 : nx - 1, x1 = forward ? nx : -1;
      for (z = z0; z !== z1; z += st) for (y = y0; y !== y1; y += st) for (x = x0; x !== x1; x += st) {
        var id2 = (z * ny + y) * nx + x, best = ud[id2], k;
        for (k = 0; k < list.length; k++) {
          var q2 = list[k], X = x + q2.dx, Y = y + q2.dy, Z = z + q2.dz;
          if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
          var v2 = ud[(Z * ny + Y) * nx + X] + q2.w;
          if (v2 < best) best = v2;
        }
        ud[id2] = best;
      }
    }
    sweep(true); sweep(false);
    // lado de fora: inundação por faces a partir do canto; a barreira são as células a menos de meia célula da superfície
    var thr = 0.5 * h, outside = new Uint8Array(N), queue = new Int32Array(N), qh = 0, qt = 0;
    outside[0] = 1; queue[qt++] = 0;
    while (qh < qt) {
      var cur = queue[qh++], cx2 = cur % nx, cy2 = Math.floor(cur / nx) % ny, cz2 = Math.floor(cur / (nx * ny)), nb;
      for (nb = 0; nb < 6; nb++) {
        var X2 = cx2 + (nb === 0 ? -1 : nb === 1 ? 1 : 0), Y2 = cy2 + (nb === 2 ? -1 : nb === 3 ? 1 : 0), Z2 = cz2 + (nb === 4 ? -1 : nb === 5 ? 1 : 0);
        if (X2 < 0 || Y2 < 0 || Z2 < 0 || X2 >= nx || Y2 >= ny || Z2 >= nz) continue;
        var id3 = (Z2 * ny + Y2) * nx + X2;
        if (outside[id3] || ud[id3] <= thr) continue;
        outside[id3] = 1; queue[qt++] = id3;
      }
    }
    // s = distância - espessura (fora) e -(distância + espessura) (dentro). A espessura de 0,6 célula faz peças abertas
    // (planos, tecidos) virarem uma casca fina em vez de sumirem; peças fechadas ficam ~1,5% maiores.
    var shell = 0.6 * h, q8 = new Int8Array(N), inside = 0;
    for (i = 0; i < N; i++) {
      var inn = !outside[i] && ud[i] > thr, s = inn ? -(ud[i] + shell) : ud[i] - shell;
      if (inn) inside++;
      var qv = Math.round(s / h * VOLQ);
      q8[i] = qv > VOLCLAMP ? VOLCLAMP : qv < -VOLCLAMP ? -VOLCLAMP : qv;
    }
    var center = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
    var vol = { n: n, h: Math.round(h * 1e6) / 1e6, o: [o[0] - center[0], o[1] - center[1], o[2] - center[2]], d: b64enc(volPack(q8, nx)) };
    var blob = cleanBlob({ t: "vol", op: "add", a: center, r: [1, 1, 1], rot: [0, 0, 0], k: 0.04, vol: vol });
    if (blob.t !== "vol") return { error: "Não consegui guardar a malha convertida (dados fora do limite)." };
    return { blob: blob, closed: inside > 0, cells: n, cellSize: h, resolution: Math.max(nx, ny, nz) - 1, triangles: T };
  }
  // percorre objetos 3D (sem depender do Three.js) e junta os triângulos no espaço do pai comum.
  // roots: objetos cujas matrizes locais já estão relativas ao pai comum. Devolve { tri, color, meshes }.
  function collectTriangles(roots) {
    var out = [], colorArea = {}, meshes = 0, bestKey = null;
    function mul(a, b) {
      var r = new Array(16), i, j, k;
      for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) { var s = 0; for (k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; }
      return r;
    }
    function local(o) {
      if (o.updateMatrix) o.updateMatrix();
      return o.matrix && o.matrix.elements ? o.matrix.elements.slice() : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    }
    function hexOf(m) {
      var c = m && (Array.isArray(m) ? m[0] : m), col = c && c.color;
      if (!col || col.r === undefined) return null;
      // o material guarda a cor em espaço linear; o projeto guarda sRGB (#rrggbb)
      var f = function (v) { v = Math.max(0, Math.min(1, v)); v = v < 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; return ("0" + Math.round(v * 255).toString(16)).slice(-2); };
      return "#" + f(col.r) + f(col.g) + f(col.b);
    }
    function walk(o, parent) {
      if (!o || o.visible === false || (o.userData && (o.userData.placeholder || o.userData.socket))) return;
      var M = mul(parent, local(o));
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
        var pa = o.geometry.attributes.position, arr = pa.array, ix = o.geometry.index ? o.geometry.index.array : null, cnt = ix ? ix.length : pa.count;
        var before = out.length, ar = 0, t;
        function P(vi) {
          // getX/Y/Z cobrem atributos intercalados e normalizados (GLB quantizado); o array cru é o caminho simples
          var x = pa.getX ? pa.getX(vi) : arr[vi * 3], y = pa.getY ? pa.getY(vi) : arr[vi * 3 + 1], z = pa.getZ ? pa.getZ(vi) : arr[vi * 3 + 2];
          return [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];
        }
        for (t = 0; t + 2 < cnt; t += 3) {
          var A = P(ix ? ix[t] : t), B = P(ix ? ix[t + 1] : t + 1), Cc = P(ix ? ix[t + 2] : t + 2);
          out.push(A[0], A[1], A[2], B[0], B[1], B[2], Cc[0], Cc[1], Cc[2]);
          var ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = Cc[0] - A[0], wy = Cc[1] - A[1], wz = Cc[2] - A[2];
          var nx2 = uy * wz - uz * wy, ny2 = uz * wx - ux * wz, nz2 = ux * wy - uy * wx;
          ar += Math.sqrt(nx2 * nx2 + ny2 * ny2 + nz2 * nz2) / 2;
        }
        if (out.length > before) {
          meshes++;
          var hx = hexOf(o.material);
          if (hx) colorArea[hx] = (colorArea[hx] || 0) + ar;
        }
      }
      (o.children || []).forEach(function (c) { walk(c, M); });
    }
    var I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    roots.forEach(function (r) { walk(r, I); });
    Object.keys(colorArea).forEach(function (k) { if (bestKey === null || colorArea[k] > colorArea[bestKey]) bestKey = k; });
    return { tri: new Float32Array(out), color: bestKey, meshes: meshes };
  }
  // escultura nova a partir de triângulos: uma única malha convertida, pronta para receber os outros volumes
  function fromTriangles(tri, opts) {
    var r = volFromTriangles(tri, opts);
    if (r.error) return r;
    var src = clean({ blobs: [r.blob], res: Math.min(LIMITS.resMax, Math.max(LIMITS.resMin, r.resolution)) });
    return { src: src, info: r };
  }

  // ajusta a quantidade de pontos de uma malha convertida: reamostra o campo de distância numa grade nova que cobre o
  // mesmo contorno. Mais pontos suavizam e permitem detalhe futuro; menos pontos deixam a malha leve (perde detalhe).
  // cells: pontos no maior eixo. Devolve a fonte nova, ou { error }.
  function volRedetail(src, idx, cells) {
    var n = clean(src), b = n.blobs[idx];
    if (!b || b.t !== "vol") return { error: "Só uma malha convertida tem pontos para ajustar." };
    var V = volDecode(b.vol);
    if (!V) return { error: "A malha convertida está corrompida." };
    var M = Math.round(num(cells, 16, 96, 36));
    var ext = Math.max((V.nx - 1) * V.h, (V.ny - 1) * V.h, (V.nz - 1) * V.h), h2 = ext / (M - 1);
    var nn = [V.nx, V.ny, V.nz].map(function (c) { return Math.ceil((c - 1) * V.h / h2) + 1; }), N = nn[0] * nn[1] * nn[2];
    if (N > VOLMAX || nn.some(function (c) { return c > VOLN_MAX; })) return { error: "Malha grande demais para essa quantidade de pontos." };
    var q = new Int8Array(N), i, j, k, x = 0;
    for (k = 0; k < nn[2]; k++) for (j = 0; j < nn[1]; j++) for (i = 0; i < nn[0]; i++) {
      var gx = Math.min(V.nx - 1, i * h2 / V.h), gy = Math.min(V.ny - 1, j * h2 / V.h), gz = Math.min(V.nz - 1, k * h2 / V.h);
      var val = volSample(V, gx, gy, gz), qv = Math.round(val / h2 * VOLQ);
      q[x++] = qv > VOLCLAMP ? VOLCLAMP : qv < -VOLCLAMP ? -VOLCLAMP : qv;
    }
    var vol = { n: nn, h: Math.round(h2 * 1e6) / 1e6, o: V.o.slice(), d: b64enc(volPack(q, nn[0])) };
    var blobs = n.blobs.slice();
    blobs[idx] = cleanBlob(Object.assign({}, b, { vol: vol }));
    if (blobs[idx].t !== "vol") return { error: "Não consegui guardar a nova quantidade de pontos." };
    // a grade da superfície acompanha a contagem de pontos: é o que o usuário vê mudar
    return clean(Object.assign({}, n, { blobs: blobs, res: M }));
  }
  function volPoints(src, idx) { var b = clean(src).blobs[idx]; return b && b.t === "vol" ? b.vol.n.slice() : null; }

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
    if (b.t === "vol") return volFn(b, local, q);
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
    if (b.t === "vol") m.fx = !b.fx;   // o conteúdo da grade é espelhado ao ler, sem copiar os dados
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
        if (b.t === "vol") volGrow(b, g);
        else if (b.t === "cap") { g(b.a, b.ra + b.k); g(b.b, b.rb + b.k); }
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
  function removeBlob(src, i) {
    var before = clean(src), hasCh = before.chains.length > 0;
    var out = withBlobs(Object.assign({}, before, { links: [] }), function (bl) { if ((bl.length > 1 || hasCh) && i >= 0 && i < bl.length) bl.splice(i, 1); });
    return withLinks(before, out, function (r) { if (r.b === undefined) return r; if (r.b === i) return null; return r.b > i ? { b: r.b - 1 } : r; });
  }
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
  function removeChain(src, ci) {
    var nn = clean(src); if (!nn.blobs.length && nn.chains.length <= 1) return nn;
    var out = withChain(Object.assign({}, nn, { links: [] }), ci, function () { return null; });
    return withLinks(nn, out, function (r) { if (r.b !== undefined) return r; if (r.c === ci) return null; return r.c > ci ? { c: r.c - 1, k: r.k } : r; });
  }
  function insertChainPoint(src, ci, k) {
    var before = clean(src);
    var out = withChain(Object.assign({}, before, { links: [] }), ci, function (c) {
      if (c.pts.length >= LIMITS.chainPtsMax || k < 0 || k >= c.pts.length - 1) return c;
      var x = clone(c), a = x.pts[k], b = x.pts[k + 1];
      x.pts.splice(k + 1, 0, { p: [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2, (a.p[2] + b.p[2]) / 2], r: (a.r + b.r) / 2, lock: false });
      return x;
    });
    return withLinks(before, out, function (r) { return r.c === ci && r.k > k ? { c: ci, k: r.k + 1 } : r; });
  }
  function removeChainPoint(src, ci, k) {
    var before = clean(src);
    var out = withChain(Object.assign({}, before, { links: [] }), ci, function (c) { if (c.pts.length <= LIMITS.chainPtsMin || k < 0 || k >= c.pts.length) return c; var x = clone(c); x.pts.splice(k, 1); return x; });
    return withLinks(before, out, function (r) {
      if (r.b !== undefined || r.c !== ci) return r;
      if (r.k === k) return null;
      return r.k > k ? { c: ci, k: r.k - 1 } : r;
    });
  }

  // ---------- ligações entre pontos ("vínculos") ----------
  // Um vínculo faz o ponto FILHO seguir o PAI. Guarda o deslocamento (off) entre os dois, então:
  //  - "junta": o filho mantém a posição que já tinha em relação ao pai;
  //  - "trava": o filho é levado para cima do pai (off = 0) e segue dele.
  // Um ponto pode ser filho de no máximo um pai, e não há ciclos. Pontos: volume (centro, ref {b}) ou ponto de
  // cadeia (ref {c, k}). Mover o pai move o filho; mover o filho altera o deslocamento guardado. Filho de cadeia:
  // a cadeia inteira é transladada, então a forma não muda (rotação de trecho não está incluída).
  var LINKS_MAX = 32;
  // Mesclar: dois pontos de cadeia viram um só. O ponto "b" (destino) fica na posição dele; o ponto "a" some.
  // Ligações que apontavam para "a" passam a apontar para "b". Função própria: não mexe em posições além da remoção.
  function mergePoints(src, a, b) {
    var n = clean(src);
    if (!a || !b || a.b !== undefined || b.b !== undefined || a.c === undefined || b.c === undefined) return { error: "Mesclar vale só para pontos de cadeia." };
    if (sameRef(a, b)) return { error: "Escolha dois pontos diferentes." };
    var ca = n.chains[a.c], cb = n.chains[b.c];
    if (!ca || !cb || !ca.pts[a.k] || !cb.pts[b.k]) return { error: "Algum dos pontos não existe mais." };
    if (ca.pts.length <= LIMITS.chainPtsMin) return { error: "A cadeia do ponto que some já tem o mínimo de pontos." };
    if (parentOf(n.links, a) && parentOf(n.links, b)) return { error: "Os dois pontos já seguem outros pontos: solte uma ligação antes de mesclar." };
    var moved = n.links.map(function (l) {
      return { p: sameRef(l.p, a) ? { c: b.c, k: b.k } : l.p, c: sameRef(l.c, a) ? { c: b.c, k: b.k } : l.c, off: l.off };
    }).filter(function (l) { return !sameRef(l.p, l.c); });
    var pre = clean(Object.assign({}, n, { links: moved }));
    var out = removeChainPoint(pre, a.c, a.k);
    if (out.chains[a.c] && out.chains[a.c].pts.length !== ca.pts.length - 1) return { error: "Não consegui mesclar estes pontos." };
    return out;
  }
  // onde o ponto "b" ficou depois da mesclagem (os índices mudam quando um ponto some antes dele)
  function mergedRef(a, b) { return b.c === a.c && b.k > a.k ? { c: b.c, k: b.k - 1 } : { c: b.c, k: b.k }; }

  function refOk(r, nb, chains) {
    if (!r || typeof r !== "object") return false;
    if (r.b !== undefined) return Number.isInteger(r.b) && r.b >= 0 && r.b < nb;
    if (Number.isInteger(r.c) && Number.isInteger(r.k) && r.c >= 0 && r.c < chains.length) return r.k >= 0 && r.k < chains[r.c].pts.length;
    return false;
  }
  function sameRef(a, b) { return !!a && !!b && a.b === b.b && a.c === b.c && a.k === b.k; }
  function refPos(src, r) { return r.b !== undefined ? src.blobs[r.b].a : src.chains[r.c].pts[r.k].p; }
  function refLabel(r) { return r.b !== undefined ? "Volume " + (r.b + 1) + " · centro" : "Cadeia " + (r.c + 1) + " · ponto " + (r.k + 1) + (r.k === 0 ? " (base)" : ""); }
  function parentOf(links, r) { for (var i = 0; i < links.length; i++) if (sameRef(links[i].c, r)) return links[i]; return null; }
  function cleanLinks(raw, blobs, chains) {
    var out = [];
    if (!Array.isArray(raw)) return out;
    raw.slice(0, LINKS_MAX * 2).forEach(function (l) {
      if (!l || typeof l !== "object" || !refOk(l.p, blobs.length, chains) || !refOk(l.c, blobs.length, chains)) return;
      if (sameRef(l.p, l.c) || parentOf(out, l.c)) return;
      var off = Array.isArray(l.off) && l.off.length === 3 ? l.off.map(function (v) { var x = Number(v); return isFinite(x) ? Math.max(-LIMITS.pos * 2, Math.min(LIMITS.pos * 2, Math.round(x * 1e6) / 1e6)) : 0; }) : [0, 0, 0];
      // ciclo: subir a partir do pai não pode chegar ao filho
      var cur = l.p, steps = 0, cycle = false;
      while (cur && steps++ <= out.length + 1) { if (sameRef(cur, l.c)) { cycle = true; break; } var up = parentOf(out, cur); cur = up ? up.p : null; }
      if (cycle || out.length >= LINKS_MAX) return;
      out.push({ p: { b: l.p.b, c: l.p.c, k: l.p.k }, c: { b: l.c.b, c: l.c.c, k: l.c.k }, off: off });
    });
    // remove campos nulos (volume: sem c/k; cadeia: sem b)
    return out.map(function (l) { return { p: cleanRef(l.p), c: cleanRef(l.c), off: l.off }; });
  }
  function cleanRef(r) { return r.b !== undefined ? { b: r.b } : { c: r.c, k: r.k }; }
  // reescreve as referências dos vínculos (usado quando volumes/pontos são removidos ou inseridos); null apaga o vínculo
  // muda a estrutura (volumes/pontos) e reaplica os vínculos: as referências são traduzidas com base na estrutura ANTIGA
  // (before) e validadas na NOVA (out). Sem mudança de estrutura, os vínculos ficam como estavam.
  function structKey(n) { return n.blobs.length + "|" + n.chains.map(function (c) { return c.pts.length; }).join(","); }
  function withLinks(before, out, map) {
    if (structKey(before) === structKey(out)) return clean(Object.assign({}, out, { links: before.links }));
    var links = [];
    before.links.forEach(function (l) { var p = map(l.p), c = map(l.c); if (p && c) links.push({ p: p, c: c, off: l.off }); });
    return clean(Object.assign({}, out, { links: links }));
  }
  function moveRefTo(src, r, target) {
    if (r.b !== undefined) { src.blobs[r.b].a = target.slice(); return; }
    var pts = src.chains[r.c].pts, cur = pts[r.k].p, d = v3sub(target, cur), i;
    for (i = 0; i < pts.length; i++) pts[i].p = [pts[i].p[0] + d[0], pts[i].p[1] + d[1], pts[i].p[2] + d[2]];
  }
  // aplica os vínculos depois de uma alteração. userRef: o ponto que o usuário está mexendo (pode ser nulo).
  function linkResolve(src, userRef) {
    var n = clean(src);
    if (!n.links.length) return n;
    if (userRef) n.links.forEach(function (l) { if (sameRef(l.c, userRef) && !sameRef(l.p, userRef)) l.off = v3sub(refPos(n, l.c), refPos(n, l.p)); });
    var it, changed = true;
    for (it = 0; it <= n.links.length && changed; it++) {
      changed = false;
      n.links.forEach(function (l) {
        var target = [refPos(n, l.p)[0] + l.off[0], refPos(n, l.p)[1] + l.off[1], refPos(n, l.p)[2] + l.off[2]], cur = refPos(n, l.c);
        if (v3len(v3sub(target, cur)) > 1e-7) { moveRefTo(n, l.c, target); changed = true; }
      });
    }
    return clean(n);
  }
  // cria o vínculo: child (o ponto selecionado) passa a seguir parent
  function addLink(src, parent, child, mode) {
    var n = clean(src);
    if (!refOk(parent, n.blobs.length, n.chains) || !refOk(child, n.blobs.length, n.chains)) return n;
    if (sameRef(parent, child) || parentOf(n.links, child) || n.links.length >= LINKS_MAX) return n;
    var cur = parent, steps = 0;
    while (cur && steps++ <= n.links.length + 1) { if (sameRef(cur, child)) return n; var up = parentOf(n.links, cur); cur = up ? up.p : null; }
    var off = v3sub(refPos(n, child), refPos(n, parent));
    if (mode === "trava") { moveRefTo(n, child, refPos(n, parent)); off = [0, 0, 0]; }
    n.links.push({ p: cleanRef(parent), c: cleanRef(child), off: off.map(function (v) { return Math.round(v * 1e6) / 1e6; }) });
    return clean(n);
  }
  function removeLink(src, i) { var n = clean(src); if (i >= 0 && i < n.links.length) n.links.splice(i, 1); return clean(n); }
  // todos os pontos que podem receber ou dar um vínculo (volumes e pontos de cadeia)
  function linkableRefs(src) {
    var n = clean(src), out = [], i, j;
    n.blobs.forEach(function (b, bi) { out.push({ ref: { b: bi }, label: refLabel({ b: bi }) }); });
    n.chains.forEach(function (c, ci) { for (j = 0; j < c.pts.length; j++) out.push({ ref: { c: ci, k: j }, label: refLabel({ c: ci, k: j }) }); });
    return out;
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
    removeChainPoint: removeChainPoint, chainSpec: chainSpec, addChainObj: addChainObj, addChainCurve: addChainCurve, restLengths: restLengths,
    linkResolve: linkResolve, addLink: addLink, removeLink: removeLink, linkableRefs: linkableRefs, refLabel: refLabel, sameRef: sameRef, parentOf: parentOf,
    mergePoints: mergePoints, mergedRef: mergedRef, volRedetail: volRedetail, volPoints: volPoints, volFromTriangles: volFromTriangles, fromTriangles: fromTriangles, collectTriangles: collectTriangles, volDecode: volDecode
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ForjaSculpt = api;
})(typeof window !== "undefined" ? window : this);
