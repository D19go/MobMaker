// Malha convertida ("vol"): qualquer malha vira um volume do motor de escultura.
const test = require("node:test");
const assert = require("node:assert");
const S = require("../src/sculpt.js");

function cubeTris(cx, cy, cz, hx, hy, hz) {
  const v = [];
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) v.push([cx + dx * hx, cy + dy * hy, cz + dz * hz]);
  const idx = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  const t = [];
  idx.forEach((i) => t.push(...v[i]));
  return new Float32Array(t);
}
function sphereTris(cx, cy, cz, R, nu = 24, nv = 16) {
  const P = (u, w) => [cx + R * Math.sin(w) * Math.cos(u), cy + R * Math.cos(w), cz + R * Math.sin(w) * Math.sin(u)];
  const t = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u0 = i / nu * Math.PI * 2, u1 = (i + 1) / nu * Math.PI * 2, w0 = j / nv * Math.PI, w1 = (j + 1) / nv * Math.PI;
    const a = P(u0, w0), b = P(u1, w0), c = P(u1, w1), d = P(u0, w1);
    if (j > 0) t.push(...a, ...b, ...c);
    if (j < nv - 1) t.push(...a, ...c, ...d);
  }
  return new Float32Array(t);
}
const bounds = (m) => {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], m.positions[i + k]); mx[k] = Math.max(mx[k], m.positions[i + k]); }
  return { mn, mx };
};
function topo(m) {
  const E = new Map();
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = m.indices[t], b = m.indices[t + 1], c = m.indices[t + 2];
    [[a, b], [b, c], [c, a]].forEach(([x, y]) => { const k = x < y ? x + "_" + y : y + "_" + x; E.set(k, (E.get(k) || 0) + 1); });
  }
  let open = 0; E.forEach((v) => { if (v === 1) open++; });
  return open;
}
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b + " (±" + tol + ")");

test("conversão de uma caixa: a malha esculpida tem o tamanho e a posição da original", () => {
  const r = S.fromTriangles(cubeTris(0.3, 0.5, -0.2, 0.2, 0.4, 0.1), { cells: 40 });
  assert.ok(!r.error, r.error);
  assert.strictEqual(r.src.blobs.length, 1);
  assert.strictEqual(r.src.blobs[0].t, "vol");
  assert.strictEqual(r.info.closed, true);
  const m = S.mesh(r.src);
  assert.ok(m.vertexCount > 100 && !m.error);
  const b = bounds(m), h = r.info.cellSize, tol = h * 1.6;
  near(b.mn[0], 0.1, tol, "x min"); near(b.mx[0], 0.5, tol, "x max");
  near(b.mn[1], 0.1, tol, "y min"); near(b.mx[1], 0.9, tol, "y max");
  near(b.mn[2], -0.3, tol, "z min"); near(b.mx[2], -0.1, tol, "z max");
  assert.strictEqual(topo(m), 0, "superfície fechada");
});

test("conversão de uma esfera: raio preservado e interior sólido", () => {
  const r = S.fromTriangles(sphereTris(0, 0.4, 0, 0.3), { cells: 40 });
  assert.ok(r.info.closed);
  const m = S.mesh(r.src), c = S.compile(r.src);
  const h = r.info.cellSize;
  for (let i = 0; i < m.positions.length; i += 3 * 17) {
    const d = Math.hypot(m.positions[i], m.positions[i + 1] - 0.4, m.positions[i + 2]);
    near(d, 0.3, h * 1.2, "vértice na casca");
  }
  assert.ok(c.field(0, 0.4, 0) < -0.05, "centro bem dentro");
  assert.ok(c.field(0.8, 0.4, 0) > 0.3, "longe, fora");
  assert.strictEqual(topo(m), 0);
});

test("malha aberta (plano) vira uma casca fina em vez de sumir", () => {
  const plane = new Float32Array([-0.3, 0, -0.3, 0.3, 0, -0.3, 0.3, 0, 0.3, -0.3, 0, -0.3, 0.3, 0, 0.3, -0.3, 0, 0.3]);
  const r = S.fromTriangles(plane, { cells: 40 });
  assert.ok(!r.error);
  assert.strictEqual(r.info.closed, false);
  const m = S.mesh(r.src), b = bounds(m);
  assert.ok(m.vertexCount > 50, "tem superfície");
  assert.ok(b.mx[1] - b.mn[1] < r.info.cellSize * 3, "espessura de poucas células");
  near(b.mx[0] - b.mn[0], 0.6, r.info.cellSize * 3);
});

test("o volume convertido obedece posição, escala, rotação e espelho como qualquer volume", () => {
  const base = S.fromTriangles(cubeTris(0.5, 0, 0, 0.1, 0.1, 0.1), { cells: 32 }).src;
  const h = 0.2 / 32;
  const w0 = bounds(S.mesh(base));
  near((w0.mn[0] + w0.mx[0]) / 2, 0.5, h * 2, "centro original");
  // mover
  const moved = S.updateBlob(base, 0, { a: [base.blobs[0].a[0] + 1, 0, 0] });
  near((bounds(S.mesh(moved)).mn[0] + bounds(S.mesh(moved)).mx[0]) / 2, 1.5, h * 2, "deslocado");
  // escalar 2x em X (centro fica onde está)
  const wide = S.updateBlob(base, 0, { r: [2, 1, 1] });
  const bw = bounds(S.mesh(wide));
  near(bw.mx[0] - bw.mn[0], 0.4, h * 3, "largura dobrada");
  near(bw.mx[1] - bw.mn[1], 0.2, h * 3, "altura igual");
  // rotação de 90° em Z troca largura e altura de uma peça alongada
  const bar = S.fromTriangles(cubeTris(0, 0, 0, 0.3, 0.05, 0.05), { cells: 40 }).src;
  const rot = S.updateBlob(bar, 0, { rot: [0, 0, 90] }), br = bounds(S.mesh(rot));
  near(br.mx[1] - br.mn[1], 0.6, 0.05, "agora é vertical");
  near(br.mx[0] - br.mn[0], 0.1, 0.05);
  // espelho: a peça está em +X, aparece também em -X
  const mir = Object.assign({}, base, { mirror: true }), bm = bounds(S.mesh(mir));
  near(bm.mn[0], -0.6, h * 3, "lado espelhado"); near(bm.mx[0], 0.6, h * 3, "lado original");
});

test("conteúdo assimétrico é realmente espelhado (não só deslocado)", () => {
  // L: uma haste vertical e um pé que sai para +X; espelhado, o pé também sai para -X a partir de x oposto
  const tri = new Float32Array([...cubeTris(0.4, 0, 0, 0.05, 0.3, 0.05), ...cubeTris(0.55, -0.25, 0, 0.1, 0.05, 0.05)]);
  const src = Object.assign({}, S.fromTriangles(tri, { cells: 48 }).src, { mirror: true });
  const c = S.compile(src);
  assert.ok(c.field(0.55, -0.25, 0) < 0, "pé original em +X");
  assert.ok(c.field(-0.55, -0.25, 0) < 0, "pé espelhado em -X");
  assert.ok(c.field(0.25, -0.25, 0) > 0 || c.field(-0.25, -0.25, 0) > 0);
  assert.ok(c.field(-0.4, 0.2, 0) < 0, "haste espelhada");
  // o pé de fora fica para fora nos dois lados (não para dentro)
  assert.ok(c.field(-0.62, -0.25, 0) < 0 && c.field(-0.2, -0.25, 0) > 0);
});

test("as ferramentas de escultura continuam valendo por cima da malha convertida: somar, subtrair, cadeia, ruído", () => {
  let src = S.fromTriangles(sphereTris(0, 0.5, 0, 0.3), { cells: 36 }).src;
  const vol0 = S.mesh(src).vertexCount;
  const f0 = S.compile(src).field;
  assert.ok(f0(0, 0.5, 0) < 0);
  // buraco
  const holed = S.addBlob(src, { t: "sph", op: "sub", a: [0, 0.5, 0], r: [0.12, 0.12, 0.12], k: 0.02 });
  assert.ok(S.compile(holed).field(0, 0.5, 0) > 0, "cavidade escavada");
  assert.ok(S.compile(holed).field(0.25, 0.5, 0) < 0, "casca preservada");
  // chifre somado fora da esfera
  const horn = S.addBlob(src, { t: "cap", a: [0, 0.8, 0], b: [0, 1.2, 0], ra: 0.06, rb: 0.01, k: 0.04 });
  assert.ok(S.compile(horn).field(0, 1.0, 0) < 0 && S.compile(src).field(0, 1.0, 0) > 0);
  // tentáculo (cadeia)
  const tent = S.addChainCurve(src, [0, 0.25, 0], [0.3, -1, 0], 0.6, 0.06, 0.02, 4, 0);
  assert.strictEqual(tent.chains.length, 1);
  assert.ok(S.compile(tent).field(0.129, -0.181, 0) < 0 && S.compile(src).field(0.129, -0.181, 0) > 0, "o tentáculo sai da esfera");
  assert.ok(vol0 > 100);
  // ruído não quebra
  const noisy = Object.assign({}, src, { noise: { amp: 0.01, freq: 12, seed: 5 } });
  assert.ok(S.mesh(noisy).vertexCount > 100);
  // remover o volume convertido é permitido quando há outros
  const two = S.addBlob(src, { t: "sph", a: [1, 0, 0], r: [0.1, 0.1, 0.1] });
  assert.strictEqual(S.removeBlob(two, 0).blobs[0].t, "sph");
});

test("persistência: limpar duas vezes dá o mesmo resultado, o JSON é compacto e dados corrompidos não quebram", () => {
  const r = S.fromTriangles(sphereTris(0, 0, 0, 0.3), { cells: 40 });
  const once = S.clean(r.src), twice = S.clean(JSON.parse(JSON.stringify(once)));
  assert.deepStrictEqual(twice, once);
  const json = JSON.stringify(once);
  assert.ok(json.length < 120000, "tamanho do JSON: " + json.length);
  const m1 = S.mesh(once), m2 = S.mesh(twice);
  assert.strictEqual(m1.vertexCount, m2.vertexCount);
  // dados corrompidos: vira esfera comum, sem exceção
  const bad = JSON.parse(json);
  bad.blobs[0].vol.d = bad.blobs[0].vol.d.slice(0, 40);
  assert.strictEqual(S.clean(bad).blobs[0].t, "sph");
  const bad2 = JSON.parse(json); bad2.blobs[0].vol.n = [500, 500, 500];
  assert.strictEqual(S.clean(bad2).blobs[0].t, "sph");
  const bad3 = JSON.parse(json); bad3.blobs[0].vol.d = "###";
  assert.strictEqual(S.clean(bad3).blobs[0].t, "sph");
  const bad4 = JSON.parse(json); delete bad4.blobs[0].vol;
  assert.strictEqual(S.clean(bad4).blobs[0].t, "sph");
});

test("entradas ruins na conversão dão mensagens, não exceções", () => {
  assert.match(S.fromTriangles(new Float32Array(0)).error, /não tem triângulos/);
  assert.match(S.fromTriangles(new Float32Array([0, 0, 0, NaN, 0, 0, 0, 1, 0])).error, /inválidas/);
  assert.match(S.fromTriangles(new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0])).error, /pequena demais/);
});

test("peças muito grandes ou muito pequenas dão grade dentro do limite", () => {
  for (const sc of [0.01, 1, 50]) {
    const r = S.fromTriangles(cubeTris(0, 0, 0, sc, sc * 2, sc * 0.5), { cells: 64 });
    if (r.error) continue;
    const n = r.info.cells;
    assert.ok(n[0] * n[1] * n[2] <= 120000, "células " + n);
    assert.ok(r.src.res <= S.LIMITS.resMax);
  }
});

test("collectTriangles: matrizes aninhadas, malhas escondidas e marcadores ficam de fora, e a cor dominante é a de maior área", () => {
  const geo = (w) => ({ attributes: { position: { array: new Float32Array([0, 0, 0, w, 0, 0, 0, w, 0]), count: 3 } } });
  const mat = (r, g, b) => ({ color: { r, g, b } });
  const mk = (x, ge, ma, extra) => Object.assign({ isMesh: true, geometry: ge, material: ma, children: [], matrix: { elements: [] },
    updateMatrix() { this.matrix.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1]; } }, extra || {});
  const big = mk(1, geo(2), mat(1, 0, 0)), small = mk(5, geo(0.5), mat(0, 1, 0)), hidden = mk(9, geo(1), mat(0, 0, 1), { visible: false });
  const marker = mk(7, geo(1), mat(0, 0, 1), { userData: { placeholder: true } });
  const parent = { children: [big], matrix: { elements: [] }, updateMatrix() { this.matrix.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, 0, 1]; } };
  const r = S.collectTriangles([parent, small, hidden, marker]);
  assert.strictEqual(r.meshes, 2);
  assert.strictEqual(r.tri.length, 18);
  assert.strictEqual(r.tri[0], 11, "posição do pai somada à do filho");
  assert.strictEqual(r.tri[9], 5);
  assert.strictEqual(r.color, "#ff0000");
});
