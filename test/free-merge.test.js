// Mesclar pela interface: a base de um tentáculo vira o ponto de outro tentáculo.
const test = require("node:test");
const assert = require("node:assert");
const { boot, enterFree } = require("./free-helpers");

const setup = () => { const a = boot(); enterFree(a); return a; };
function find(root, pred) {
  let out = null;
  (function walk(e) { (e.children || []).forEach((c) => { if (!out && pred(c)) out = c; if (!out) walk(c); }); })(root);
  return out;
}
const textOf = (e) => (e.textContent || "");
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
const doc = (a) => a.doc().instances[0].source;

test("mesclar a base de um tentáculo com a base de outro pela interface: sai um ponto e o destino fica", () => {
  const a = setup();
  a.chip("f-sculpt-templates", "Esfera (começar do zero)").listeners.click[0]();
  a.chip("free-tablist", "Escultura").listeners.click[0]();
  find(a.env.get("f-sculpt-edit"), (c) => textOf(c) === "+ Tentáculo").listeners.click[0]();
  find(a.env.get("f-sculpt-edit"), (c) => textOf(c) === "+ Tentáculo").listeners.click[0]();
  const pts1 = doc(a).chains[0].pts.length, pts2 = doc(a).chains[1].pts.length;

  clickableWith(a.env.get("f-sculpt-edit"), /^Cadeia 1 ·/).listeners.click[0]();
  find(a.env.get("f-sculpt-edit"), (c) => c.title === "Base" && c.listeners && c.listeners.click).listeners.click[0]();
  const box = a.env.get("f-sculpt-edit");
  // o seletor de destino é o que lista pontos ("Cadeia 2 · ponto 1 (base)"), não a lista de cadeias
  const isTarget = (o) => /^Cadeia 2 · ponto 1 \(base\)$/.test(textOf(o));
  const dest = find(box, (c) => (c.children || []).some(isTarget));
  assert.ok(dest, "seletor de destino com a base da cadeia 2");
  dest.value = String(dest.children.findIndex(isTarget));
  const mesclar = btn(a, box, "Mesclar (vira um ponto só)");
  assert.ok(mesclar, "botão Mesclar no painel de ligações");
  mesclar.listeners.click[0]();

  const s = doc(a);
  assert.strictEqual(s.chains[0].pts.length, pts1 - 1, "a cadeia 1 perdeu um ponto");
  assert.strictEqual(s.chains[1].pts.length, pts2, "a cadeia 2 (destino) mantém seus pontos");
});
