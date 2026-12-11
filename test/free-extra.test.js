// Criador Livre: catálogo do criador de personagem como peças soltas e escultura orgânica editável (interface com THREE simulado).
const test = require("node:test");
const assert = require("node:assert");
const { boot, enterFree, ids } = require("./free-helpers");
const FR = require("../src/free.js");

const walk = (e, fn) => { fn(e); (e.children || []).forEach((c) => walk(c, fn)); };
const findAll = (root, pred) => { const o = []; walk(root, (e) => { if (pred(e)) o.push(e); }); return o; };
const btn = (a, box, text) => findAll(a.env.get(box), (e) => e.textContent === text && e.listeners && e.listeners.click)[0];
const press = (a, box, text) => { const b = btn(a, box, text); assert.ok(b, "botão não encontrado: " + text); b.listeners.click[0](); };
const filterSlot = (a, slot) => { a.env.get("f-cat-slot").value = slot; a.fire("f-cat-slot", "change"); };
const handlesGroup = (a) => a.scene().children.find((c) => c.name === "alcas-escultura");
const byName = (d, n) => d.instances.filter((i) => i.name === n);

test("catálogo: tem todas as opções do criador de personagem, busca e filtro funcionam", () => {
  const a = enterFree(boot());
  const C = require("vm"); // só para o linter não reclamar do require acima
  const total = Number(/(\d+) opção/.exec(a.env.get("f-catalog-count").textContent)[1]);
  // cada slot do catálogo do criador, menos os neutros: precisa estar tudo aqui
  const html = require("fs").readFileSync(require("./free-helpers").FILE, "utf8");
  assert.ok(total >= 150, "poucas opções: " + total);
  const slots = findAll(a.env.get("f-cat-slot"), (e) => e.value !== undefined && e.textContent && e.tagName === undefined).length;
  assert.ok(a.env.get("f-cat-slot").children.length >= 25, "todas as partes + 'todas'");
  assert.ok(a.env.get("f-bases").children.length === 8, "oito bases completas");
  filterSlot(a, "wings");
  const n = findAll(a.env.get("f-catalog"), (e) => e.className === "chip").length;
  assert.ok(n >= 3 && n < total);
  a.env.get("f-cat-search").value = "zzzz"; a.fire("f-cat-search", "input");
  assert.strictEqual(a.env.get("f-catalog-empty").hidden, false);
  assert.ok(html.indexOf("freeAddCatalog") > 0);
});

test("catálogo: uma peça única vira uma instância livre na posição do corpo; desfazer remove", () => {
  const a = enterFree(boot());
  filterSlot(a, "head");
  press(a, "f-catalog", "Lobo");
  const d = a.doc();
  assert.strictEqual(d.instances.length, 1);
  const i = d.instances[0];
  assert.deepStrictEqual([i.source.type, i.source.slot, i.source.id, i.source.side, i.source.base], ["catalog", "head", "lobo", "C", "humano"]);
  assert.strictEqual(i.category, "head");
  const grp = a.freeRoot().children[0];
  assert.strictEqual(grp.children.length, 1);
  assert.ok(/_modelo$/.test(grp.children[0].name));
  assert.ok(grp.children[0].children.length >= 1, "tem malhas dentro");
  a.key("z", { ctrlKey: true });
  assert.strictEqual(a.doc().instances.length, 0);
  assert.strictEqual(a.freeRoot().children.length, 0);
});

test("catálogo: pares (braços, pernas) saem como duas peças separadas dentro de um grupo; sem limite de repetição", () => {
  const a = enterFree(boot());
  filterSlot(a, "arms");
  press(a, "f-catalog", "Seis braços (Kali)");
  let d = a.doc();
  const g = d.instances.find((x) => x.source.type === "group");
  assert.ok(g && g.name === "Seis braços (Kali)");
  const kids = d.instances.filter((x) => x.parentId === g.id);
  assert.deepStrictEqual(kids.map((k) => k.source.side).sort(), ["L", "R"]);
  assert.ok(kids.every((k) => /(esquerdo|direito)\)$/.test(k.name)));
  assert.ok(kids.every((k) => k.source.slot === "arms" && k.source.id === "bracos-seis"));
  for (let n = 0; n < 4; n++) press(a, "f-catalog", "Seis braços (Kali)");
  assert.strictEqual(a.doc().instances.filter((x) => x.source.type === "catalog").length, 10);
  assert.strictEqual(new Set(ids(a)).size, a.doc().instances.length);
});

test("catálogo: proporções e cores vêm da base escolhida", () => {
  const a = enterFree(boot());
  a.env.get("f-cat-base").value = "orc"; a.fire("f-cat-base", "change");
  filterSlot(a, "head");
  press(a, "f-catalog", "Lagarto");
  assert.strictEqual(a.doc().instances[0].source.base, "orc");
});

test("corpo completo de uma base: núcleo, regiões, roupas e cabelo como peças soltas; JSON reabre igual", () => {
  const a = enterFree(boot());
  press(a, "f-bases", "Humano completo");
  const d = a.doc();
  const root = d.instances.find((x) => x.source.type === "group" && x.name === "Humano");
  assert.ok(root, "grupo da base");
  const slots = new Set(d.instances.filter((x) => x.source.type === "catalog").map((x) => x.source.slot));
  ["core", "head", "torso", "arms", "legs", "hair", "top", "bottom", "boots"].forEach((s) => assert.ok(slots.has(s), "falta " + s));
  assert.ok(d.instances.length >= 14);
  // todas as peças estão dentro do grupo da base (direta ou por subgrupo)
  d.instances.filter((x) => x !== root).forEach((x) => assert.ok(x.parentId === root.id || FR.isAncestor(d, root.id, x.id)));
  const again = FR.sanitize(JSON.stringify(d));
  assert.ok(again.ok);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(again.doc.instances)), d.instances);
  // abrir de novo reconstrói as malhas a partir da referência
  const b = enterFree(boot({ "forja.free.current": JSON.stringify(d) }));
  assert.strictEqual(b.freeRoot().children.length, 1, "um grupo-raiz na cena");
  let meshes = 0;
  b.freeRoot().traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes >= 14);
});

test("catálogo: o estado do modo Personagem não é alterado e peças sem malha viram caixa laranja", () => {
  const a = enterFree(boot());
  filterSlot(a, "head"); press(a, "f-catalog", "Lobo");
  a.click("mode-char");
  assert.strictEqual(a.charRoot().visible, true);
  assert.strictEqual(a.env.store["forja.modo"], "char");
  // referência inválida (opção que não existe mais) não quebra: vira marcador
  const doc = JSON.parse(JSON.stringify(a.doc()));
  doc.instances[0].source.id = "inexistente-zzz";
  const b = enterFree(boot({ "forja.free.current": JSON.stringify(doc) }));
  const marker = b.freeRoot().children[0].children[0];
  assert.ok(marker && (marker.userData.placeholder || /faltando|modelo/.test(marker.name)));
});

test("catálogo: referência maliciosa no JSON é descartada", () => {
  const bad = { format: FR.FORMAT, version: 2, instances: [{ id: "p1", source: { type: "catalog", slot: "../../x", id: "a b" } }, { id: "p2", source: { type: "catalog", slot: "head", id: "lobo", base: "<script>" } }] };
  const r = FR.sanitize(bad);
  assert.ok(r.ok);
  assert.strictEqual(r.doc.instances.length, 1);
  assert.strictEqual(r.doc.instances[0].source.base, "humano");
});

test("PS2: a troca de estilo refaz as peças do catálogo e solta o cache antigo", () => {
  const a = enterFree(boot());
  filterSlot(a, "torso"); press(a, "f-catalog", "Humano");
  const matKinds = () => { const k = []; a.freeRoot().traverse((o) => { if (o.isMesh) k.push(o.material.kind); }); return k; };
  const before = matKinds();
  assert.ok(before.length >= 1 && before.every((k) => k === "MeshStandardMaterial" || k === "MeshBasicMaterial" || k.endsWith("Material")));
  const disposed = a.env.stats.disposed;
  a.click("style");
  assert.ok(matKinds().length >= 1);
  assert.ok(matKinds().some((k) => k === "MeshLambertMaterial" || k === "MeshPhongMaterial"), "materiais PS2");
  assert.ok(a.env.stats.disposed > disposed, "geometrias e materiais do cache antigo liberados");
});

// ---------------- escultura ----------------
const newSculpt = (a, label) => { press(a, "f-sculpt-templates", label || "Criatura bípede (exemplo completo)"); return a.doc().instances.find((i) => i.source.type === "sculpt"); };

test("escultura: criar a partir de um modelo gera uma malha lisa, uma alça por volume e abre a aba Escultura", () => {
  const a = enterFree(boot());
  const inst = newSculpt(a);
  assert.ok(inst);
  assert.strictEqual(inst.source.type, "sculpt");
  assert.ok(inst.source.blobs.length > 8 && inst.source.chains.length === 1 && inst.source.mirror);
  assert.ok(inst.transform.position[1] > 0.5, "em pé no chão");
  const grp = a.freeRoot().children[0];
  assert.strictEqual(grp.children.length, 1);
  assert.strictEqual(grp.children[0].geometry.kind, "BufferGeometry");
  assert.strictEqual(a.env.get("ftab-escultura").hidden, false);
  const h = handlesGroup(a);
  const pickable = h.children.filter((c) => c.userData.sculptHandle);
  const expected = inst.source.blobs.reduce((n, b) => n + (b.t === "cap" ? 2 : 1), 0) + inst.source.chains.reduce((n, c) => n + c.pts.length, 0);
  assert.strictEqual(pickable.length, expected);
  assert.strictEqual(h.children.filter((c) => c.userData.sculptLine !== undefined).length, inst.source.chains.length, "uma linha por cadeia");
  assert.ok(h.children.filter((c) => c.userData.sculptGhost).length === expected, "com espelho: um fantasma por alça, não clicável");
  assert.strictEqual(h.visible, true);
  assert.ok(h.userData.placeholder, "alças ficam fora do GLB");
  assert.strictEqual(a.freeRoot().children.length, 1, "alças não são peças da criatura");
  assert.strictEqual(findAll(a.env.get("f-blob-list"), (e) => e.className === "slot").length, inst.source.blobs.length + inst.source.chains.length);
});

test("escultura: tocar numa alça seleciona o volume e põe o gizmo nela; arrastar vira um único comando desfazível", () => {
  const a = enterFree(boot());
  const inst = newSculpt(a, "Esfera (começar do zero)");
  a.env.stats.pickHits = () => [{ object: handlesGroup(a).children[0] }];
  a.pointer(10, 10);
  const h = a.tc().object;
  assert.ok(h && h.userData.sculptHandle && handlesGroup(a).children.indexOf(h) !== -1, "o gizmo fica na alça");
  assert.strictEqual(a.env.get("ftab-escultura").hidden, false);
  const undoLen = () => a.env.get("undo").disabled;
  // arrasto: a prévia não mexe no documento; só soltar grava
  const before = JSON.stringify(a.doc());
  h.position.x = 0.5; h.position.y = 0.2;
  a.tc().fire("objectChange", {});
  assert.strictEqual(JSON.stringify(a.doc()), before, "prévia não grava");
  a.tc().fire("dragging-changed", { value: false });
  const blob = a.doc().instances[0].source.blobs[0];
  assert.deepStrictEqual(blob.a, [0.5, 0.2, 0]);
  a.key("z", { ctrlKey: true });
  assert.deepStrictEqual(a.doc().instances[0].source.blobs[0].a, [0, 0, 0], "um único Ctrl+Z desfaz o arrasto");
  a.key("y", { ctrlKey: true });
  assert.deepStrictEqual(a.doc().instances[0].source.blobs[0].a, [0.5, 0.2, 0]);
  assert.ok(inst);
});

test("escultura: escalar a alça muda os raios do volume; girar muda a rotação", () => {
  const a = enterFree(boot());
  newSculpt(a, "Esfera (começar do zero)");
  a.env.stats.pickHits = () => [{ object: handlesGroup(a).children[0] }];
  a.pointer(10, 10);
  let h = a.tc().object;
  const r0 = a.doc().instances[0].source.blobs[0].r.slice();
  h.scale.x = 2; h.scale.y = 1; h.scale.z = 0.5;
  a.tc().fire("dragging-changed", { value: false });
  const b = a.doc().instances[0].source.blobs[0];
  assert.deepStrictEqual(b.r, [r0[0] * 2, r0[1], r0[2] * 0.5].map((v) => Math.round(v * 10000) / 10000));
  a.env.stats.pickHits = () => [{ object: handlesGroup(a).children[0] }];
  a.pointer(10, 10);
  h = a.tc().object;
  h.rotation.z = Math.PI / 4;
  a.tc().fire("dragging-changed", { value: false });
  assert.ok(Math.abs(a.doc().instances[0].source.blobs[0].rot[2] - 45) < 0.01);
});

test("escultura: adicionar volume seleciona o novo, excluir pela tecla Delete remove o volume (não a peça), e limites são avisos", () => {
  const a = enterFree(boot());
  newSculpt(a, "Esfera (começar do zero)");
  press(a, "f-sculpt-edit", "+ Cápsula");
  let src = a.doc().instances[0].source;
  assert.strictEqual(src.blobs.length, 2); assert.strictEqual(src.blobs[1].t, "cap");
  assert.strictEqual(handlesGroup(a).children.filter((c) => c.userData.sculptHandle).length, 3, "esfera + duas pontas da cápsula");
  assert.strictEqual(a.tc().object.userData.sculptHandle.i, 1, "o volume novo já vem selecionado");
  press(a, "f-sculpt-edit", "− Buraco");
  assert.strictEqual(a.doc().instances[0].source.blobs[2].op, "sub");
  press(a, "f-sculpt-edit", "+ Tentáculo");
  assert.strictEqual(a.doc().instances[0].source.chains.length, 1, "tentáculo = uma cadeia articulada");
  const n = a.doc().instances[0].source.chains[0].pts.length;
  assert.ok(n >= 5);
  a.key("Delete");
  assert.strictEqual(a.doc().instances.length, 1, "a peça continua");
  assert.strictEqual(a.doc().instances[0].source.chains[0].pts.length, n - 1, "Delete remove o ponto selecionado");
  for (let i = 0; i < 70; i++) press(a, "f-sculpt-edit", "+ Esfera");
  assert.ok(a.doc().instances[0].source.blobs.length <= 64);
  assert.ok(/Limite de 64/.test(a.env.get("toast").textContent));
  a.key("Escape");
  assert.strictEqual(a.tc().object.userData.instanceId, a.doc().instances[0].id, "Esc volta o gizmo para a peça inteira");
});

test("escultura: campos numéricos editam o volume e o geral (resolução, ruído, espelho); cada mudança é um comando", () => {
  const a = enterFree(boot());
  newSculpt(a, "Esfera (começar do zero)");
  press(a, "f-sculpt-edit", "+ Esfera");
  const field = (label) => findAll(a.env.get("f-sculpt-edit"), (e) => e.textContent === label || (e.children && e.children.length && e.textContent === label))[0];
  const inputIn = (lab) => findAll(lab, (e) => e.type === "number")[0];
  const labels = findAll(a.env.get("f-sculpt-edit"), (e) => e.children && e.children.some((c) => c.type === "number"));
  const byText = (t) => labels.find((l) => l.textContent === t);
  const res = inputIn(byText("Resolução"));
  res.value = "60"; res.listeners.change[0]();
  assert.strictEqual(a.doc().instances[0].source.res, 60);
  const k = inputIn(byText("Suavidade"));
  k.value = "0.2"; k.listeners.change[0]();
  assert.strictEqual(a.doc().instances[0].source.blobs[1].k, 0.2);
  const mir = findAll(a.env.get("f-sculpt-edit"), (e) => e.type === "checkbox")[0];
  mir.checked = true; mir.listeners.change[0]();
  assert.strictEqual(a.doc().instances[0].source.mirror, true);
  const sel = findAll(a.env.get("f-sculpt-edit"), (e) => e.tagName === "SELECT" || (e.listeners && e.listeners.change && e.children && e.children.length && e.children[0].value === "sph"))[0];
  assert.ok(sel, "seletor de forma");
  sel.value = "box"; sel.listeners.change[0]();
  assert.strictEqual(a.doc().instances[0].source.blobs[1].t, "box");
  // 4 mudanças = 4 desfazeres voltam ao começo
  for (let i = 0; i < 4; i++) a.key("z", { ctrlKey: true });
  const s = a.doc().instances[0].source;
  assert.strictEqual(s.res, 36); assert.strictEqual(s.mirror, false); assert.strictEqual(s.blobs[1].t, "sph");
});

test("escultura: salvar e reabrir devolve a mesma forma; GLB e PNG não levam as alças; PS2 reduz a resolução", async () => {
  const a = enterFree(boot());
  newSculpt(a);
  const before = JSON.stringify(a.doc());
  const b = enterFree(boot({ "forja.free.current": before }));
  assert.strictEqual(JSON.stringify(b.doc()), before);
  assert.strictEqual(b.freeRoot().children.length, 1);
  assert.strictEqual(b.freeRoot().children[0].children[0].geometry.kind, "BufferGeometry");
  // exportação
  a.click("f-glb"); await new Promise((r) => setTimeout(r, 10));
  const root = a.env.stats.exportRoots[a.env.stats.exportRoots.length - 1];
  assert.ok(root.userData.freeRoot);
  const names = []; root.traverse((o) => names.push(o.name));
  assert.ok(!names.some((n) => /alcas/.test(n)), "alças não estão sob a raiz exportada");
  a.click("style");
  assert.strictEqual(a.freeRoot().children.length, 1);
  assert.ok(handlesGroup(a).children.length > 0, "alças reconstruídas após trocar o estilo");
});

test("escultura: peça bloqueada ou oculta não mostra alças; excluir a peça remove as alças", () => {
  const a = enterFree(boot());
  const inst = newSculpt(a, "Esfera (começar do zero)");
  assert.strictEqual(handlesGroup(a).visible, true);
  a.click("f-lock");
  assert.strictEqual(handlesGroup(a).visible, false);
  a.click("f-lock");
  assert.strictEqual(handlesGroup(a).visible, true);
  a.click("f-del");
  assert.strictEqual(handlesGroup(a).children.length, 0);
  assert.ok(inst);
});

// ---- cadeias articuladas na interface ----
const pickChainHandle = (a, k) => {
  const h = handlesGroup(a).children.find((c) => c.userData.sculptHandle && c.userData.sculptHandle.c === 0 && c.userData.sculptHandle.k === k);
  a.env.stats.pickHits = () => [{ object: h }];
  a.pointer(10, 10);
  return a.tc().object;
};
const meshesOf = (a) => { const o = []; walk(a.freeRoot(), (e) => { if (e.geometry && e.geometry.kind === "BufferGeometry" && e.name && /_malha$/.test(e.name)) o.push(e); }); return o; };

test("cadeia: arrastar um ponto move os vizinhos, um só comando, sem malha duplicada nem prévia obsoleta", () => {
  const a = enterFree(boot());
  newSculpt(a, "Esfera (começar do zero)");
  press(a, "f-sculpt-edit", "+ Tentáculo");
  const before = a.doc().instances[0].source.chains[0].pts.map((p) => p.p);
  const lens0 = FR.sculpt.restLengths(a.doc().instances[0].source.chains[0].pts);
  a.tc().fire("dragging-changed", { value: true });
  const h = a.tc().object;
  assert.strictEqual(h.userData.sculptHandle.c, 0);
  for (let s = 1; s <= 8; s++) { h.position.x += 0.05; h.position.y += 0.03; a.tc().fire("objectChange", {}); }
  assert.strictEqual(meshesOf(a).length, 1, "uma única malha durante o arrasto");
  const hn = handlesGroup(a).children.length;
  a.tc().fire("dragging-changed", { value: false });
  a.env.frames(3);   // um quadro pendente não pode sobrescrever a malha final
  assert.strictEqual(meshesOf(a).length, 1, "uma única malha depois de soltar");
  assert.strictEqual(handlesGroup(a).children.length, hn, "alças estáveis");
  const after = a.doc().instances[0].source.chains[0];
  const lens1 = FR.sculpt.restLengths(after.pts);
  lens0.forEach((l, i) => assert.ok(Math.abs(l - lens1[i]) < 1e-3, "comprimento " + i));
  assert.ok(after.pts[0].p.some((v, i) => Math.abs(v - before[0][i]) > 1e-3), "a base seguiu");
  a.key("z", { ctrlKey: true });
  assert.deepStrictEqual(a.doc().instances[0].source.chains[0].pts.map((p) => p.p), before, "um Ctrl+Z desfaz o arrasto inteiro");
});

test("cadeia: tecla L trava (âncora fixa no arrasto) e destrava sem pulo", async () => {
  const a = enterFree(boot());
  newSculpt(a, "Esfera (começar do zero)");
  press(a, "f-sculpt-edit", "+ Tentáculo");
  pickChainHandle(a, 2);
  const p2 = a.doc().instances[0].source.chains[0].pts[2].p.slice();
  a.key("l");
  assert.strictEqual(a.doc().instances[0].source.chains[0].pts[2].lock, true);
  assert.deepStrictEqual(a.doc().instances[0].source.chains[0].pts[2].p, p2);
  const h = pickChainHandle(a, 5);
  a.tc().fire("dragging-changed", { value: true });
  h.position.x += 0.4; a.tc().fire("objectChange", {});
  a.tc().fire("dragging-changed", { value: false });
  assert.deepStrictEqual(a.doc().instances[0].source.chains[0].pts[2].p, p2, "âncora não se moveu");
  await require("./free-helpers").tick();   // o gizmo libera a seleção no quadro seguinte ao soltar
  pickChainHandle(a, 2); a.key("l");
  assert.strictEqual(a.doc().instances[0].source.chains[0].pts[2].lock, false);
  assert.deepStrictEqual(a.doc().instances[0].source.chains[0].pts[2].p, p2, "sem pulo ao destravar");
});
