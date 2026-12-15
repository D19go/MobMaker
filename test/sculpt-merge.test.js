// Mesclar: dois pontos de cadeia viram um só (função própria, separada de juntar/travar).
const test = require("node:test");
const assert = require("node:assert");
const S = require("../src/sculpt.js");

const ch = (x0, n) => ({ op: "add", k: 0.01, free: false, pts: Array.from({ length: n }, (_, i) => ({ p: [x0 + i * 0.1, 0, 0], r: 0.05, lock: false })) });
const base = (chains, links) => S.clean({ blobs: [], chains: chains, links: links || [], res: 36 });

test("mesclar entre duas cadeias: o ponto de origem some e o destino fica no lugar", () => {
  const src = base([ch(0, 3), ch(1, 3)]);
  const m = S.mergePoints(src, { c: 0, k: 1 }, { c: 1, k: 1 });
  assert.ok(!m.error, m.error);
  assert.strictEqual(m.chains[0].pts.length, 2);
  assert.strictEqual(m.chains[1].pts.length, 3);
  assert.deepStrictEqual(m.chains[1].pts[1].p, src.chains[1].pts[1].p, "destino não se move");
  assert.deepStrictEqual(S.mergedRef({ c: 0, k: 1 }, { c: 1, k: 1 }), { c: 1, k: 1 });
});

test("ligações que apontavam para o ponto que some passam a apontar para o destino", () => {
  // o ponto (0,2) segue o ponto (1,1); mesclar (0,1) em (1,1) não deve perder essa ligação
  const src = base([ch(0, 3), ch(1, 3)], [{ p: { c: 1, k: 1 }, c: { c: 0, k: 2 }, off: [0, 0, 0] }]);
  const m = S.mergePoints(src, { c: 0, k: 1 }, { c: 1, k: 1 });
  assert.ok(!m.error, m.error);
  assert.strictEqual(m.links.length, 1);
  assert.deepStrictEqual(m.links[0].c, { c: 0, k: 1 }, "filho foi reindexado após a remoção");
  assert.deepStrictEqual(m.links[0].p, { c: 1, k: 1 });
});

test("ligação entre os dois pontos some (sem ciclo nem laço)", () => {
  const src = base([ch(0, 3), ch(1, 3)], [{ p: { c: 0, k: 1 }, c: { c: 1, k: 1 }, off: [0, 0, 0] }]);
  const m = S.mergePoints(src, { c: 0, k: 1 }, { c: 1, k: 1 });
  assert.ok(!m.error, m.error);
  assert.strictEqual(m.links.length, 0);
});

test("mesma cadeia: o índice do destino acompanha a remoção", () => {
  const src = base([ch(0, 3)]);
  const m = S.mergePoints(src, { c: 0, k: 0 }, { c: 0, k: 2 });
  assert.ok(!m.error, m.error);
  assert.strictEqual(m.chains[0].pts.length, 2);
  assert.deepStrictEqual(S.mergedRef({ c: 0, k: 0 }, { c: 0, k: 2 }), { c: 0, k: 1 });
  assert.deepStrictEqual(m.chains[0].pts[1].p, src.chains[0].pts[2].p);
});

test("recusa: cadeia no mínimo, dois pais, volume, mesmo ponto e ponto inexistente", () => {
  const short = base([ch(0, 2), ch(1, 3)]);
  assert.ok(S.mergePoints(short, { c: 0, k: 0 }, { c: 1, k: 1 }).error, "cadeia com 2 pontos não pode perder um");
  const two = base([ch(0, 3), ch(1, 3)], [
    { p: { c: 1, k: 0 }, c: { c: 0, k: 1 }, off: [0, 0, 0] },
    { p: { c: 1, k: 0 }, c: { c: 1, k: 1 }, off: [0, 0, 0] },
  ]);
  assert.ok(S.mergePoints(two, { c: 0, k: 1 }, { c: 1, k: 1 }).error, "dois pontos que já seguem outros não se mesclam");
  const withBlob = S.clean({ blobs: [{ t: "sph", r: [0.2, 0.2, 0.2], k: 0.05 }], chains: [ch(0, 3)], res: 36 });
  assert.ok(S.mergePoints(withBlob, { b: 0 }, { c: 0, k: 1 }).error, "volume não é ponto de cadeia");
  const src = base([ch(0, 3)]);
  assert.ok(S.mergePoints(src, { c: 0, k: 1 }, { c: 0, k: 1 }).error, "mesmo ponto");
  assert.ok(S.mergePoints(src, { c: 0, k: 1 }, { c: 0, k: 9 }).error, "ponto inexistente");
});
