// Vínculos entre pontos (juntar / travar): o filho segue o pai, sem mudar a forma da cadeia.
const test = require("node:test");
const assert = require("node:assert");
const S = require("../src/sculpt.js");

const near = (a, b, tol = 1e-5, msg = "") => assert.ok(Math.abs(a - b) <= tol, msg + " " + a + " vs " + b);
const v3 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
// polvo de teste: esfera no centro e um tentáculo cuja base está longe dela
function octo() {
  return S.clean({
    blobs: [{ t: "sph", a: [0, 0.5, 0], r: [0.3, 0.3, 0.3] }],
    chains: [{ op: "add", pts: [{ p: [0.1, 0.2, 0], r: 0.05 }, { p: [0.4, -0.2, 0.1], r: 0.04 }, { p: [0.7, -0.5, 0.2], r: 0.03 }] }],
  });
}
const B = { b: 0 }, T0 = { c: 0, k: 0 }, T2 = { c: 0, k: 2 };

test("trava: a base do tentáculo é levada ao centro da esfera e segue quando ela se move", () => {
  const src = S.addLink(octo(), B, T0, "trava");
  assert.strictEqual(src.links.length, 1);
  near(v3(src.chains[0].pts[0].p, [0, 0.5, 0]), 0, 1e-6, "base encaixada no centro");
  const moved = S.linkResolve(S.updateBlob(src, 0, { a: [1, 0.5, -0.2] }), B);
  near(v3(moved.chains[0].pts[0].p, [1, 0.5, -0.2]), 0, 1e-6, "base seguiu a esfera");
  // a cadeia inteira foi transladada: a forma (distâncias entre pontos) não muda
  const before = src.chains[0].pts, after = moved.chains[0].pts;
  for (let i = 0; i < 2; i++) near(v3(after[i + 1].p, after[i].p), v3(before[i + 1].p, before[i].p), 1e-5, "comprimento do trecho " + i);
});

test("junta: mantém a distância atual; ao mover o pai, o filho anda com a mesma distância", () => {
  const src = S.addLink(octo(), B, T0, "junta");
  const off = src.links[0].off;
  near(v3(off, [0, 0, 0]), v3([0.1, 0.2, 0], [0, 0.5, 0]), 1e-5, "offset guardado");
  const moved = S.linkResolve(S.updateBlob(src, 0, { a: [-0.5, 1, 0.3] }), B);
  near(v3(moved.chains[0].pts[0].p, [-0.5, 1, 0.3]), v3(off, [0, 0, 0]), 1e-5, "distância preservada");
  assert.ok(Math.abs(moved.chains[0].pts[0].p[0] - (-0.5 + off[0])) < 1e-5);
});

test("mover o filho atualiza a distância guardada, sem mexer no pai", () => {
  const src = S.addLink(octo(), B, T0, "junta");
  const pushed = S.linkResolve(S.moveChainPoint(src, 0, 0, [0.3, 0.9, 0]), T0);
  assert.deepStrictEqual(pushed.blobs[0].a, [0, 0.5, 0], "pai parado");
  const off = pushed.links[0].off;
  near(off[0], 0.3, 1e-5); near(off[1], 0.4, 1e-5); near(off[2], 0, 1e-5);
});

test("mover o pai sem nenhum vínculo não altera nada (volumes e cadeias independentes)", () => {
  const src = octo();
  const moved = S.updateBlob(src, 0, { a: [2, 0, 0] });
  assert.deepStrictEqual(moved.chains[0].pts, src.chains[0].pts);
});

test("regras: um filho só tem um pai; sem ciclos; não liga um ponto a si mesmo", () => {
  let src = octo();
  src = S.addBlob(src, { t: "sph", a: [-1, 0, 0], r: [0.2, 0.2, 0.2] });
  src = S.addLink(src, B, T0, "junta");
  const again = S.addLink(src, { b: 1 }, T0, "junta");
  assert.strictEqual(again.links.length, 1, "o ponto já tem pai");
  const self = S.addLink(src, B, B, "junta");
  assert.strictEqual(self.links.length, 1);
  // ciclo: o pai da esfera 1 não pode ser a base do tentáculo que já segue a esfera 0
  const cyc = S.addLink(src, T0, { b: 0 }, "junta");
  assert.strictEqual(cyc.links.length, 1, "ciclo recusado");
  // cadeia de três: ponta segue base, base segue esfera
  const chain3 = S.addLink(S.addLink(src, { b: 1 }, { c: 0, k: 2 }, "junta"), T0, { b: 1 }, "junta");
  assert.strictEqual(chain3.links.length, 3, "esfera 0 -> base -> esfera 1 -> ponta: nenhum ciclo");
});

test("propagação em cadeia (esfera -> base -> ponta) chega até a ponta", () => {
  let src = octo();
  src = S.addBlob(src, { t: "sph", a: [-1, 0, 0], r: [0.2, 0.2, 0.2] });
  src = S.addLink(src, { b: 1 }, B, "junta");       // esfera 0 segue esfera 1
  src = S.addLink(src, B, T2, "junta");              // ponta segue esfera 0
  const moved = S.linkResolve(S.updateBlob(src, 1, { a: [-2, 0.3, 0] }), { b: 1 });
  // esfera 0 segue a esfera 1 com o deslocamento que tinha: (1, 0.5, 0)
  near(v3(moved.blobs[0].a, [-1, 0.8, 0]), 0, 1e-5, "esfera 0 acompanhou a esfera 1");
  // a ponta segue a esfera 0 com o deslocamento que tinha na ligação
  const tipOff = [src.chains[0].pts[2].p[0] - src.blobs[0].a[0], src.chains[0].pts[2].p[1] - src.blobs[0].a[1], src.chains[0].pts[2].p[2] - src.blobs[0].a[2]];
  near(v3(moved.chains[0].pts[2].p, [moved.blobs[0].a[0] + tipOff[0], moved.blobs[0].a[1] + tipOff[1], moved.blobs[0].a[2] + tipOff[2]]), 0, 1e-5, "ponta acompanhou");
});

test("remover volume ou ponto remapeia vínculos e apaga os que apontavam para o removido", () => {
  let src = octo();
  src = S.addBlob(src, { t: "sph", a: [-1, 0, 0], r: [0.2, 0.2, 0.2] });       // volume 1
  src = S.addLink(src, { b: 1 }, T0, "junta");                                  // base segue volume 1
  const noVol0 = S.removeBlob(src, 0);
  assert.strictEqual(noVol0.links.length, 1);
  assert.deepStrictEqual(noVol0.links[0].p, { b: 0 }, "o volume 1 virou 0");
  const noVol1 = S.removeBlob(src, 1);
  assert.strictEqual(noVol1.links.length, 0, "vínculo com o volume removido foi apagado");
});

test("remover e inserir pontos da cadeia remapeia os índices", () => {
  let src = octo();
  src = S.addLink(src, B, T2, "junta");                   // ponta (k=2) segue o volume
  const ins = S.insertChainPoint(src, 0, 0);               // novo ponto em k=1: a ponta vira k=3
  assert.deepStrictEqual(ins.links[0].c, { c: 0, k: 3 });
  const rem = S.removeChainPoint(ins, 0, 1);               // remove o novo: a ponta volta para k=2
  assert.deepStrictEqual(rem.links[0].c, { c: 0, k: 2 });
  const gone = S.removeChainPoint(src, 0, 2);              // remove a própria ponta: vínculo some
  assert.strictEqual(gone.links.length, 0);
});

test("remover cadeia apaga vínculos dela e corrige a cadeia seguinte", () => {
  let src = S.clean({
    blobs: [{ t: "sph", a: [0, 0, 0], r: [0.3, 0.3, 0.3] }],
    chains: [
      { op: "add", pts: [{ p: [0.2, 0, 0], r: 0.05 }, { p: [0.5, 0, 0], r: 0.04 }] },
      { op: "add", pts: [{ p: [0, 0.3, 0], r: 0.05 }, { p: [0, 0.6, 0], r: 0.04 }] },
    ],
  });
  src = S.addLink(src, B, { c: 1, k: 0 }, "trava");   // cadeia 1 segue o volume
  const r = S.removeChain(src, 0);
  assert.strictEqual(r.links.length, 1);
  assert.deepStrictEqual(r.links[0].c, { c: 0, k: 0 }, "a cadeia 2 virou 1 (índice 0)");
  assert.strictEqual(S.removeChain(src, 1).links.length, 0);
});

test("dados corrompidos de vínculos são descartados sem exceção", () => {
  const json = JSON.parse(JSON.stringify(S.addLink(octo(), B, T0, "trava")));
  json.links.push({ p: { b: 99 }, c: { b: 0 }, off: [0, 0, 0] });
  json.links.push({ p: B, c: T0, off: ["x", NaN, 1e9] });
  json.links.push(null);
  json.links.push({ p: B, c: T0 });
  const c = S.clean(json);
  assert.ok(c.links.length <= 2);
  assert.ok(c.links.every((l) => Number.isFinite(l.off[0]) && Math.abs(l.off[0]) <= 40));
  const again = S.clean(JSON.parse(JSON.stringify(c)));
  assert.deepStrictEqual(again.links, c.links, "salvar e carregar dá o mesmo resultado");
});

test("a forma continua correta depois de vínculos: o campo acompanha o tentáculo", () => {
  let src = S.addLink(octo(), B, T0, "trava");
  src = S.linkResolve(S.updateBlob(src, 0, { a: [1, 0.5, 0] }), B);
  const f = S.compile(src).field;
  assert.ok(f(1, 0.5, 0) < 0, "centro da esfera no novo lugar");
  assert.ok(f(0, 0.5, 0) > 0, "lugar antigo vazio");
  const tip = src.chains[0].pts[0].p;
  assert.ok(S.compile(src).field(tip[0], tip[1], tip[2]) < 0, "base do tentáculo dentro da esfera");
});

test("linkableRefs lista volumes e todos os pontos de cadeia", () => {
  const refs = S.linkableRefs(octo());
  assert.strictEqual(refs.length, 1 + 3);
  assert.strictEqual(refs[0].label, "Volume 1 · centro");
  assert.strictEqual(refs[1].label, "Cadeia 1 · ponto 1 (base)");
});
