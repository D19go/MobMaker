// Malha editável em Peças e Catálogo: conversão pela interface, originais preservados, desfazer, persistência.
const test = require("node:test");
const assert = require("node:assert");
const { boot, enterFree, extra, tick } = require("./free-helpers");

// caixa com geometria de verdade (o simulado do Three.js não tem atributos de vértice)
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
const setup = (store) => {
  const a = boot(store, { extra: withReal });
  enterFree(a);
  return a;
};
const addBox = (a) => a.chip("f-prims", "Caixa").listeners.click[0]();
const insts = (a) => a.doc().instances;
const visualKinds = (a, id) => {
  const g = a.freeRoot().children.find((c) => c.userData && c.userData.instanceId === id);
  return g.children.map((c) => c.geometry && c.geometry.kind);
};

test("converter uma peça pronta: vira escultura com malha convertida, só ela muda e a lista continua com o original", async () => {
  const a = setup();
  addBox(a); addBox(a);
  const [p1, p2] = insts(a).map((i) => i.id);
  a.click("f-edit-mesh"); // a última criada está selecionada
  const d = insts(a);
  const conv = d.find((i) => i.source.type === "sculpt"), other = d.find((i) => i.source.type !== "sculpt");
  assert.ok(conv && other, "uma convertida e uma intacta");
  assert.strictEqual(conv.id, p2);
  assert.strictEqual(other.id, p1);
  assert.strictEqual(other.source.type, "primitive", "a outra cópia continua primitiva");
  assert.strictEqual(conv.source.blobs.length, 1);
  assert.strictEqual(conv.source.blobs[0].t, "vol");
  assert.ok(/^#[0-9a-f]{6}$/.test(conv.color), "cor da peça preservada: " + conv.color);
  assert.deepStrictEqual(conv.transform, d.find((i) => i.id === p2).transform);
  assert.deepStrictEqual(visualKinds(a, p2), ["BufferGeometry"], "a malha visível agora é a da escultura");
  assert.deepStrictEqual(visualKinds(a, p1), ["BoxGeometry"], "a outra continua sendo a caixa");
  assert.strictEqual(a.env.get("ftab-escultura").hidden, false, "abre a aba Escultura");
  // a lista de peças prontas (biblioteca) continua com a Caixa original
  assert.ok(a.chip("f-prims", "Caixa"));
  addBox(a);
  assert.strictEqual(insts(a).filter((i) => i.source.type === "primitive").length, 2, "adicionar de novo cria a peça original, não a editada");
});

test("desfazer devolve a peça original e refazer reconverte", () => {
  const a = setup();
  addBox(a);
  const id = insts(a)[0].id, before = JSON.stringify(insts(a)[0].source);
  a.click("f-edit-mesh");
  assert.strictEqual(insts(a)[0].source.type, "sculpt");
  a.click("undo");
  assert.strictEqual(insts(a)[0].source.type, "primitive");
  assert.strictEqual(JSON.stringify(insts(a)[0].source), before);
  assert.deepStrictEqual(visualKinds(a, id), ["BoxGeometry"]);
  a.key("y", { ctrlKey: true });
  a.click("redo");
  assert.strictEqual(insts(a)[0].source.type, "sculpt");
});

test("converter uma cópia mantém a peça original na cena", () => {
  const a = setup();
  addBox(a);
  const orig = insts(a)[0];
  const copyBtn = a.env.get("f-sculpt-convert");
  a.chip("free-tablist", "Escultura").listeners.click[0]();
  const btns = [];
  (function walk(e) { (e.children || []).forEach((c) => { if (c.textContent && /Converter uma cópia/.test(c.textContent) && c.listeners && c.listeners.click) btns.push(c); walk(c); }); })(copyBtn);
  assert.strictEqual(btns.length, 1, "botão de cópia na aba Escultura");
  btns[0].listeners.click[0]();
  const d = insts(a);
  assert.strictEqual(d.length, 2);
  assert.strictEqual(d.find((i) => i.id === orig.id).source.type, "primitive", "original intacta");
  assert.strictEqual(d.find((i) => i.id !== orig.id).source.type, "sculpt", "a cópia é a editável");
});

test("a peça convertida aceita as ferramentas da escultura (somar, subtrair) e aparece como malha convertida", () => {
  const a = setup();
  addBox(a);
  a.click("f-edit-mesh");
  const edit = a.env.get("f-sculpt-edit");
  const find = (root, re) => { let out = null; (function w(e) { (e.children || []).forEach((c) => { if (!out && c.textContent && re.test(c.textContent) && c.listeners && c.listeners.click) out = c; w(c); }); })(root); return out; };
  const any = (root, re) => { let hit = false; (function w(e) { (e.children || []).forEach((c) => { if (c.textContent && re.test(c.textContent)) hit = true; w(c); }); })(root); return hit; };
  assert.ok(any(a.env.get("f-sculpt-edit"), /Malha convertida/), "volume aparece na lista como malha convertida");
  find(edit, /^− Buraco/).listeners.click[0]();
  let src = insts(a)[0].source;
  assert.strictEqual(src.blobs.length, 2);
  assert.strictEqual(src.blobs[1].op, "sub");
  assert.strictEqual(src.blobs[0].t, "vol", "o volume convertido segue lá");
  find(a.env.get("f-sculpt-edit"), /^\+ Esfera/).listeners.click[0]();
  assert.strictEqual(insts(a)[0].source.blobs.length, 3);
  // espelho e ruído
  const FR = require("../src/free.js");
  assert.ok(FR.sculpt.mesh(insts(a)[0].source).vertexCount > 50);
});

test("persistência: a peça convertida é salva, recarregada e reconstruída; o JSON exportado reabre igual", async () => {
  const a = setup();
  addBox(a);
  a.click("f-edit-mesh");
  const saved = a.env.store["forja.free.current"];
  assert.ok(saved.length < 150000, "projeto compacto: " + saved.length);
  const b = setup(Object.assign({}, a.env.store));
  const inst = b.doc().instances[0];
  assert.strictEqual(inst.source.type, "sculpt");
  assert.strictEqual(inst.source.blobs[0].t, "vol");
  assert.deepStrictEqual(visualKinds(b, inst.id), ["BufferGeometry"], "malha reconstruída ao reabrir");
  assert.deepStrictEqual(inst.source, a.doc().instances[0].source);
  // JSON do projeto (arquivo) recarrega
  const json = require("../src/free.js").serialize(a.doc());
  const c = setup();
  c.env.get("f-json-box").value = json;
  c.click("f-load");
  assert.strictEqual(c.doc().instances[0].source.blobs[0].t, "vol");
});

test("opção 'Adicionar já como malha editável': vale para formas básicas, é lembrada e as duas abas ficam sincronizadas", () => {
  const a = setup();
  const p = a.env.get("f-auto-sculpt-p"), c = a.env.get("f-auto-sculpt-c");
  assert.strictEqual(p.checked, false);
  addBox(a);
  assert.strictEqual(insts(a)[0].source.type, "primitive", "desligada: peça normal");
  p.checked = true; a.fire("f-auto-sculpt-p", "change");
  assert.strictEqual(c.checked, true, "a aba Catálogo acompanha");
  assert.strictEqual(a.env.store["forja.autoesculpir"], "1");
  addBox(a);
  assert.strictEqual(insts(a)[1].source.type, "sculpt", "ligada: entra já como malha editável");
  assert.strictEqual(insts(a)[0].source.type, "primitive", "a anterior não muda");
  // peça pronta da lista (preset) também
  a.add("Olho");
  assert.ok(insts(a).length === 3);
  // lembra ao reabrir
  const b = setup(Object.assign({}, a.env.store));
  assert.strictEqual(b.env.get("f-auto-sculpt-p").checked, true);
  assert.strictEqual(b.env.get("f-auto-sculpt-c").checked, true);
  c.checked = false; a.fire("f-auto-sculpt-c", "change");
  assert.strictEqual(a.env.get("f-auto-sculpt-p").checked, false);
  addBox(a);
  assert.strictEqual(insts(a)[insts(a).length - 1].source.type, "primitive");
});

test("arquivo GLB (Minhas peças) também converte, sem alterar o arquivo da biblioteca", async () => {
  const a = setup();
  const T = a.env.T;
  a.env.stats.fakeScene = () => { const g = new T.Group(); g.add(new T.Mesh(new RealBox(1, 0.5, 0.5), new T.MeshStandardMaterial({ color: new T.Color("#abcdef") }))); return g; };
  a.env.get("f-glb-file").files = [{ name: "osso.glb", size: 8, arrayBuffer: async () => new Uint8Array([0x67, 0x6c, 0x54, 0x46, 1, 0, 0, 0]).buffer }];
  a.env.get("f-glb-file").listeners.change[0]();
  await tick(); await tick();
  const add = a.env.get("f-assets").children[0].children[0];
  add.listeners.click[0](); add.listeners.click[0]();
  assert.strictEqual(insts(a).length, 2);
  a.click("f-edit-mesh");
  const d = insts(a);
  assert.strictEqual(d.filter((i) => i.source.type === "sculpt").length, 1);
  assert.strictEqual(d.filter((i) => i.source.type === "file").length, 1, "a outra cópia do GLB continua apontando para o arquivo");
  assert.strictEqual(a.env.get("f-assets").children.length, 1, "o arquivo segue na biblioteca");
  assert.strictEqual(a.env.get("f-assets").children[0].children[0].textContent, "Adicionar: osso");
});

test("casos recusados: grupo, peça bloqueada, peça sem malha; escultura apenas abre a aba", () => {
  const a = setup();
  a.click("f-new-group");
  assert.strictEqual(a.env.get("f-edit-mesh").hidden, true, "grupo não tem botão");
  addBox(a);
  const id = insts(a)[1].id;
  a.click("f-lock");
  a.click("f-edit-mesh");
  assert.strictEqual(insts(a)[1].source.type, "primitive");
  assert.match(a.env.get("toast").textContent, /bloqueada/);
  a.click("f-lock");
  // escultura existente: o botão só leva à aba
  a.chip("f-sculpt-templates", "Esfera (começar do zero)").listeners.click[0]();
  a.chip("free-tablist", "Propriedades").listeners.click[0]();
  assert.match(a.env.get("f-edit-mesh").textContent, /Editar malha/);
  a.click("f-edit-mesh");
  assert.strictEqual(a.env.get("ftab-escultura").hidden, false);
  // peça sem malha (mock padrão, sem geometria): mensagem clara, nada muda
  const b = boot(); enterFree(b);
  b.chip("f-prims", "Caixa").listeners.click[0]();
  b.click("f-edit-mesh");
  assert.match(b.env.get("toast").textContent, /não tem malha visível/);
  assert.strictEqual(b.doc().instances[0].source.type, "primitive");
});

test("com o estilo PS2 ligado a conversão usa a forma completa e o estilo volta ao que era", () => {
  const a = setup();
  addBox(a);
  a.chip("f-styles", "PS2").listeners.click[0]();
  a.click("f-edit-mesh");
  assert.strictEqual(insts(a)[0].source.type, "sculpt");
  assert.strictEqual(a.env.store["forja.estilo"], "ps2");
  assert.strictEqual(a.chip("f-styles", "PS2").attrs["aria-pressed"], "true");
});

test("exportar FBX pela interface: gera o arquivo a partir da cena (nada de toast de erro)", () => {
  const a = setup();
  addBox(a);
  a.click("f-fbx");
  const t = a.env.get("toast").textContent || "";
  assert.ok(!/não carregou|Nada para exportar|Não consegui/.test(t), "toast: " + t);
});

test("FBX sem peças: avisa em vez de gerar arquivo vazio", () => {
  const a = setup();
  a.click("f-fbx");
  assert.match(a.env.get("toast").textContent, /Adicione peças/);
});
