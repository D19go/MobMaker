const test = require("node:test");
const assert = require("node:assert");
const F = require("../src/free.js");
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + " != " + b);

function withParts() {
  let d = F.newDoc("Monstro");
  const ids = [];
  for (const p of ["cabeca", "cabeca", "cabeca", "tentaculo", "tentaculo", "tentaculo", "tentaculo", "tentaculo", "tentaculo"]) {
    const r = F.addPreset(d, p, [ids.length * 0.2, 1, 0]); d = r.doc; ids.push(r.id);
  }
  return { d, ids };
}

test("criatura vazia aceita qualquer quantidade de peças de qualquer categoria, sem regras de anatomia", () => {
  let d = F.newDoc();
  assert.strictEqual(d.instances.length, 0);
  for (let i = 0; i < 3; i++) d = F.addPreset(d, "cabeca").doc;
  for (let i = 0; i < 6; i++) d = F.addPreset(d, "braco").doc;
  for (let i = 0; i < 4; i++) d = F.addPreset(d, "perna").doc;
  for (let i = 0; i < 2; i++) d = F.addPreset(d, "cauda").doc;
  for (let i = 0; i < 25; i++) d = F.addPrimitive(d, "toro").doc;
  assert.strictEqual(d.instances.length, 40);
  assert.strictEqual(new Set(d.instances.map((x) => x.id)).size, 40);
  assert.strictEqual(d.instances.filter((x) => x.category === "head").length, 3);
});
test("limite de peças é um aviso, não uma falha", () => {
  let d = F.newDoc();
  for (let i = 0; i < F.LIMITS.instances; i++) d = F.addPrimitive(d, "caixa").doc;
  const r = F.add(d, {});
  assert.ok(r.error);
  assert.strictEqual(d.instances.length, 500);
});
test("transformar uma peça não toca nas outras; valores são contidos", () => {
  const { d, ids } = withParts();
  const r = F.update(d, ids[0], { transform: { position: [1, 2, 3], rotation: [0, 0, 25], scale: [0.8, 0.8, 0.8] } });
  assert.strictEqual(r.changes.length, 1);
  assert.deepStrictEqual(F.find(r.doc, ids[0]).transform.position, [1, 2, 3]);
  assert.deepStrictEqual(F.find(r.doc, ids[1]), F.find(d, ids[1]));
  const big = F.update(d, ids[0], { transform: { position: [1e9, -1e9, NaN], scale: [0, -500, "x"] } }).doc;
  const t = F.find(big, ids[0]).transform;
  assert.deepStrictEqual(t.position, [100, -100, F.find(d, ids[0]).transform.position[2]]);
  assert.deepStrictEqual(t.scale, [1, -100, 1]);
  assert.strictEqual(F.update(d, ids[0], {}).changes.length, 0, "sem mudança real, nada entra no histórico");
});
test("parâmetros de primitiva são validados e a peça continua editável", () => {
  let d = F.addPrimitive(F.newDoc(), "cilindro").doc;
  const id = d.instances[0].id;
  d = F.update(d, id, { params: { h: 99, seg: 2.6, rt: -1 } }).doc;
  const p = F.find(d, id).source.params;
  assert.strictEqual(p.h, 6); assert.strictEqual(p.seg, 3); assert.strictEqual(p.rt, 0);
  assert.strictEqual(F.find(d, id).source.prim, "cilindro");
});
test("duplicar copia com ids novos, não altera a original e leva os filhos junto", () => {
  let { d, ids } = withParts();
  d = F.reparent(d, ids[4], ids[3]).doc;
  const r = F.duplicate(d, ids[3]);
  assert.strictEqual(r.changes.length, 2);
  const copy = F.find(r.doc, r.id), orig = F.find(r.doc, ids[3]);
  assert.notStrictEqual(copy.id, orig.id);
  assert.match(copy.name, /cópia/);
  assert.deepStrictEqual(orig, F.find(d, ids[3]));
  const kid = F.children(r.doc, copy.id)[0];
  assert.ok(kid && kid.id !== ids[4]);
  assert.strictEqual(F.find(r.doc, ids[4]).parentId, ids[3]);
  copy.transform.position[0] = 5;
  assert.notStrictEqual(F.find(r.doc, ids[3]).transform.position[0], 5);
});
test("excluir leva a subárvore; ids nunca são reaproveitados", () => {
  let { d, ids } = withParts();
  d = F.reparent(d, ids[1], ids[0]).doc;
  const r = F.remove(d, ids[0]);
  assert.strictEqual(r.doc.instances.length, d.instances.length - 2);
  assert.ok(!F.find(r.doc, ids[1]));
  const again = F.addPreset(r.doc, "olho");
  assert.ok(!ids.includes(again.id));
  assert.ok(F.remove(d, "nao-existe").error);
});
test("reparentar impede ciclos e auto-vínculo", () => {
  let { d, ids } = withParts();
  d = F.reparent(d, ids[1], ids[0]).doc;
  d = F.reparent(d, ids[2], ids[1]).doc;
  assert.ok(F.reparent(d, ids[0], ids[2]).error);
  assert.ok(F.reparent(d, ids[0], ids[0]).error);
  assert.ok(F.reparent(d, ids[0], "xx").error);
  assert.strictEqual(F.reparent(d, ids[2], null).doc.instances.find((x) => x.id === ids[2]).parentId, null);
  const tr = F.tree(d);
  assert.deepStrictEqual(tr.filter((t) => t.inst.id === ids[2]).map((t) => t.depth), [2]);
});
test("desfazer e refazer restauram só o que mudou, inclusive a ordem e a exclusão com filhos", () => {
  let { d, ids } = withParts();
  d = F.reparent(d, ids[4], ids[3]).doc;
  const h = F.newHistory();
  const snap = JSON.stringify(d);
  let r = F.update(d, ids[0], { name: "Nova", transform: { position: [3, 3, 3] } }); d = r.doc; F.record(h, r.changes);
  r = F.remove(d, ids[3]); d = r.doc; F.record(h, r.changes);
  r = F.addPreset(d, "olho"); d = r.doc; F.record(h, r.changes);
  const afterAll = JSON.stringify(d);
  for (let i = 0; i < 3; i++) d = F.undo(h, d).doc;
  assert.strictEqual(JSON.stringify(d.instances), JSON.stringify(JSON.parse(snap).instances));
  assert.ok(d.counter > JSON.parse(snap).counter, "o contador de ids não volta atrás");
  assert.strictEqual(F.undo(h, d), null);
  for (let i = 0; i < 3; i++) d = F.redo(h, d).doc;
  assert.strictEqual(JSON.stringify(d.instances), JSON.stringify(JSON.parse(afterAll).instances));
  assert.strictEqual(F.redo(h, d), null);
  // nova ação limpa o refazer
  d = F.undo(h, d).doc;
  r = F.update(d, ids[0], { name: "Outra" }); F.record(h, r.changes);
  assert.strictEqual(h.redo.length, 0);
});
test("JSON: ida e volta idêntica; lixo, pais inválidos e ciclos são corrigidos", () => {
  let { d } = withParts();
  d = F.reparent(d, d.instances[1].id, d.instances[0].id).doc;
  d = F.update(d, d.instances[0].id, { color: "#112233" }).doc;
  const back = F.sanitize(F.serialize(d));
  assert.ok(back.ok);
  assert.deepStrictEqual(back.doc, d);
  assert.strictEqual(F.sanitize("{x").ok, false);
  assert.strictEqual(F.sanitize({ format: "outro", instances: [] }).ok, false);
  assert.strictEqual(F.sanitize({ format: F.FORMAT, version: 99, instances: [] }).ok, false);
  const r = F.sanitize({ format: F.FORMAT, version: 1, name: "  X ", counter: 3, instances: [
    { id: "a", source: { type: "primitive", prim: "esfera", params: { r: 99 } }, parentId: "b" },
    { id: "b", source: { type: "primitive", prim: "cubo" } },
    { id: "a", source: { type: "primitive", prim: "esfera" } },
    { id: "c", source: { type: "primitive", prim: "cone" }, parentId: "d", transform: { position: [1, 2, 3] } },
    { id: "d", source: { type: "primitive", prim: "cone" }, parentId: "c" }, 7] });
  assert.ok(r.ok);
  assert.strictEqual(r.doc.name, "X");
  assert.deepStrictEqual(r.doc.instances.map((x) => x.id), ["a", "c", "d"]);
  assert.strictEqual(r.doc.instances[0].parentId, null);
  assert.strictEqual(r.doc.instances[0].source.params.r, 3);
  assert.ok(!(r.doc.instances[1].parentId && r.doc.instances[2].parentId), "ciclo c<->d foi quebrado");
  assert.ok(r.notices.length >= 2);
});
test("peça de arquivo GLB é referenciada por id e nunca embutida", () => {
  const r = F.add(F.newDoc(), { name: "Crânio", category: "head", source: { type: "file", assetId: "cranio.glb" } });
  assert.deepStrictEqual(r.doc.instances[0].source, { type: "file", assetId: "cranio.glb" });
  assert.ok(!F.serialize(r.doc).includes("buffer"));
});
test("tentáculo: geometria finita, base na origem, ponta onde a curvatura manda, normais para fora", () => {
  for (const bend of [0, 60, -120, 300]) {
    const g = F.tentacle({ len: 1, r0: 0.1, r1: 0.02, bend, seg: 8, rings: 10 });
    assert.ok(g.positions.every(Number.isFinite));
    assert.ok(g.indices.every((i) => i >= 0 && i < g.positions.length / 3));
    const n = g.positions.length / 3;
    assert.deepStrictEqual(g.positions.slice((n - 2) * 3, (n - 1) * 3), [0, 0, 0]);
    const tip = g.positions.slice((n - 1) * 3);
    if (bend === 0) { near(tip[0], 0); near(tip[1], 1); }
    else {
      const a = bend * Math.PI / 180, R = 1 / a;
      near(tip[0], R * (1 - Math.cos(a)), 0.03); near(tip[1], R * Math.sin(a), 0.03);
    }
  }
  const g = F.tentacle({ len: 1, r0: 0.1, r1: 0.1, bend: 0, seg: 8, rings: 4 });
  // normal de cada triângulo lateral aponta para longe do eixo Y (reta)
  let out = 0, inn = 0;
  for (let t = 0; t < 4 * 8 * 6; t += 3) {
    const [a, b, c] = [g.indices[t], g.indices[t + 1], g.indices[t + 2]].map((i) => g.positions.slice(i * 3, i * 3 + 3));
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const nrm = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const cen = [(a[0] + b[0] + c[0]) / 3, 0, (a[2] + b[2] + c[2]) / 3];
    (nrm[0] * cen[0] + nrm[2] * cen[2] > 0 ? out++ : inn++);
  }
  assert.strictEqual(inn, 0, "faces viradas para dentro: " + inn);
  // tampas: base aponta para -Y, ponta para +Y
  const baseTris = g.indices.slice(4 * 8 * 6, 4 * 8 * 6 + 8 * 6);
  let capOk = 0;
  for (let t = 0; t < baseTris.length; t += 3) {
    const [a, b, c] = [baseTris[t], baseTris[t + 1], baseTris[t + 2]].map((i) => g.positions.slice(i * 3, i * 3 + 3));
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const ny = u[2] * w[0] - u[0] * w[2];
    const isBase = [a, b, c].some((p) => p[0] === 0 && p[1] === 0 && p[2] === 0);
    if (isBase ? ny < 0 : ny > 0) capOk++;
  }
  assert.strictEqual(capOk, 16, "tampas com sentido correto");
  const low = F.tentacle({ len: 1, r0: 0.1, r1: 0.02, bend: 30, seg: 8, rings: 14 }, true);
  const hi = F.tentacle({ len: 1, r0: 0.1, r1: 0.02, bend: 30, seg: 8, rings: 14 }, false);
  assert.ok(low.indices.length < hi.indices.length * 0.5);
});
test("toda primitiva e predefinição do catálogo gera uma peça válida", () => {
  let d = F.newDoc();
  F.PRIM_IDS.forEach((p) => { d = F.addPrimitive(d, p).doc; });
  F.PRESETS.forEach((p) => { d = F.addPreset(d, p.id).doc; });
  assert.strictEqual(d.instances.length, F.PRIM_IDS.length + F.PRESETS.length);
  assert.ok(F.sanitize(F.serialize(d)).ok);
  F.PRESETS.forEach((p) => assert.ok(F.CATEGORIES.some((c) => c[0] === p.category), p.id));
});
test("agrupar mantém a pose da peça e desfaz num só passo", () => {
  let d = F.newDoc();
  d = F.addPreset(d, "cabeca", [0.5, 1.2, 0.3]).doc;
  const id = d.instances[0].id;
  d = F.update(d, id, { transform: { rotation: [10, 20, 30], scale: [2, 1, 1] } }).doc;
  const before = JSON.stringify(d.instances);
  const h = F.newHistory();
  const r = F.groupSelected(d, id);
  assert.ok(!r.error);
  F.record(h, r.changes);
  const g = F.find(r.doc, r.id), c = F.find(r.doc, id);
  assert.strictEqual(g.source.type, "group");
  assert.deepStrictEqual(g.transform.position, [0.5, 1.2, 0.3]);
  assert.strictEqual(c.parentId, g.id);
  assert.deepStrictEqual(c.transform.position, [0, 0, 0]);
  assert.deepStrictEqual(c.transform.rotation, [10, 20, 30]);
  assert.deepStrictEqual(c.transform.scale, [2, 1, 1]);
  assert.ok(F.sanitize(F.serialize(r.doc)).ok, "grupo sobrevive ao JSON");
  const back = F.undo(h, r.doc).doc;
  assert.strictEqual(JSON.stringify(back.instances), before);
  const again = F.redo(h, back).doc;
  assert.strictEqual(JSON.stringify(again.instances), JSON.stringify(r.doc.instances));
});

// matriz local T·R·S com a convenção XYZ do Three.js (R = Rx·Ry·Rz)
function mat(p, r, s) {
  const [a, b, c] = r.map((v) => (v * Math.PI) / 180);
  const mul = (A, B) => A.map((_, i) => [0, 1, 2].map((j) => A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]));
  const Rx = [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
  const Ry = [[Math.cos(b), 0, Math.sin(b)], [0, 1, 0], [-Math.sin(b), 0, Math.cos(b)]];
  const Rz = [[Math.cos(c), -Math.sin(c), 0], [Math.sin(c), Math.cos(c), 0], [0, 0, 1]];
  const R = mul(mul(Rx, Ry), Rz);
  return R.map((row, i) => [...row.map((v, j) => v * s[j]), p[i]]);
}
test("espelhar: a cópia é a reflexão exata em X da original e a original não muda", () => {
  let d = F.newDoc();
  d = F.addPreset(d, "tentaculo", [0.4, 1.1, -0.2]).doc;
  const id = d.instances[0].id;
  d = F.update(d, id, { transform: { rotation: [25, -40, 70], scale: [1.5, 0.8, 1.2] } }).doc;
  const orig = JSON.stringify(F.find(d, id));
  const r = F.mirror(d, id);
  assert.ok(!r.error);
  assert.strictEqual(JSON.stringify(F.find(r.doc, id)), orig);
  const m = F.find(r.doc, r.id), o = F.find(d, id);
  assert.ok(/espelho/.test(m.name));
  const A = mat(o.transform.position, o.transform.rotation, o.transform.scale);
  const B = mat(m.transform.position, m.transform.rotation, m.transform.scale);
  const flip = [-1, 1, 1];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++)
    assert.ok(Math.abs(B[i][j] - flip[i] * A[i][j]) < 1e-3, `elemento ${i},${j}: ${B[i][j]} vs ${flip[i] * A[i][j]}`);
  const h = F.newHistory(); F.record(h, r.changes);
  assert.strictEqual(F.undo(h, r.doc).doc.instances.length, 1, "um único passo desfaz a cópia inteira");
});

test("escultura e catálogo no núcleo: criar, editar com desfazer, salvar e reabrir; entradas hostis são limpas", () => {
  const r = F.addSculpt(F.newDoc(), "criatura", [0, 0, 0]);
  assert.ok(!r.error);
  const inst = r.doc.instances[0];
  assert.strictEqual(inst.source.type, "sculpt");
  assert.ok(inst.transform.position[1] > 0.5);
  const s2 = F.sculpt.updateBlob(inst.source, 0, { a: [0.1, 1, 0] });
  const u = F.update(r.doc, inst.id, { sculpt: s2 });
  assert.deepStrictEqual(u.doc.instances[0].source.blobs[0].a, [0.1, 1, 0]);
  const h = F.newHistory(); F.record(h, u.changes);
  const back = F.undo(h, u.doc);
  assert.deepStrictEqual(back.doc.instances[0].source.blobs[0].a, inst.source.blobs[0].a);
  assert.strictEqual(F.update(r.doc, inst.id, { sculpt: inst.source }).changes.length, 0, "sem mudança, sem comando");
  const again = F.sanitize(F.serialize(u.doc));
  assert.ok(again.ok);
  assert.deepStrictEqual(again.doc.instances[0].source, u.doc.instances[0].source);
  const c = F.add(F.newDoc(), { source: { type: "catalog", slot: "head", id: "lobo", side: "X" } });
  assert.deepStrictEqual(c.doc.instances[0].source, { type: "catalog", slot: "head", id: "lobo", side: "C", base: "humano" });
  assert.ok(F.sanitize({ format: F.FORMAT, version: 1, instances: [{ id: "p1", source: { type: "primitive", prim: "esfera" } }] }).ok, "projetos antigos abrem");
  assert.strictEqual(F.sanitize({ format: F.FORMAT, version: 2, instances: [{ id: "p1", source: { type: "sculpt", blobs: [{ t: "sph", r: [1e9, 1e9, 1e9] }], res: 1e9 } }] }).doc.instances[0].source.res, F.sculpt.LIMITS.resMax);
});
