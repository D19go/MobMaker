// Escultura orgânica: campo de distância + surface nets, sem DOM e sem Three.js.
const test = require("node:test");
const assert = require("node:assert");
const S = require("../src/sculpt.js");

function topo(m) {
  const E = new Map();
  let degenerate = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = m.indices[t], b = m.indices[t + 1], c = m.indices[t + 2];
    if (a === b || b === c || a === c) degenerate++;
    [[a, b], [b, c], [c, a]].forEach(([x, y]) => { const k = x < y ? x + "_" + y : y + "_" + x; E.set(k, (E.get(k) || 0) + 1); });
  }
  let open = 0, over = 0;
  E.forEach((v) => { if (v === 1) open++; if (v > 2) over++; });
  return { open, over, degenerate, euler: m.vertexCount - E.size + m.triangleCount };
}
const inwardTris = (m) => {
  let n = 0;
  const p = (i) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
  for (let t = 0; t < m.indices.length; t += 3) {
    const A = p(m.indices[t]), B = p(m.indices[t + 1]), C = p(m.indices[t + 2]);
    const u = B.map((v, i) => v - A[i]), w = C.map((v, i) => v - A[i]);
    const nr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const g = [0, 1, 2].map((i) => (A[i] + B[i] + C[i]) / 3);
    if (nr[0] * g[0] + nr[1] * g[1] + nr[2] * g[2] < 0) n++;
  }
  return n;
};

// triângulo cuja normal geométrica contradiz a média das normais do campo (vale para formas não convexas)
const flippedTris = (m) => {
  let n = 0;
  const p = (i) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
  for (let t = 0; t < m.indices.length; t += 3) {
    const A = p(m.indices[t]), B = p(m.indices[t + 1]), C = p(m.indices[t + 2]);
    const u = B.map((v, i) => v - A[i]), w = C.map((v, i) => v - A[i]);
    const nr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    let d = 0;
    for (let j = 0; j < 3; j++) d += nr[j] * (m.normals[m.indices[t] * 3 + j] + m.normals[m.indices[t + 1] * 3 + j] + m.normals[m.indices[t + 2] * 3 + j]);
    if (d < 0) n++;
  }
  return n;
};

test("esfera: superfície fechada, orientada para fora, no raio certo, com normais radiais", () => {
  const m = S.mesh({ blobs: [{ t: "sph", r: [0.3, 0.3, 0.3] }], res: 30 });
  const t = topo(m);
  assert.deepStrictEqual([t.open, t.over, t.degenerate, t.euler], [0, 0, 0, 2]);
  assert.strictEqual(inwardTris(m), 0);
  for (let i = 0; i < m.vertexCount; i++) {
    const x = m.positions[i * 3], y = m.positions[i * 3 + 1], z = m.positions[i * 3 + 2], r = Math.hypot(x, y, z);
    assert.ok(Math.abs(r - 0.3) < 0.003, "vértice fora da esfera: " + r);
    const nx = m.normals[i * 3], ny = m.normals[i * 3 + 1], nz = m.normals[i * 3 + 2];
    assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-3, "normal não unitária");
    assert.ok((nx * x + ny * y + nz * z) / r > 0.99, "normal não é radial");
  }
});

test("subtrair uma esfera interna cria cavidade (duas cascas); subtrair na borda abre um buraco sem rasgos", () => {
  const cav = S.mesh({ blobs: [{ t: "sph", r: [0.4, 0.4, 0.4], k: 0 }, { t: "sph", op: "sub", r: [0.15, 0.15, 0.15], k: 0 }], res: 40 });
  assert.strictEqual(topo(cav).euler, 4);
  assert.strictEqual(topo(cav).open, 0);
  const hole = S.mesh({ blobs: [{ t: "sph", r: [0.4, 0.4, 0.4], k: 0 }, { t: "sph", op: "sub", a: [0.4, 0, 0], r: [0.15, 0.15, 0.15], k: 0 }], res: 40 });
  assert.strictEqual(topo(hole).open, 0, "o buraco não deixa bordas abertas");
  assert.strictEqual(topo(hole).euler, 2, "esfera com uma depressão continua sendo uma casca só");
});

test("o campo: cápsula tem o raio certo nas pontas e no meio, caixa arredondada e elipsoide batem com a geometria", () => {
  const cap = S.compile({ blobs: [{ t: "cap", a: [0, 0, 0], b: [0, 1, 0], ra: 0.2, rb: 0.1 }] }).field;
  assert.ok(Math.abs(cap(0.2, 0, 0)) < 1e-6, "borda em A");
  assert.ok(Math.abs(cap(0, 1.1, 0)) < 1e-6, "ponta em B");
  assert.ok(Math.abs(cap(0, -0.2, 0)) < 1e-6, "ponta em A");
  assert.ok(cap(0, 0.5, 0) < 0 && cap(0.5, 0.5, 0) > 0);
  const w = (y) => { let x = 0; while (cap(x, y, 0) < 0 && x < 1) x += 0.0005; return x; };
  assert.ok(w(0.9) < w(0.1), "afila de A para B");
  const box = S.compile({ blobs: [{ t: "box", a: [0, 0, 0], r: [0.3, 0.2, 0.1], rd: 0.05 }] }).field;
  assert.ok(Math.abs(box(0.3, 0, 0)) < 1e-6 && Math.abs(box(0, 0.2, 0)) < 1e-6 && Math.abs(box(0, 0, 0.1)) < 1e-6);
  assert.ok(box(0.29, 0.19, 0.09) > 0, "o canto é arredondado: o ponto do canto fica fora");
  const el = S.compile({ blobs: [{ t: "sph", r: [0.4, 0.2, 0.1] }] }).field;
  assert.ok(Math.abs(el(0.4, 0, 0)) < 1e-6 && Math.abs(el(0, 0.2, 0)) < 1e-6 && Math.abs(el(0, 0, 0.1)) < 1e-6);
});

test("rotação de um volume gira o campo (elipsoide girado 90° em Z troca X e Y)", () => {
  const f = S.compile({ blobs: [{ t: "sph", r: [0.4, 0.1, 0.1], rot: [0, 0, 90] }] }).field;
  assert.ok(Math.abs(f(0, 0.4, 0)) < 1e-6);
  assert.ok(f(0.4, 0, 0) > 0.2);
});

test("espelho: a malha é simétrica em X e dobra o que está de um lado", () => {
  const src = { blobs: [{ t: "sph", a: [0.5, 0, 0], r: [0.2, 0.2, 0.2], k: 0 }], mirror: true, res: 36 };
  const m = S.mesh(src);
  let minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < m.vertexCount; i++) { minX = Math.min(minX, m.positions[i * 3]); maxX = Math.max(maxX, m.positions[i * 3]); }
  assert.ok(Math.abs(minX + maxX) < 0.02, "simétrica: " + minX + " / " + maxX);
  assert.strictEqual(topo(m).euler, 4, "duas esferas separadas = duas cascas");
});

test("união suave: dois volumes próximos viram uma casca só; afastados continuam duas", () => {
  const near = S.mesh({ blobs: [{ t: "sph", a: [-0.15, 0, 0], r: [0.2, 0.2, 0.2], k: 0.15 }, { t: "sph", a: [0.15, 0, 0], r: [0.2, 0.2, 0.2], k: 0.15 }], res: 40 });
  assert.strictEqual(topo(near).euler, 2);
  const far = S.mesh({ blobs: [{ t: "sph", a: [-0.6, 0, 0], r: [0.2, 0.2, 0.2] }, { t: "sph", a: [0.6, 0, 0], r: [0.2, 0.2, 0.2] }], res: 40 });
  assert.strictEqual(topo(far).euler, 4);
});

test("os modelos prontos geram malha válida: sem NaN, sem triângulo degenerado, orientada para fora, sem bordas abertas", () => {
  Object.keys(S.TEMPLATES).forEach((k) => {
    const t0 = Date.now(), m = S.mesh(S.TEMPLATES[k].src());
    assert.ok(m.vertexCount > 500, k + ": poucos vértices");
    for (let i = 0; i < m.positions.length; i++) assert.ok(Number.isFinite(m.positions[i]) && Number.isFinite(m.normals[i]), k + ": NaN");
    const t = topo(m);
    assert.strictEqual(t.open, 0, k + ": bordas abertas");
    assert.strictEqual(t.degenerate, 0, k + ": triângulos degenerados");
    assert.ok(flippedTris(m) / m.triangleCount < 0.01, k + ": triângulos virados para dentro");
    assert.ok(Date.now() - t0 < 4000, k + ": lento demais (" + (Date.now() - t0) + " ms)");
  });
});

test("resolução de prévia é bem mais leve que a final, e o resultado é determinístico (inclusive com ruído)", () => {
  const src = S.TEMPLATES.criatura.src();
  const lo = S.mesh(src, { res: 24 }), hi = S.mesh(src);
  assert.ok(lo.triangleCount * 3 < hi.triangleCount, lo.triangleCount + " vs " + hi.triangleCount);
  const a = S.mesh(src, { res: 24 }), b = S.mesh(src, { res: 24 });
  assert.deepStrictEqual(Array.from(a.positions.slice(0, 300)), Array.from(b.positions.slice(0, 300)));
  const noisy = Object.assign({}, src, { noise: { amp: 0.03, freq: 10, seed: 5 } }), n1 = S.mesh(noisy, { res: 24 });
  assert.notDeepStrictEqual(Array.from(n1.positions.slice(0, 60)), Array.from(a.positions.slice(0, 60)));
  assert.ok(Math.abs(S.noise3(0.3, 0.7, 1.1, 5) - S.noise3(0.3, 0.7, 1.1, 5)) === 0);
});

test("limpeza: valores absurdos são limitados e uma escultura vazia ganha um volume", () => {
  const c = S.clean({ blobs: [{ t: "xxx", op: "?", a: [1e9, NaN, "5"], r: [-1, 0, 1e9], ra: -3, k: 99 }], res: 5000, noise: { amp: 9, freq: -1, seed: 0 } });
  const b = c.blobs[0];
  assert.strictEqual(b.t, "sph"); assert.strictEqual(b.op, "add");
  assert.deepStrictEqual(b.a, [S.LIMITS.pos, 0, 5]);
  assert.ok(b.r.every((v) => v >= S.LIMITS.radMin && v <= S.LIMITS.radMax));
  assert.ok(b.k <= S.LIMITS.kMax && b.ra >= S.LIMITS.radMin);
  assert.strictEqual(c.res, S.LIMITS.resMax);
  assert.ok(c.noise.amp <= S.LIMITS.noiseAmp && c.noise.freq >= S.LIMITS.noiseFreqMin && c.noise.seed >= 1);
  assert.strictEqual(S.clean({}).blobs.length, 1);
  assert.strictEqual(S.clean({ blobs: new Array(200).fill({ t: "sph" }) }).blobs.length, S.LIMITS.blobs);
});

test("sem nenhum volume que some, a malha é vazia (sem erro)", () => {
  const m = S.mesh({ blobs: [{ t: "sph", op: "sub" }] });
  assert.strictEqual(m.vertexCount, 0);
  assert.strictEqual(m.empty, true);
});

test("edição pura: adicionar, atualizar, duplicar, excluir e cadeia respeitam o limite e não mexem no original", () => {
  const s0 = S.clean({ blobs: [{ t: "sph" }] });
  const snap = JSON.stringify(s0);
  const s1 = S.addBlob(s0, { t: "cap", a: [0, 0, 0], b: [0, 1, 0] });
  assert.strictEqual(s1.blobs.length, 2); assert.strictEqual(JSON.stringify(s0), snap);
  const s2 = S.updateBlob(s1, 1, { op: "sub", ra: 0.2 });
  assert.strictEqual(s2.blobs[1].op, "sub"); assert.strictEqual(s1.blobs[1].op, "add");
  assert.strictEqual(S.duplicateBlob(s2, 1).blobs.length, 3);
  assert.strictEqual(S.removeBlob(s2, 0).blobs.length, 1);
  assert.strictEqual(S.removeBlob(S.removeBlob(s2, 0), 0).blobs.length, 1, "nunca fica sem volumes");
  const ch = S.chain([0, 1, 0], [0, -1, 0], 1, 0.1, 0.02, 5, 40);
  assert.strictEqual(ch.length, 5);
  assert.ok(ch[0].ra > ch[4].rb, "afila");
  for (let i = 1; i < ch.length; i++) assert.ok(Math.hypot(...ch[i].a.map((v, j) => v - ch[i - 1].b[j])) < 1e-9, "segmentos encadeados");
  let big = s0;
  for (let i = 0; i < 20; i++) big = S.addChain(big, [0, 0, 0], [0, 1, 0], 1, 0.1, 0.02, 6, 0);
  assert.strictEqual(big.blobs.length, S.LIMITS.blobs);
});
