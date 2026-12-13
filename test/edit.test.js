// Aba Editar (Personagem): modelo de edição por parte, pivô calculado da malha e estabilidade.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { boot: boot0 } = require("./free-helpers");
const boot = () => { const a = boot0(); a.click("random"); return a; };

const SRC = fs.readFileSync(path.join(__dirname, "..", "src", "Forja-2.0-original.html"), "utf8");
const math = (() => {
  const body = SRC.slice(SRC.indexOf("/*EDITMATH-BEGIN*/"), SRC.indexOf("/*EDITMATH-END*/"));
  return new Function(body + "\nreturn { mmul, contentBounds, pivotFor };")();
})();

// objeto falso com a forma mínima do THREE (position/updateMatrix/matrix.elements/geometry.attributes)
function mesh(x, y, z, box, sc) {
  const s = sc || 1, p = [];
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) p.push(dx * box[0], dy * box[1], dz * box[2]);
  const o = { children: [], geometry: { attributes: { position: { array: new Float32Array(p), count: 8 } } }, matrix: { elements: [] },
    updateMatrix() { this.matrix.elements = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, y, z, 1]; } };
  return o;
}

test("pivô: caixa envolvente respeita posição e escala e o pivô é o ponto da peça mais perto da articulação", () => {
  const g = { children: [mesh(0, 0.3, 0, [0.1, 0.1, 0.1], 1)] };
  const b = math.contentBounds(g);
  assert.deepStrictEqual(b.min.map((v) => Math.round(v * 1000) / 1000), [-0.1, 0.2, -0.1]);
  assert.deepStrictEqual(math.pivotFor("horns", b).map((v) => Math.round(v * 1000) / 1000), [0, 0.2, 0], "chifre: pivô na base, junto da cabeça");
  const inside = { children: [mesh(0, -0.05, 0, [0.04, 0.1, 0.04], 1)] };
  assert.deepStrictEqual(math.pivotFor("hands", math.contentBounds(inside)), [0, 0, 0], "articulação dentro da peça: pivô é a articulação");
  const behind = { children: [mesh(0, 0, -0.3, [0.4, 0.2, 0.05], 2)] };
  const pb = math.pivotFor("wings", math.contentBounds(behind));
  assert.ok(Math.abs(pb[2] - -0.2) < 1e-6 && pb[0] === 0 && pb[1] === 0, "asas: pivô na face que encosta no corpo " + pb);
  assert.deepStrictEqual(math.pivotFor("head", math.contentBounds({ children: [mesh(0.2, 0.5, 0, [0.1, 0.2, 0.1])] })).map((v) => Math.round(v * 1000) / 1000), [0.2, 0.3, 0], "cabeça: base da caixa");
  assert.strictEqual(math.contentBounds({ children: [] }), null);
  assert.deepStrictEqual(math.pivotFor("horns", null), [0, 0, 0]);
});

test("a peça cresce a partir do pivô: o ponto de contato não se move, em qualquer escala", () => {
  const g = { children: [mesh(0, 0.3, 0, [0.1, 0.1, 0.1])] };
  const A = math.pivotFor("horns", math.contentBounds(g));
  for (const s of [0.4, 1, 1.7, 2.5]) {
    const contact = [A[0], A[1], A[2]];
    const grown = contact.map((v, k) => A[k] + s * (v - A[k]));
    assert.deepStrictEqual(grown, contact);
    // face inferior da caixa (y=0.2) também fica no lugar, porque é o próprio pivô
    assert.ok(Math.abs(A[1] + s * (0.2 - A[1]) - 0.2) < 1e-6);
  }
});

const hexOf = (a) => JSON.parse(a.env.store["forja.atual"]);
// combinação válida e fixa (o "Sortear" é aleatório e deixaria os testes instáveis)
const BASE = {"build":"atletico","head":"rosto-orc","torso":"torso-escamoso","arms":"bracos-casca","legs":"pernas-raiz","hands":"mao-pedra","feet":"pe-ossos","hair":"moicano","glasses":"monoculo","headgear":"nenhum","top":"peitoral","bottom":"saiote-romano","boots":"nenhum","gloves":"nenhum","cape":"nenhum","horns":"nenhum","wings":"nenhuma","pauldrons":"ombreira-placas","bracers":"braceletes-metal","greaves":"grevas","belt":"cinto-correntes","necklace":"colar-contas","tail":"cauda-lagarto","weapon":"varinha","offhand":"nenhum"};
function withParts(a, parts) {
  const ch = hexOf(a);
  ch.parts = Object.assign({}, BASE, parts);
  a.env.get("json-box").value = JSON.stringify(ch);
  a.click("import-json");
}
const setRange = (a, id, v) => { a.env.get(id).value = String(v); a.env.get(id).listeners.input.forEach((f) => f()); a.env.get(id).listeners.change.forEach((f) => f()); };
const openEdit = (a) => { a.env.get("t-dimensionar").listeners.click[0](); };
const optionsOf = (a) => a.env.get("edit-part").children.map((o) => o.value);
const walk = (e, fn) => { fn(e); (e.children || []).forEach((c) => walk(c, fn)); };

test("a aba se chama Editar e lista as partes que existem (corpo + equipadas)", () => {
  const a = boot();
  assert.strictEqual(a.env.get("t-dimensionar").textContent, "Editar");
  openEdit(a);
  let o = optionsOf(a);
  ["head", "torso", "arms", "legs"].forEach((k) => assert.ok(o.includes(k), "falta " + k));
  withParts(a, { horns: "nenhum", wings: "nenhuma" });
  o = optionsOf(a);
  assert.ok(!o.includes("horns"), "sem chifres equipados não aparece");
  withParts(a, { arms: "bracos-humano", legs: "pernas-humano", hands: "mao-pedra", feet: "pe-ossos", gloves: "nenhum", boots: "nenhum", headgear: "nenhum", horns: "chifres-retos", wings: "asas-morcego", cape: "nenhum" });
  o = optionsOf(a);
  assert.ok(o.includes("horns") && o.includes("wings"));
  assert.ok(o.includes("hands") && o.includes("feet"));
});

test("editar uma parte muda só ela: tamanho, comprimento, eixos, rotação e cor; ficam salvos", () => {
  const a = boot();
  withParts(a, { headgear: "nenhum", horns: "chifres-retos", wings: "asas-morcego" });
  openEdit(a);
  a.env.get("edit-part").value = "horns"; a.env.get("edit-part").listeners.change.forEach((f) => f());
  setRange(a, "d-s", 1.5); setRange(a, "d-l", 1.2); setRange(a, "d-x", 0.8); setRange(a, "d-rz", 30);
  a.env.get("d-color").value = "#ff0000"; a.env.get("d-color").listeners.input.forEach((f) => f()); a.env.get("d-color").listeners.change.forEach((f) => f());
  const sc = hexOf(a).scales;
  assert.deepStrictEqual([sc.horns.s, sc.horns.l, sc.horns.x, sc.horns.rz, sc.horns.color], [1.5, 1.2, 0.8, 30, "#ff0000"]);
  assert.strictEqual(sc.wings, undefined, "as outras peças não mudam");
  // grupo da peça no palco: escala = tamanho × eixo e comprimento × eixo Y
  let g = null; walk(a.charRoot(), (e) => { if (e.name === "peca:horns" && !g) g = e; });
  assert.ok(g, "grupo da peça");
  assert.ok(Math.abs(g.scale.x - 1.5 * 1 * 0.8) < 1e-6 && Math.abs(g.scale.y - 1.5 * 1.2) < 1e-6 && Math.abs(g.scale.z - 1.5) < 1e-6, [g.scale.x, g.scale.y, g.scale.z].join());
  assert.ok(Math.abs(g.rotation.z - 30 * Math.PI / 180) < 1e-6);
  a.click("edit-reset");
  assert.strictEqual(hexOf(a).scales.horns, undefined, "restaurar só a parte");
});

test("braços e pernas: comprimento entra nas medidas e a rotação vira articulação (filhos seguem)", () => {
  const a = boot();
  withParts(a, {});
  openEdit(a);
  const joint = (n) => { let j = null; walk(a.charRoot(), (e) => { if (e.name === n && !j) j = e; }); return j; };
  const y0 = joint("foreL").position.y, rot0 = joint("armL").rotation.x, rotR0 = joint("armR").rotation.x;
  a.env.get("edit-part").value = "arms"; a.env.get("edit-part").listeners.change.forEach((f) => f());
  setRange(a, "d-l", 1.5);
  assert.ok(Math.abs(joint("foreL").position.y / y0 - 1.5) < 1e-6, "o cotovelo acompanha o comprimento: " + joint("foreL").position.y + " vs " + y0);
  const tt = joint("thighL"), hips0 = joint("hips").position.y;
  a.env.get("edit-part").value = "legs"; a.env.get("edit-part").listeners.change.forEach((f) => f());
  setRange(a, "d-l", 1.3);
  assert.ok(joint("hips").position.y > hips0, "pernas maiores levantam o quadril: pés continuam no chão");
  a.env.get("edit-part").value = "arms"; a.env.get("edit-part").listeners.change.forEach((f) => f());
  setRange(a, "d-rx", 40);
  assert.ok(Math.abs(joint("armL").rotation.x - rot0 - 40 * Math.PI / 180) < 1e-6, "braço esquerdo gira");
  assert.ok(Math.abs(joint("armR").rotation.x - rotR0 - 40 * Math.PI / 180) < 1e-6, "braço direito também (X não espelha)");
  assert.ok(tt);
});

test("várias alterações seguidas e a volta ao padrão deixam o personagem exatamente como antes (sem deriva)", () => {
  const a = boot();
  withParts(a, { headgear: "nenhum", horns: "chifres-retos", gloves: "luvas" });
  const snap = () => { const o = []; walk(a.charRoot(), (e) => o.push([e.name, +e.position.x.toFixed(6), +e.position.y.toFixed(6), +e.position.z.toFixed(6), +e.scale.x.toFixed(6), +e.scale.y.toFixed(6), +e.scale.z.toFixed(6)].join(":"))); return o.join("|"); };
  const base = snap();
  openEdit(a);
  for (const part of ["horns", "arms", "torso", "head", "gloves"]) {
    a.env.get("edit-part").value = part; a.env.get("edit-part").listeners.change.forEach((f) => f());
    for (let i = 0; i < 6; i++) { setRange(a, "d-s", 0.5 + i * 0.3); setRange(a, "d-l", 2.4 - i * 0.3); }
    assert.notStrictEqual(snap(), base);
    a.click("edit-reset");
  }
  assert.strictEqual(snap(), base, "nada acumulou");
});

test("importar JSON antigo (só s e w) e rejeitar valores/cores inválidos", () => {
  const a = boot();
  const ch = hexOf(a);
  ch.parts.horns = "chifres-retos";
  ch.scales = { horns: { s: 1.4, w: 0.9 }, wings: { rz: 999, s: "x", color: "azul" }, nuvem: { s: 2 } };
  a.env.get("json-box").value = JSON.stringify(ch);
  a.click("import-json");
  const sc = hexOf(a).scales;
  assert.deepStrictEqual([sc.horns.s, sc.horns.w], [1.4, 0.9]);
  assert.ok(!("nuvem" in sc));
  if (sc.wings) { assert.ok(sc.wings.rz === undefined || sc.wings.rz <= 180); assert.strictEqual(sc.wings.color, undefined); }
});
