// Exportação FBX (ASCII 7.4): estrutura, índices de polígono negativos, hierarquia e nomes seguros.
const test = require("node:test");
const assert = require("node:assert");
const F = require("../src/fbx.js");

const tri = { v: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], i: [0, 1, 2, 1, 3, 2] };
const scene = () => [
  { name: "Corpo", parent: -1, t: [0, 1, 0], r: [0, 90, 0], s: [1, 1, 1], mesh: null, color: null },
  { name: "Peça \"A\"", parent: 0, t: [0.5, 0, 0], r: [0, 0, 0], s: [2, 2, 2], mesh: tri, color: [1, 0.5, 0] },
  { name: "Peça B", parent: 0, t: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1], mesh: tri, color: null },
];

test("cabeçalho e unidades: FBX 7.4, metros com 100 cm por unidade, eixo Y para cima", () => {
  const txt = F.write(scene());
  assert.ok(/FBXVersion: 7400/.test(txt));
  assert.ok(/"UnitScaleFactor", "double", "Number", "",100/.test(txt));
  assert.ok(/"UpAxis", "int", "Integer", "",1/.test(txt));
});

test("objetos: um Model por nó, geometria e material só onde há malha", () => {
  const txt = F.write(scene());
  assert.strictEqual((txt.match(/\tModel: /g) || []).length, 3);
  assert.strictEqual((txt.match(/\tGeometry: /g) || []).length, 2, "duas malhas");
  assert.strictEqual((txt.match(/\tMaterial: /g) || []).length, 2, "um material por malha");
  assert.ok(/Model::Corpo"/.test(txt), "nome do nó aparece no objeto");
  assert.ok(/"Null"/.test(txt), "nó sem malha é Null");
});

test("polígonos: o último índice de cada triângulo é negativo (-(i+1)) e a contagem confere", () => {
  const txt = F.write(scene());
  const m = /PolygonVertexIndex: \*(\d+) \{\s*a: ([^\n}]+)/.exec(txt);
  assert.ok(m, "bloco de índices");
  const vals = m[2].split(",").map(Number);
  assert.strictEqual(vals.length, Number(m[1]));
  assert.deepStrictEqual(vals.slice(0, 3), [0, 1, -3]);
  assert.strictEqual(vals.filter((x) => x < 0).length, 2, "dois triângulos por malha, cada um com o fim negativo");
});

test("hierarquia: peças ligadas ao corpo; a raiz liga em 0", () => {
  const txt = F.write(scene());
  const conns = [...txt.matchAll(/C: "OO",(\d+),(\d+)/g)].map((m) => [m[1], m[2]]);
  const modelIds = [...txt.matchAll(/Model: (\d+),/g)].map((m) => m[1]);
  const rootLinksZero = conns.filter(([child, parent]) => child === modelIds[0] && parent === "0");
  assert.strictEqual(rootLinksZero.length, 1, "o corpo liga na raiz");
  const childOfRoot = conns.filter(([, parent]) => parent === modelIds[0]);
  assert.ok(childOfRoot.length >= 2, "as duas peças ligam no corpo");
});

test("nomes com aspas e rotação em graus; nada de NaN", () => {
  const txt = F.write(scene());
  assert.ok(!/NaN|undefined/.test(txt));
  assert.ok(/Model::Peça _A_/.test(txt), "aspas trocadas por _");
  assert.ok(/"Lcl Rotation", "Lcl Rotation", "", "A", 0,90,0/.test(txt));
});

test("lista vazia gera um arquivo válido sem objetos", () => {
  const txt = F.write([]);
  assert.ok(/Objects:  \{/.test(txt) && /Connections:  \{/.test(txt));
  assert.strictEqual((txt.match(/\tModel: /g) || []).length, 0);
});
