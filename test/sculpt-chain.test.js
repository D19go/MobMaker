"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../src/sculpt.js");

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function mk(n, len, extra) {
  const pts = [];
  for (let i = 0; i < n; i++) pts.push({ p: [0, 1 - i * len, 0], r: 0.1 - i * 0.005, lock: false });
  return S.cleanChain(Object.assign({ pts }, extra || {}));
}
function zig(n, len, lockIdx) {
  const pts = [];
  for (let i = 0; i < n; i++) pts.push({ p: [(i % 2 ? 0.08 : -0.08) * len / 0.2, 1 - i * len * 0.85, 0], r: 0.08, lock: lockIdx.includes(i) });
  return S.cleanChain({ pts });
}
function lens(c) { return S.restLengths(c.pts); }
function maxLenErr(a, b) { const x = lens(a), y = lens(b); return Math.max.apply(null, x.map((v, i) => Math.abs(v - y[i]))); }
let seed = 12345;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

test("mover um ponto livre: comprimentos preservados e vizinhos seguem (incl. base)", () => {
  for (const n of [2, 3, 5, 8, 16]) for (const len of [0.05, 0.2, 0.6]) {
    const c = mk(n, len), m = Math.floor(n / 2);
    const t = [c.pts[m].p[0] + 0.3, c.pts[m].p[1] + 0.1, c.pts[m].p[2] - 0.2];
    const r = S.chainMove(c, m, t);
    assert.ok(dist(r.pts[m].p, t) < 1e-5);
    assert.ok(maxLenErr(c, r) < 1e-4, "comprimentos n=" + n);
    if (m > 0) assert.ok(dist(r.pts[m - 1].p, c.pts[m - 1].p) > 1e-3, "base não seguiu");
    if (m < n - 1) assert.ok(dist(r.pts[m + 1].p, c.pts[m + 1].p) > 1e-3, "ponta não seguiu");
  }
});

test("propagação progressiva, não translação uniforme", () => {
  const c = mk(8, 0.2), t = [0.5, c.pts[7].p[1], 0];
  const r = S.chainMove(c, 7, t);
  const disp = r.pts.map((q, i) => dist(q.p, c.pts[i].p));
  for (let i = 1; i < 8; i++) assert.ok(disp[i] >= disp[i - 1] - 1e-6, "deslocamento deve crescer até a ponta");
  assert.ok(disp[7] - disp[0] > 0.2, "não é translação uniforme");
  // curvatura contínua: nenhum trecho dobra de forma abrupta (ângulo entre trechos consecutivos < 90°)
  for (let i = 1; i < 7; i++) {
    const a = r.pts[i].p.map((v, k) => v - r.pts[i - 1].p[k]), b = r.pts[i + 1].p.map((v, k) => v - r.pts[i].p[k]);
    const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
    assert.ok(cos > 0, "dobra abrupta no ponto " + i);
  }
});

test("trava fica fixa, outros pontos se ajustam respeitando-a", () => {
  const c = zig(8, 0.2, [4]);
  const r = S.chainMoveSmooth(c, 7, [0.6, 0.2, 0.3]);
  assert.deepStrictEqual(r.pts[4].p, c.pts[4].p, "âncora moveu");
  assert.ok(maxLenErr(c, r) < 1e-4);
  const reach = lens(c).slice(4, 7).reduce((a, b) => a + b, 0);
  assert.ok(dist(r.pts[4].p, r.pts[7].p) <= reach + 1e-6);
  assert.ok(dist(r.pts[7].p, c.pts[7].p) > 0.05, "ponta não seguiu o arrasto");
  // pontos antes da trava (base) não são tocados
  for (let i = 0; i < 4; i++) assert.deepStrictEqual(r.pts[i].p, c.pts[i].p);
  // arrastar a trava não faz nada
  assert.deepStrictEqual(S.chainMove(c, 4, [1, 1, 1]).pts.map(q => q.p), c.pts.map(q => q.p));
});

test("trava entre o ponto arrastado e a base: base segue até a trava, ponta fica", () => {
  const c = zig(8, 0.2, [0, 6]);
  const r = S.chainMoveSmooth(c, 3, [0.1, c.pts[3].p[1] + 0.05, 0.08]);
  assert.deepStrictEqual(r.pts[0].p, c.pts[0].p);
  assert.deepStrictEqual(r.pts[6].p, c.pts[6].p);
  assert.deepStrictEqual(r.pts[7].p, c.pts[7].p);
  assert.ok(maxLenErr(c, r) < 1e-4, "comprimentos com duas travas");
  assert.ok(dist(r.pts[3].p, c.pts[3].p) > 0.02, "ponto não se moveu");
});

test("alvo fora de alcance da âncora é limitado, sem estourar comprimentos", () => {
  const c = zig(5, 0.2, [0]);
  const r = S.chainMoveSmooth(c, 4, [5, 5, 5]);
  assert.ok(maxLenErr(c, r) < 1e-4);
  assert.ok(dist(r.pts[0].p, r.pts[4].p) <= lens(c).reduce((a, b) => a + b, 0) + 1e-4);
});

test("destravar não move nada e volta a seguir", () => {
  let src = S.clean({ chains: [mk(6, 0.2)] });
  src = S.setChainLock(src, 0, 2, true);
  const before = JSON.stringify(src.chains[0].pts.map(q => q.p));
  const un = S.setChainLock(src, 0, 2, false);
  assert.strictEqual(JSON.stringify(un.chains[0].pts.map(q => q.p)), before, "pulo ao destravar");
  const moved = S.moveChainPoint(un, 0, 5, [0.4, 0.2, 0]);
  assert.ok(dist(moved.chains[0].pts[2].p, un.chains[0].pts[2].p) > 1e-3, "ponto destravado não seguiu");
  const moved2 = S.moveChainPoint(src, 0, 5, [0.4, 0.2, 0]);
  assert.deepStrictEqual(moved2.chains[0].pts[2].p, src.chains[0].pts[2].p);
});

test("rotação propaga posição e orientação rigidamente, trava continua fixa", () => {
  const c = mk(6, 0.2), a = Math.PI / 4, q = [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
  const r = S.chainRotate(c, 1, q);
  assert.deepStrictEqual(r.pts[0].p, c.pts[0].p);
  assert.deepStrictEqual(r.pts[1].p, c.pts[1].p);
  assert.ok(maxLenErr(c, r) < 1e-4);
  for (let i = 2; i < 6; i++) assert.ok(Math.abs(dist(r.pts[i].p, c.pts[1].p) - dist(c.pts[i].p, c.pts[1].p)) < 1e-4);
  const dir = r.pts[2].p.map((v, k) => v - r.pts[1].p[k]);
  assert.ok(Math.abs(Math.atan2(dir[0], -dir[1])) > 0.7, "orientação do trecho não girou");
  const c2 = zig(6, 0.2, [4]);
  const r2 = S.chainRotate(c2, 1, q);
  assert.deepStrictEqual(r2.pts[4].p, c2.pts[4].p);
  assert.ok(maxLenErr(c2, r2) < 1e-4);
});

test("aleatório: muitas sequências mantêm comprimentos e travas, sem NaN", () => {
  for (let trial = 0; trial < 60; trial++) {
    const n = 2 + Math.floor(rnd() * 15), len = 0.05 + rnd() * 0.5;
    const lk = []; for (let i = 0; i < n; i++) if (n > 3 && rnd() < 0.25) lk.push(i);
    let c = zig(n, len, lk);
    const base = c;
    for (let s = 0; s < 12; s++) {
      const m = Math.floor(rnd() * n);
      if (rnd() < 0.7) c = S.chainMoveSmooth(c, m, c.pts[m].p.map(v => v + (rnd() - 0.5) * 0.8));
      else { const a = rnd() * 2, ax = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], l = Math.hypot(...ax) || 1; c = S.chainRotate(c, m, [ax[0] / l * Math.sin(a / 2), ax[1] / l * Math.sin(a / 2), ax[2] / l * Math.sin(a / 2), Math.cos(a / 2)]); }
      c.pts.forEach(q => q.p.forEach(v => assert.ok(isFinite(v))));
      c.pts.forEach((q, i) => { if (base.pts[i].lock) assert.deepStrictEqual(q.p, base.pts[i].p); });
      // com várias travas e alvos de arrasto, tolera pequena folga; sem trava no span deve ser exato
      assert.ok(maxLenErr(base, c) < 1e-3, "comprimento driftou trial " + trial + " " + maxLenErr(base, c));
    }
  }
});

test("arrasto contínuo (quadro a quadro, mesmo passando o cursor pelo corpo da cadeia) é sem saltos", () => {
  const c = mk(10, 0.15);
  let cur = S.chainMoveSmooth(c, 9, [0, -0.2, 0]), worst = 0;
  for (let s = 0; s <= 100; s++) {
    const t = [Math.sin(s / 15) * 0.8, -0.5 + Math.cos(s / 15) * 0.3, s / 200];
    const r = S.chainMoveSmooth(cur, 9, t);
    r.pts.forEach((q, i) => { worst = Math.max(worst, dist(q.p, cur.pts[i].p)); });
    assert.ok(maxLenErr(c, r) < 1e-4);
    cur = r;
  }
  assert.ok(worst < 0.12, "salto de " + worst);
});

test("modo esticar: só o ponto se move", () => {
  const c = mk(5, 0.2, { free: true }), r = S.chainMove(c, 2, [0.5, 0, 0]);
  r.pts.forEach((q, i) => { if (i !== 2) assert.deepStrictEqual(q.p, c.pts[i].p); });
  assert.deepStrictEqual(r.pts[2].p, [0.5, 0, 0]);
});

test("malha de cadeia: fechada, contínua, finita após movimentos; inserir/remover ponto", () => {
  let src = S.clean({ blobs: [{ t: "sph", r: [0.3, 0.3, 0.3] }], chains: [], res: 40 });
  src = S.addChainCurve(src, [0, 0.2, 0], [1, 0, 0], 1.0, 0.12, 0.03, 6, 30);
  assert.strictEqual(src.chains.length, 1);
  src = S.setChainLock(src, 0, 3, true);
  for (let i = 0; i < 6; i++) src = S.moveChainPoint(src, 0, 6, [0.8 + rnd() * 0.3, rnd() * 0.5 - 0.1, rnd() * 0.6 - 0.3]);
  src = S.insertChainPoint(src, 0, 2);
  assert.strictEqual(src.chains[0].pts.length, 8);
  src = S.removeChainPoint(src, 0, 2);
  assert.strictEqual(src.chains[0].pts.length, 7);
  const g = S.mesh(src, { res: 44 });
  assert.ok(g.positions.length > 300);
  for (const v of g.positions) assert.ok(isFinite(v));
  // arestas abertas = 0
  const e = new Map();
  for (let i = 0; i < g.indices.length; i += 3) for (let k = 0; k < 3; k++) { const a = g.indices[i + k], b = g.indices[i + (k + 1) % 3], key = a < b ? a + "_" + b : b + "_" + a; e.set(key, (e.get(key) || 0) + 1); }
  let open = 0; e.forEach(v => { if (v === 1) open++; });
  assert.strictEqual(open, 0, "arestas abertas");
});

test("espelho espelha cadeias; legado com cápsulas continua válido", () => {
  const src = S.clean({ blobs: [{ t: "sph", r: [0.2, 0.2, 0.2] }], chains: [S.chainSpec([0.3, 0, 0], [1, 0, 0], 0.6, 0.1, 0.03, 4, 0, 0.01)], mirror: true, res: 40 });
  const g = S.mesh(src, { res: 40 });
  let mn = 1e9, mx = -1e9;
  for (let i = 0; i < g.positions.length; i += 3) { mn = Math.min(mn, g.positions[i]); mx = Math.max(mx, g.positions[i]); }
  assert.ok(Math.abs(mn + mx) < 0.06, "assimetria " + (mn + mx));
  const leg = S.clean({ blobs: S.chain([0, 0, 0], [1, 0, 0], 1, 0.1, 0.02, 4, 0) });
  assert.strictEqual(leg.chains.length, 0);
  assert.ok(S.mesh(leg, { res: 30 }).positions.length > 100);
});
