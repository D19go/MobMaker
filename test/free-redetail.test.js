// Peça convertida em malha editável: o usuário escolhe a quantidade de pontos e aplica pela interface.
const test = require("node:test");
const assert = require("node:assert");
const { boot, enterFree, extra } = require("./free-helpers");

class RealBox {
  constructor(w, h, d) {
    this.kind = "BoxGeometry"; this.args = [w, h, d]; this.userData = {};
    const p = [];
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) p.push(dx * w / 2, dy * h / 2, dz * d / 2);
    const idx = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
    this.attributes = { position: { array: new Float32Array(p), count: 8 } };
    this.index = { array: new Uint16Array(idx) };
  }
  dispose() {} computeVertexNormals() {} computeBoundingSphere() {} computeBoundingBox() {}
  setAttribute() { return this; } setIndex() { return this; } clone() { return this; } translate() { return this; }
}
const withReal = (stats) => Object.assign({}, extra(stats), { BoxGeometry: RealBox });
const find = (root, pred) => {
  let out = null;
  (function walk(e) { (e.children || []).forEach((c) => { if (!out && pred(c)) out = c; if (!out) walk(c); }); })(root);
  return out;
};
const textOf = (e) => e.textContent || "";
// botão clicável cujo título bate com a expressão (os títulos são filhos do botão)
function clickableWith(root, re) {
  let out = null;
  (function walk(e, stack) {
    (e.children || []).forEach((c) => {
      if (out) return;
      if (c.textContent && re.test(c.textContent)) {
        for (let i = stack.length - 1; i >= 0; i--) if (stack[i].listeners && stack[i].listeners.click) { out = stack[i]; return; }
      }
      walk(c, stack.concat([c]));
    });
  })(root, []);
  return out;
}

test("pontos da malha convertida: aplicar 24 reduz os pontos e mantém o volume na lista", () => {
  const a = boot(undefined, { extra: withReal });
  enterFree(a);
  a.chip("f-prims", "Caixa").listeners.click[0]();
  a.click("f-edit-mesh");
  const id = a.doc().instances.find((i) => i.source.type === "sculpt").id;
  const before = a.doc().instances.find((i) => i.id === id).source.blobs[0].vol.n.slice();

  // escolhe o volume convertido na lista de volumes da escultura
  const volBtn = clickableWith(a.env.get("f-sculpt-edit"), /^1 · Malha convertida/);
  assert.ok(volBtn, "botão do volume convertido na lista");
  volBtn.listeners.click[0]();

  const sel = find(a.env.get("f-sculpt-edit"), (c) => (c.children || []).some((o) => textOf(o) === "Baixo (24)"));
  assert.ok(sel, "seletor de pontos");
  sel.value = "24";
  const apply = find(a.env.get("f-sculpt-edit"), (c) => textOf(c) === "Aplicar pontos" && c.listeners && c.listeners.click);
  assert.ok(apply, "botão Aplicar pontos");
  apply.listeners.click[0]();

  const after = a.doc().instances.find((i) => i.id === id).source;
  assert.strictEqual(after.blobs.length, 1, "continua um único volume");
  assert.strictEqual(after.blobs[0].t, "vol");
  assert.ok(Math.max(...after.blobs[0].vol.n) <= 25, "maior eixo ≈ 24: " + after.blobs[0].vol.n.join("x") + " (antes " + before.join("x") + ")");
  assert.strictEqual(after.res, 24, "a grade da superfície acompanha os pontos");
});
