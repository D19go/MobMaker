// Pontos de uma malha convertida: reamostrar o campo numa grade nova mantém o contorno e muda a contagem.
const test = require("node:test");
const assert = require("node:assert");
const S = require("../src/sculpt.js");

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
// maior distância de um vértice ao centro e menor, na malha gerada pela fonte
function radii(src, c) {
  const m = S.mesh(src, {});
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < m.positions.length; i += 3) {
    const d = Math.hypot(m.positions[i] - c[0], m.positions[i + 1] - c[1], m.positions[i + 2] - c[2]);
    min = Math.min(min, d); max = Math.max(max, d);
  }
  return { min, max, n: m.vertexCount };
}
const convert = (cells) => S.fromTriangles(sphereTris(0.1, 0.2, -0.1, 0.3), { cells }).src;

test("reamostrar mantém o contorno e a posição da malha", () => {
  const src = convert(36);
  const before = radii(src, [0.1, 0.2, -0.1]);
  const up = S.volRedetail(src, 0, 48);
  assert.ok(!up.error, up.error);
  const after = radii(up, [0.1, 0.2, -0.1]);
  assert.ok(Math.abs(after.max - before.max) < 0.02, "raio externo " + before.max + " -> " + after.max);
  assert.ok(Math.abs(after.min - before.min) < 0.02, "raio interno");
  assert.strictEqual(up.res, 48, "a grade da superfície segue a contagem de pontos");
  assert.ok(after.n > before.n, "mais pontos devem gerar mais vértices: " + before.n + " -> " + after.n);
});

test("reduzir pontos deixa a malha mais leve e mantém a forma", () => {
  const src = convert(48);
  const down = S.volRedetail(src, 0, 24);
  assert.ok(!down.error, down.error);
  assert.deepStrictEqual(S.volPoints(down, 0).length, 3);
  assert.ok(Math.max(...S.volPoints(down, 0)) <= 24 + 1, "maior eixo ≈ 24 pontos");
  const r = radii(down, [0.1, 0.2, -0.1]);
  assert.ok(Math.abs(r.max - 0.3) < 0.05, "raio preservado ao reduzir: " + r.max);
  assert.ok(r.n < radii(src, [0.1, 0.2, -0.1]).n);
});

test("volumes, ligações e posição dos outros itens não mudam", () => {
  const src = S.clean({
    blobs: [{ t: "sph", r: [0.2, 0.2, 0.2], k: 0.05 }, { t: "sph", r: [0.1, 0.1, 0.1], k: 0.05 }],
    res: 36,
    links: [{ p: { b: 0 }, c: { b: 1 }, off: [0.3, 0, 0] }],
  });
  const conv = S.clean(Object.assign({}, src, { blobs: src.blobs.concat([S.fromTriangles(sphereTris(0, 0, 0, 0.1), { cells: 24 }).src.blobs[0]]) }));
  const out = S.volRedetail(conv, 2, 36);
  assert.ok(!out.error, out.error);
  assert.strictEqual(out.blobs.length, conv.blobs.length);
  assert.deepStrictEqual(out.blobs[0], conv.blobs[0]);
  assert.deepStrictEqual(out.links, conv.links);
});

test("recusa item que não é malha convertida e limites inválidos", () => {
  const src = S.clean({ blobs: [{ t: "sph", r: [0.2, 0.2, 0.2], k: 0.05 }], res: 36 });
  assert.ok(S.volRedetail(src, 0, 24).error, "esfera comum não tem pontos");
  assert.ok(S.volRedetail(src, 5, 24).error, "índice inexistente");
  const conv = convert(24);
  assert.ok(S.volRedetail(conv, 0, 96).error, "96 pontos por eixo passa do limite de dados e é recusado");
  assert.ok(S.volRedetail(conv, 0, 9999).error, "valor acima do máximo também é recusado");
});
