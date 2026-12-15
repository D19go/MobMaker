// Ligações entre pontos pela interface da escultura: o caso do polvo (tentáculo preso ao corpo).
const test = require("node:test");
const assert = require("node:assert");
const { boot, enterFree } = require("./free-helpers");

const setup = () => { const a = boot(); enterFree(a); return a; };
// procura, dentro de uma árvore simulada, o primeiro elemento que satisfaz a condição
function find(root, pred) {
  let out = null;
  (function walk(e) { (e.children || []).forEach((c) => { if (!out && pred(c)) out = c; if (!out) walk(c); }); })(root);
  return out;
}
const textOf = (e) => (e.textContent || "");
// botão clicável cujo filho (o título) bate com a expressão: os títulos são <strong> dentro do botão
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
const btn = (a, root, text) => find(root, (c) => textOf(c) === text && c.listeners && c.listeners.click);
// o <select> é o elemento que contém as opções (o DOM simulado não informa a tag)
const select = (root) => find(root, (c) => (c.children || []).some((o) => /^Volume 1 · centro$/.test(textOf(o))));
const doc = (a) => a.doc().instances[0].source;

function octopusSetup(a) {
  a.chip("f-sculpt-templates", "Esfera (começar do zero)").listeners.click[0]();
  a.chip("f-sculpt-templates", "Esfera (começar do zero)");
  a.chip("free-tablist", "Escultura").listeners.click[0]();
  a.chip("f-sculpt-add", "+ Tentáculo") ;
}

test("a lista de vínculos aparece no volume selecionado", () => {
  const a = setup();
  a.chip("f-sculpt-templates", "Esfera (começar do zero)").listeners.click[0]();
  a.chip("free-tablist", "Escultura").listeners.click[0]();
  clickableWith(a.env.get("f-sculpt-edit"), /^1 · Esfera/).listeners.click[0]();
  const box = a.env.get("f-sculpt-edit");
  assert.ok(find(box, (c) => textOf(c) === "Ligações"), "painel de ligações no volume");
  assert.ok(find(box, (c) => textOf(c) === "Nenhuma ligação neste ponto."));
});

test("ligar a base do tentáculo ao corpo pela interface: ao mover o corpo, a base vai junto", () => {
  const a = setup();
  a.chip("f-sculpt-templates", "Esfera (começar do zero)").listeners.click[0]();
  a.chip("free-tablist", "Escultura").listeners.click[0]();
  // tentáculo: o chip "+ Tentáculo" fica na lista de adição
  const addCh = find(a.env.get("f-sculpt-edit"), (c) => textOf(c) === "+ Tentáculo");
  assert.ok(addCh && addCh.listeners.click, "botão de tentáculo existe");
  addCh.listeners.click[0]();
  // seleciona a cadeia pela lista de volumes e pontos
  const chainBtn = clickableWith(a.env.get("f-sculpt-edit"), /^Cadeia 1 ·/);
  assert.ok(chainBtn, "cadeia aparece na lista");
  chainBtn.listeners.click[0]();
  // escolhe a base da cadeia (botão "Base" no painel do ponto)
  const baseBtn = find(a.env.get("f-sculpt-edit"), (c) => c.title === "Base" && c.listeners && c.listeners.click);
  assert.ok(baseBtn, "botão do ponto base");
  baseBtn.listeners.click[0]();
  const box = a.env.get("f-sculpt-edit");
  const dest = select(box);
  assert.ok(dest, "seletor de destino existe");
  // destino: o primeiro item da lista (Volume 1 · centro)
  dest.value = "0";
  const trava = btn(a, box, "Travar (encaixa no destino)");
  assert.ok(trava, "botão Travar");
  trava.listeners.click[0]();
  let s = doc(a);
  assert.strictEqual(s.links.length, 1, "vínculo criado");
  const center = s.blobs[0].a, base = s.chains[0].pts[0].p;
  assert.ok(Math.hypot(center[0] - base[0], center[1] - base[1], center[2] - base[2]) < 1e-5, "base encaixada no centro");
  // mover o centro pelo campo X real do volume
  const volBtn = clickableWith(a.env.get("f-sculpt-edit"), /^1 · Esfera/);
  assert.ok(volBtn);
  volBtn.listeners.click[0]();
  const cx = find(a.env.get("f-sculpt-edit"), (c) => textOf(c) === "Centro (m)");
  assert.ok(cx, "linha do centro");
  // o primeiro campo de número depois do título "Centro (m)" é o X: pega pela ordem dos elementos
  const all = [];
  (function walk(e) { (e.children || []).forEach((c) => { all.push(c); walk(c); }); })(a.env.get("f-sculpt-edit"));
  const at = all.indexOf(cx);
  const xField = all.slice(at).find((c) => c.type === "number");
  assert.ok(xField, "campo X do centro");
  xField.value = "1.2";
  xField.listeners.change[0]();
  s = doc(a);
  const c2 = s.blobs[0].a, b2 = s.chains[0].pts[0].p;
  assert.ok(Math.abs(c2[0] - 1.2) < 1e-6, "centro foi para x = 1,2");
  assert.ok(Math.hypot(c2[0] - b2[0], c2[1] - b2[1], c2[2] - b2[2]) < 1e-5, "a base do tentáculo foi junto");
  // desfazer a ligação pela interface
  const un = btn(a, a.env.get("f-sculpt-edit"), "Desfazer ligação");
  assert.ok(un, "botão desfazer ligação");
  un.listeners.click[0]();
  assert.strictEqual(doc(a).links.length, 0, "vínculo removido");
});
