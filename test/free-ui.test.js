// Criador Livre ligado à interface: roda os scripts do HTML com THREE e DOM simulados (sem WebGL).
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { makeEnv } = require("./harness");

const FILE = process.env.FORJA_FILE || path.join(__dirname, "..", "dist", "Forja-de-Personagens-Criador-Livre.html");

const extra = (stats) => ({
  TransformControls: class {
    constructor(cam, dom) {
      this.kind = "TransformControls"; this.cam = cam; this.dom = dom; this.listeners = {}; this.visible = false; this.enabled = true;
      this.object = undefined; this.mode = "translate"; this.space = "world"; this.snaps = {}; this.children = []; this.userData = {};
      (stats.tcs = stats.tcs || []).push(this);
    }
    attach(o) { this.object = o; this.visible = true; }
    detach() { this.object = undefined; this.visible = false; }
    setMode(m) { this.mode = m; } setSpace(s) { this.space = s; } setSize() {}
    setTranslationSnap(v) { this.snaps.t = v; } setRotationSnap(v) { this.snaps.r = v; } setScaleSnap(v) { this.snaps.s = v; }
    dispose() { this.disposed = true; }
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
    fire(t, ev) { (this.listeners[t] || []).forEach((f) => f(ev)); }
  },
  Box3: class { setFromObject(o) { this.o = o; return this; } isEmpty() { return false; } getCenter(v) { return v.set(0, 1, 0); } getSize(v) { return v.set(1, 1, 1); } },
  BoxHelper: class { constructor(o) { this.kind = "BoxHelper"; this.object = o; this.visible = true; this.updates = 0; this.children = []; this.userData = {}; } setFromObject(o) { this.object = o; return this; } update() { this.updates++; } },
  GLTFLoader: class { parse(buf, p, ok, err) { stats.loaded = (stats.loaded || 0) + 1; try { ok({ scene: stats.fakeScene() }); } catch (e) { err(e); } } },
});

const HEAD = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 1, 0, 0, 0]).buffer; // "glTF"
const tick = () => new Promise((r) => setTimeout(r, 5));

function boot(store) {
  const env = makeEnv(FILE, { extra, store });
  env.frames(2);
  const scene = () => env.stats.lastScene;
  const api = {
    env, scene,
    click: (id) => env.get(id).listeners.click[0](),
    fire: (id, type, ev) => env.get(id).listeners[type].forEach((f) => f(ev || {})),
    chip: (box, text) => env.get(box).children.find((c) => c.textContent === text),
    doc: () => JSON.parse(env.store["forja.free.current"]),
    tc: () => env.stats.tcs[env.stats.tcs.length - 1],
    canvas: () => env.get("view"),
    pointer(x, y) {
      const c = api.canvas();
      (c.listeners.pointerdown || []).forEach((f) => f({ clientX: x, clientY: y, button: 0 }));
      (c.listeners.pointerup || []).forEach((f) => f({ clientX: x, clientY: y, button: 0 }));
    },
    groups() { return api.freeRoot().children; },
    freeRoot: () => scene().children.find((c) => c.userData && c.userData.freeRoot),
    charRoot: () => scene().children.find((c) => c.kind === "Group" && !(c.userData && c.userData.freeRoot)),
    add(label, n = 1) { for (let i = 0; i < n; i++) api.chip("f-presets", label).listeners.click[0](); },
    key(k, extra2 = {}) { (env.docListeners.keydown || []).forEach((f) => f(Object.assign({ key: k, target: { tagName: "BODY" }, preventDefault() {} }, extra2))); },
    setField(id, v) { env.get(id).value = String(v); env.get(id).listeners.change.forEach((f) => f()); },
  };
  return api;
}
function enterFree(a) { a.click("mode-free"); a.env.frames(1); return a; }
const ids = (a) => a.doc().instances.map((i) => i.id);

test("o modo Personagem abre como antes e o Criador Livre só nasce quando é aberto", () => {
  const a = boot();
  assert.strictEqual(a.freeRoot(), undefined);
  const html = require("fs").readFileSync(FILE, "utf8");
  assert.ok(/id="free-panel"[^>]*hidden>/.test(html) && /id="redo"[^>]*hidden>/.test(html) && /id="free-tools"[^>]*hidden>/.test(html), "painel livre, Refazer e barra de ferramentas começam escondidos");
  assert.ok(!/id="char-panel"[^>]*hidden/.test(html));
  assert.strictEqual(a.env.store["forja.free.current"], undefined);
  const charBefore = a.env.store["forja.atual"];
  enterFree(a);
  assert.ok(a.freeRoot() && a.freeRoot().visible);
  assert.strictEqual(a.charRoot().visible, false, "o personagem some enquanto a criatura é editada");
  assert.strictEqual(a.env.get("char-panel").hidden, true);
  assert.strictEqual(a.env.get("free-panel").hidden, false);
  assert.strictEqual(a.env.get("sockets").hidden, true);
  assert.strictEqual(a.env.get("redo").hidden, false);
  assert.strictEqual(a.env.store["forja.modo"], "free");
  a.click("mode-char");
  assert.strictEqual(a.freeRoot().visible, false);
  assert.strictEqual(a.charRoot().visible, true);
  assert.strictEqual(a.env.get("char-panel").hidden, false);
  assert.strictEqual(a.env.store["forja.atual"], charBefore, "o salvamento do personagem não foi tocado");
  assert.strictEqual(a.env.store["forja.modo"], "char");
});

test("3 cabeças, 6 braços, 4 pernas, 2 caudas e mais: cada peça é um objeto independente na cena", () => {
  const a = enterFree(boot());
  a.add("Cabeça", 3); a.add("Braço", 6); a.add("Perna", 4); a.add("Cauda", 2); a.add("Olho", 5);
  const d = a.doc();
  assert.strictEqual(d.instances.length, 20);
  assert.strictEqual(new Set(ids(a)).size, 20);
  assert.strictEqual(a.freeRoot().children.length, 20);
  a.freeRoot().children.forEach((g) => { assert.ok(g.userData.instanceId); assert.strictEqual(g.children.length, 1); assert.ok(g.children[0].isMesh); });
  assert.strictEqual(d.instances.filter((i) => i.category === "head").length, 3);
  assert.strictEqual(d.instances.filter((i) => i.category === "arm").length, 6);
  assert.ok(/20 peça/.test(a.env.get("summary").textContent));
});

test("editar uma peça não reconstrói as outras nem o personagem", () => {
  const a = enterFree(boot());
  a.add("Cabeça", 2); a.add("Tentáculo");
  a.env.reset();
  const before = a.env.stats.disposed;
  a.add("Olho");
  assert.strictEqual(a.env.stats.meshes.length, 1, "adicionar cria só a malha nova");
  a.env.reset();
  const sel = a.doc().instances[3].id; // olho recém-criado, já selecionado
  a.setField("f-px", 1.25);
  assert.strictEqual(a.env.stats.meshes.length, 0, "mover não cria malha nenhuma");
  assert.strictEqual(a.doc().instances.find((i) => i.id === sel).transform.position[0], 1.25);
  a.env.get("f-color").value = "#ff0000"; a.fire("f-color", "change");
  assert.strictEqual(a.env.stats.meshes.length, 1, "trocar a cor refaz só a malha daquela peça");
  assert.ok(a.env.stats.disposed > before, "o material e a geometria antigos da peça foram liberados");
  assert.strictEqual(a.env.stats.renderers.length, 1, "o canvas não foi refeito");
});

test("selecionar no palco acha a instância pelo mesh, ignora ocultas e bloqueadas, e deselecionar no vazio", () => {
  const a = enterFree(boot());
  a.add("Cabeça", 3);
  const [p1, p2, p3] = ids(a);
  const meshOf = (id) => a.freeRoot().children.find((g) => g.userData.instanceId === id).children[0];
  a.env.stats.pickHits = (list) => [{ object: meshOf(p3) }];
  a.pointer(100, 100);
  assert.strictEqual(a.tc().object.userData.instanceId, p3, "o gizmo fica no Group da instância");
  assert.strictEqual(a.env.get("f-props").hidden, false);
  assert.strictEqual(a.env.get("f-name").value, "Cabeça");
  assert.strictEqual(a.env.get("ftab-props").hidden, false, "ao tocar no palco, abre as propriedades");
  // ocultar p1 e bloquear p2: não entram na lista do raycast
  a.env.get("f-tree").children[0].children[1].listeners.click[0]();
  a.env.get("f-tree").children[1].children[2].listeners.click[0]();
  a.pointer(100, 100);
  const pick = a.env.stats.lastPickList.map((m) => m.parent.userData.instanceId);
  assert.strictEqual(JSON.stringify(pick), JSON.stringify([p3]));
  // clique sem movimento no vazio solta a seleção; arrasto da câmera (movimento) não mexe
  a.env.stats.pickHits = () => [];
  const c = a.canvas();
  c.listeners.pointerdown.forEach((f) => f({ clientX: 10, clientY: 10, button: 0 }));
  c.listeners.pointerup.forEach((f) => f({ clientX: 80, clientY: 10, button: 0 }));
  assert.strictEqual(a.tc().object.userData.instanceId, p3, "arrastar a câmera não deseleciona");
  a.pointer(10, 10);
  assert.strictEqual(a.tc().object, undefined);
  assert.strictEqual(a.env.get("f-props").hidden, true);
});

test("o arrasto do gizmo vira um único comando, desliga a órbita durante o gesto e não dispara seleção", () => {
  const a = enterFree(boot());
  a.add("Cabeça", 2);
  const [p1, p2] = ids(a);
  const g2 = a.freeRoot().children[1];
  const tc = a.tc(), ctl = a.env.stats.controls[a.env.stats.controls.length - 1];
  assert.strictEqual(tc.object, g2);
  const saved = a.env.store["forja.free.current"], x0 = a.doc().instances[1].transform.position[0];
  tc.fire("dragging-changed", { value: true });
  assert.strictEqual(ctl.enabled, false, "OrbitControls fica parado durante o arrasto");
  g2.position.x = 3.1; g2.position.x = 3.5;
  assert.strictEqual(a.env.store["forja.free.current"], saved, "nada é gravado durante o arrasto");
  // soltar o gizmo gera pointerup no canvas: não pode trocar a seleção
  a.env.stats.pickHits = () => [{ object: a.freeRoot().children[0].children[0] }];
  tc.fire("dragging-changed", { value: false });
  a.pointer(50, 50);
  assert.strictEqual(ctl.enabled, true);
  assert.strictEqual(tc.object, g2, "seleção intacta logo após o arrasto");
  assert.strictEqual(a.doc().instances[1].transform.position[0], 3.5);
  a.click("undo");
  assert.strictEqual(a.doc().instances[1].transform.position[0], x0, "um único desfazer devolve a peça");
  assert.strictEqual(g2.position.x, x0, "a cena acompanha o documento");
  a.click("redo");
  assert.strictEqual(a.doc().instances[1].transform.position[0], 3.5);
});

test("excluir, desfazer e refazer; ids não se repetem e só recursos próprios são liberados", () => {
  const a = enterFree(boot());
  a.add("Cabeça"); a.add("Olho");
  const [p1, p2] = ids(a);
  a.click("f-del");
  assert.deepStrictEqual(ids(a), [p1]);
  assert.strictEqual(a.freeRoot().children.length, 1);
  assert.strictEqual(a.tc().object, undefined, "o gizmo não fica preso a uma peça apagada");
  a.click("undo");
  assert.deepStrictEqual(ids(a), [p1, p2]);
  assert.strictEqual(a.freeRoot().children.length, 2);
  a.click("redo");
  assert.deepStrictEqual(ids(a), [p1]);
  a.add("Olho");
  assert.ok(!ids(a).includes(p2), "id apagado não é reaproveitado");
  assert.strictEqual(a.env.get("undo").disabled, false);
});

test("hierarquia: trocar de pai preserva a pose no mundo, duplicar leva filhos, agrupar e espelhar", () => {
  const a = enterFree(boot());
  a.add("Cabeça", 2); a.add("Olho");
  const [p1, p2, p3] = ids(a);
  a.env.get("f-parent").value = p1; a.fire("f-parent", "change");
  assert.deepStrictEqual(a.env.stats.attached.map((x) => [x[0].userData.instanceId, x[1].userData.instanceId]), [[p1, p3]], "usa attach (matriz de mundo preservada)");
  assert.strictEqual(a.doc().instances.find((i) => i.id === p3).parentId, p1);
  const g1 = a.freeRoot().children.find((g) => g.userData.instanceId === p1);
  assert.ok(g1.children.some((c) => c.userData.instanceId === p3), "na cena o filho está dentro do pai");
  a.env.get("f-parent").value = ""; a.fire("f-parent", "change");
  assert.strictEqual(a.doc().instances.find((i) => i.id === p3).parentId, null);
  a.env.get("f-parent").value = p1; a.fire("f-parent", "change");
  // selecionar o pai: a lista de pais possíveis não oferece ele mesmo nem seus descendentes
  a.env.get("f-tree").children[0].children[0].listeners.click[0]();
  const opts = a.env.get("f-parent").children.map((o) => o.value);
  assert.ok(!opts.includes(p1) && !opts.includes(p3) && opts.includes(p2) && opts.includes(""), "sem ciclos possíveis pela interface");
  // duplicar o pai: o filho vem junto

  a.click("f-dup");
  assert.strictEqual(a.doc().instances.length, 5);
  // espelhar
  a.click("f-mirror");
  const m = a.doc().instances.find((i) => /espelho/.test(i.name));
  assert.ok(m, "a cópia espelhada existe");
  assert.strictEqual(m.transform.scale[0] < 0, true, "escala X invertida");
  // agrupar
  const n = a.doc().instances.length;
  a.click("f-group");
  assert.strictEqual(a.doc().instances.length, n + 1);
  const grp = a.doc().instances.find((i) => i.source.type === "group");
  assert.ok(grp);
  const child = a.doc().instances.find((i) => i.parentId === grp.id);
  assert.ok(child, "a peça agrupada ficou dentro do grupo");
  const gg = a.freeRoot().children.find((g) => g.userData.instanceId === grp.id);
  assert.ok(gg && gg.children.some((g) => g.userData.instanceId === child.id), "e na cena também");
  a.env.get("f-tree").children.forEach(() => {});
  assert.strictEqual(gg.children.filter((c) => c.isMesh).length, 0, "grupo vazio não tem malha");
});

test("salvar e reabrir: composição, transforms, cores e hierarquia voltam iguais; o personagem não é tocado", () => {
  const a = enterFree(boot());
  a.add("Cabeça", 2); a.add("Tentáculo", 2);
  a.setField("f-px", 2); a.setField("f-ry", 45);
  a.env.get("f-color").value = "#33aa55"; a.fire("f-color", "change");
  a.env.get("f-parent").value = ids(a)[0]; a.fire("f-parent", "change");
  a.env.get("f-proj-name").value = "Hidra de teste"; a.fire("f-proj-name", "change");
  a.click("f-save");
  const doc = a.env.store["forja.free.current"];
  const proj = JSON.parse(a.env.store["forja.free.projects"]);
  assert.strictEqual(proj[0].name, "Hidra de teste");
  const b = boot({ "forja.free.current": doc, "forja.modo": "free", "forja.atual": a.env.store["forja.atual"] });
  assert.ok(b.freeRoot() && b.freeRoot().visible, "abre direto no modo em que parou");
  assert.strictEqual(b.freeRoot().children.length, 3, "filho entra na hierarquia: 3 raízes + 1 filho dentro de uma delas");
  const flat = (g) => [g].concat(...g.children.filter((c) => c.userData && c.userData.instanceId).map(flat));
  assert.strictEqual(b.freeRoot().children.map(flat).flat().length, 4);
  assert.strictEqual(b.env.store["forja.atual"], a.env.store["forja.atual"], "abrir a criatura não mexe no personagem salvo");
  const d2 = JSON.parse(doc).instances[3];
  const found = b.freeRoot().children.map(flat).flat().find((x) => x.userData.instanceId === d2.id);
  assert.strictEqual(found.rotation.y, d2.transform.rotation[1] * Math.PI / 180);
  // carregar pelo texto e pelos salvos
  const c = enterFree(boot());
  c.env.get("f-json-box").value = doc; c.click("f-load");
  assert.strictEqual(c.doc().instances.length, 4);
  assert.strictEqual(c.doc().name, "Hidra de teste");
  c.env.get("f-json-box").value = "lixo"; c.click("f-load");
  assert.strictEqual(c.doc().instances.length, 4, "JSON inválido não apaga a criatura");
  assert.ok(/JSON|Forja|Criador/.test(c.env.get("toast").textContent));
});

test("Minhas peças (GLB): cópias compartilham a geometria do arquivo; peça sem arquivo vira caixa laranja e não vai ao GLB", async () => {
  const a = boot();
  await tick();
  enterFree(a);
  const T = a.env.T;
  T.Group.prototype.clone = function () { const c = new T.Group(); c.name = this.name; this.children.forEach((k) => c.add(k.clone(true))); return c; };
  T.Mesh.prototype.clone = function () { const c = new T.Mesh(this.geometry, this.material); c.name = this.name; return c; };
  let shared;
  a.env.stats.fakeScene = () => { const g = new T.Group(); shared = { geo: new T.BoxGeometry(2, 1, 1), mat: new T.MeshStandardMaterial({ color: new T.Color("#abcdef") }) }; g.add(new T.Mesh(shared.geo, shared.mat)); return g; };
  const f = { name: "garra.glb", size: 100, arrayBuffer: async () => HEAD };
  a.env.get("f-glb-file").files = [f];
  a.env.get("f-glb-file").listeners.change[0]();
  await tick();
  assert.strictEqual(a.env.get("f-assets").children.length, 1);
  const addBtn = a.env.get("f-assets").children[0].children[0];
  addBtn.listeners.click[0](); addBtn.listeners.click[0]();
  const d = a.doc();
  assert.strictEqual(d.instances.length, 2);
  assert.ok(d.instances.every((i) => i.source.type === "file" && /^glb-/.test(i.source.assetId)));
  assert.ok(!/Float32|positions|base64/.test(JSON.stringify(d)), "o projeto guarda só a referência");
  const visual = (g) => { let m = null; g.traverse((o) => { if (o.isMesh && !m) m = o; }); return m; };
  assert.strictEqual(visual(a.freeRoot().children[0]).geometry, shared.geo, "geometria do arquivo compartilhada");
  assert.strictEqual(visual(a.freeRoot().children[0]).material, shared.mat, "sem override, o material também");
  // override de cor: material próprio; apagar não libera o recurso compartilhado
  a.env.get("f-color").value = "#ff0000"; a.fire("f-color", "change");
  const own = visual(a.freeRoot().children[1]);
  assert.notStrictEqual(own.material, shared.mat);
  a.click("f-del");
  a.env.get("f-tree").children[0].children[0].listeners.click[0]();
  a.click("f-del");
  assert.ok(!shared.geo.disposed && !shared.mat.disposed, "recursos do arquivo ficam intactos");
  assert.strictEqual(a.freeRoot().children.length, 0);
  // arquivo ausente
  const other = JSON.parse(JSON.stringify(d));
  other.instances[0].source.assetId = "glb-nao-existe-1";
  a.env.get("f-json-box").value = JSON.stringify(other); a.click("f-load");
  const ph = a.freeRoot().children[0].children[0];
  assert.ok(ph.userData.placeholder);
  assert.ok(/caixas laranja/.test(a.env.get("toast").textContent));
  // exportar GLB: o placeholder fica invisível durante o parse e volta depois
  let during;
  T.GLTFExporter.prototype.parse = function (root, cb, opts) { during = ph.visible; (a.env.stats.exportRoots = a.env.stats.exportRoots || []).push(root); cb(new ArrayBuffer(4)); };
  a.click("f-glb");
  await tick();
  assert.strictEqual(during, false);
  assert.strictEqual(ph.visible, true);
  assert.strictEqual(a.env.stats.exportRoots[a.env.stats.exportRoots.length - 1], a.freeRoot());
  // arquivo que não é GLB
  a.env.get("f-glb-file").files = [{ name: "x.glb", size: 4, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer }];
  a.env.get("f-glb-file").listeners.change[0]();
  await tick();
  assert.ok(/não é um \.glb/.test(a.env.get("toast").textContent));
});

test("exportação: GLB sai do root da criatura com nome estável; PNG esconde grade, caixa e gizmo", async () => {
  const a = boot();
  await tick();
  enterFree(a);
  a.add("Cabeça", 2);
  a.env.get("f-proj-name").value = "Monstro & Cia #1"; a.fire("f-proj-name", "change");
  a.click("f-glb");
  await tick();
  const root = a.env.stats.exportRoots[a.env.stats.exportRoots.length - 1];
  assert.strictEqual(root, a.freeRoot());
  assert.notStrictEqual(root, a.charRoot());
  assert.strictEqual(root.name, "Monstro & Cia #1");
  assert.strictEqual(root.children.length, 2);
  const last = a.env.stats.saves[a.env.stats.saves.length - 1];
  assert.strictEqual(last.filename, "Monstro-Cia-1.gltf.json", "nome de arquivo limpo");
  // PNG
  const grid = a.scene().children.find((c) => c.kind === "GridHelper"), box = a.scene().children.find((c) => c.kind === "BoxHelper");
  assert.ok(grid && box);
  const rend = a.env.stats.renderers[a.env.stats.renderers.length - 1];
  let seen;
  rend.render = function () { seen = { grid: grid.visible, box: box.visible, tc: a.tc().visible }; };
  const wasGrid = grid.visible, wasBox = box.visible;
  a.click("f-png");
  assert.deepStrictEqual(seen, { grid: false, box: false, tc: false });
  assert.strictEqual(grid.visible, wasGrid);
  assert.strictEqual(box.visible, wasBox);
  assert.strictEqual(a.env.stats.saves.length >= 1, true);
});

test("PS2: alternar o estilo refaz materiais e gizmo das peças livres sem perder a seleção", () => {
  const a = enterFree(boot());
  a.add("Cabeça"); a.add("Tentáculo");
  const oldTc = a.tc(), sel = a.freeRoot().children[1];
  assert.strictEqual(oldTc.object, sel);
  const matKind = () => a.freeRoot().children[0].children[0].material.kind;
  const segs = () => a.freeRoot().children[0].children[0].geometry.args[1];
  assert.strictEqual(matKind(), "MeshStandardMaterial");
  const segModern = segs();
  a.click("style");
  assert.strictEqual(matKind(), "MeshLambertMaterial");
  assert.ok(segs() < segModern, "menos segmentos no PS2");
  assert.strictEqual(oldTc.disposed, true, "o gizmo antigo (preso ao canvas velho) foi descartado");
  assert.notStrictEqual(a.tc(), oldTc);
  assert.strictEqual(a.tc().object, sel, "o gizmo novo continua na peça selecionada");
  const ctl = a.env.stats.controls[a.env.stats.controls.length - 1];
  assert.strictEqual(ctl.enablePan, true, "a câmera livre continua com deslocamento");
  // seleção continua funcionando no canvas novo
  a.env.stats.pickHits = () => [{ object: a.freeRoot().children[0].children[0] }];
  a.pointer(30, 30);
  assert.strictEqual(a.tc().object, a.freeRoot().children[0]);
  a.click("style");
  assert.strictEqual(matKind(), "MeshStandardMaterial");
});

test("atalhos: Q/W/E/R trocam a ferramenta, Delete exclui, Ctrl+Z desfaz; digitar em campo não dispara nada", () => {
  const a = enterFree(boot());
  a.add("Cabeça", 2);
  a.key("e"); assert.strictEqual(a.tc().mode, "rotate");
  a.key("r"); assert.strictEqual(a.tc().mode, "scale");
  a.key("w"); assert.strictEqual(a.tc().mode, "translate");
  a.key("q"); assert.strictEqual(a.tc().object, undefined, "modo Selecionar não mostra gizmo");
  a.key("w"); assert.ok(a.tc().object);
  a.key("Delete", { target: { tagName: "INPUT" } });
  assert.strictEqual(a.doc().instances.length, 2, "em campo de texto, Delete não apaga a peça");
  a.key("Delete");
  assert.strictEqual(a.doc().instances.length, 1);
  a.key("z", { ctrlKey: true });
  assert.strictEqual(a.doc().instances.length, 2);
  a.key("z", { ctrlKey: true, shiftKey: true });
  assert.strictEqual(a.doc().instances.length, 1);
  // espaço local e passo fixo
  a.click("ftool-space"); assert.strictEqual(a.tc().space, "local");
  a.click("ftool-snap"); assert.strictEqual(a.tc().snaps.t, 0.05);
  a.click("ftool-snap"); assert.strictEqual(a.tc().snaps.t, null);
  // fora do modo livre os atalhos não fazem nada
  a.click("mode-char");
  const n = a.doc().instances.length;
  a.key("Delete");
  assert.strictEqual(a.doc().instances.length, n);
});

test("catálogo: busca e filtro por categoria; limite de peças vira aviso, não trava", () => {
  const a = enterFree(boot());
  const all = a.env.get("f-presets").children.length;
  assert.ok(all >= 14);
  a.env.get("f-search").value = "olho"; a.fire("f-search", "input");
  assert.strictEqual(a.env.get("f-presets").children.length, 1);
  a.env.get("f-search").value = "zzz"; a.fire("f-search", "input");
  assert.strictEqual(a.env.get("f-presets-empty").hidden, false);
  a.env.get("f-search").value = ""; a.env.get("f-filter").value = "tentacle"; a.fire("f-filter", "change");
  assert.strictEqual(a.env.get("f-presets").children.length, 1);
  a.env.get("f-filter").value = ""; a.fire("f-filter", "change");
  assert.strictEqual(a.env.get("f-presets").children.length, all);
  // formas básicas
  assert.strictEqual(a.env.get("f-prims").children.length, 8);
  // 500 peças + 1: avisa
  for (let i = 0; i < 500; i++) a.add("Espinho");
  a.add("Espinho");
  assert.strictEqual(a.doc().instances.length, 500);
  assert.ok(/Limite de 500/.test(a.env.get("toast").textContent));
});
